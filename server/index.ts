import express, { type Request, type Response, type NextFunction } from 'express';
import { randomBytes, randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { pool, hashPassword, checkPassword, tokenHash } from './db';
import { entities, fields, type Entity, type Role, type User } from '../shared/model';
const app = express();
app.use(express.json({limit:'100kb'}));
type AuthRequest = Request & { user?: User & { studentIds: string[] } };
const wrap = (fn: (req: AuthRequest,res: Response,next: NextFunction)=>Promise<unknown>) => (req: Request,res: Response,next: NextFunction) => { Promise.resolve(fn(req,res,next)).catch(next); };
function cookie(req: Request) { return (req.headers.cookie || '').split(';').map(s=>s.trim()).find(s=>s.startsWith('campus_session='))?.slice(15) || ''; }
const auth = wrap(async(req,res,next)=>{
 const token = cookie(req);
 if(!token) return res.status(401).json({error:'Please sign in.'});
 const result = await pool.query('SELECT u.id,u.name,u.email,u.role FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=$1 AND s.expires>now()',[tokenHash(token)]);
 if(!result.rows[0]) return res.status(401).json({error:'Please sign in.'});
 const links = await pool.query('SELECT student_id FROM user_students WHERE user_id=$1',[result.rows[0].id]);
 req.user = {...result.rows[0], studentIds:links.rows.map(r=>r.student_id), studentId:links.rows[0]?.student_id};
 next();
});
function admin(req: AuthRequest,res: Response,next: NextFunction) { if(req.user?.role !== 'admin') return res.status(403).json({error:'Admin access required.'}); next(); }
app.post('/api/login',wrap(async(req,res)=>{
 const {email,password,role} = req.body || {};
 if(typeof email!=='string'||typeof password!=='string'||!['admin','student','parent'].includes(role)) return res.status(400).json({error:'Enter your email and password.'});
 const result = await pool.query('SELECT * FROM users WHERE lower(email)=lower($1) AND role=$2',[email.trim(),role]);
 const user = result.rows[0];
 if(!user || !checkPassword(password,user.password)) return res.status(401).json({error:'Email or password is incorrect for this portal.'});
 const token = randomBytes(32).toString('hex');
 await pool.query("INSERT INTO sessions VALUES ($1,$2,now()+interval '12 hours')",[tokenHash(token),user.id]);
 res.cookie('campus_session',token,{httpOnly:true,sameSite:'lax',secure:process.env.NODE_ENV==='production',maxAge:43200000,path:'/'});
 const links = await pool.query('SELECT student_id FROM user_students WHERE user_id=$1',[user.id]);
 return res.json({id:user.id,name:user.name,email:user.email,role:user.role,studentId:links.rows[0]?.student_id});
}));
app.post('/api/logout',wrap(async(req,res)=>{ if(cookie(req)) await pool.query('DELETE FROM sessions WHERE token=$1',[tokenHash(cookie(req))]); res.clearCookie('campus_session',{path:'/'}); res.json({ok:true}); }));
app.get('/api/me',auth,(req: AuthRequest,res)=>res.json(req.user));
app.get('/api/data',auth,wrap(async(req,res)=>{
 const data: Record<string,unknown> = {};
 for(const entity of entities) data[entity] = (await pool.query(`SELECT * FROM "${entity}" ORDER BY id`)).rows;
 if(req.user!.role!=='admin') {
  const ids = req.user!.studentIds;
  const students = (data.students as {id:string;classId:string}[]).filter(s=>ids.includes(s.id));
  const classIds = students.map(s=>s.classId);
  data.students=students;
  for(const e of ['attendance','grades','fees']) data[e]=(data[e] as {studentId:string}[]).filter(r=>ids.includes(r.studentId));
  data.classes=(data.classes as {id:string}[]).filter(r=>classIds.includes(r.id));
  const lessons=(data.lessons as {classId:string;teacherId:string}[]).filter(r=>classIds.includes(r.classId));
  data.lessons=lessons;
  data.teachers=(data.teachers as {id:string}[]).filter(r=>lessons.some(l=>l.teacherId===r.id));
  const audience=req.user!.role==='student'?'Students':'Parents';
  data.announcements=(data.announcements as {audience:string}[]).filter(r=>r.audience==='Everyone'||r.audience===audience);
 }
 res.json(data);
}));
app.post('/api/attendance/batch',auth,admin,wrap(async(req,res)=>{
 const {date,marks}=req.body || {};
 if(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Array.isArray(marks)||!marks.length||marks.length>2000||
  marks.some(m=>!m||typeof m.studentId!=='string'||!['Present','Absent','Late'].includes(m.status))||
  new Set(marks.map(m=>m.studentId)).size!==marks.length) return res.status(400).json({error:'Invalid attendance marks.'});
 const client=await pool.connect();
 try {
  await client.query('BEGIN');
  for(const mark of marks) await client.query('INSERT INTO attendance (id,"studentId",date,status) VALUES ($1,$2,$3,$4) ON CONFLICT ("studentId",date) DO UPDATE SET status=EXCLUDED.status',[randomUUID(),mark.studentId,date,mark.status]);
  await client.query('COMMIT'); res.json({ok:true});
 } catch(e) {await client.query('ROLLBACK');throw e;} finally {client.release();}
}));
function entityOf(raw: string): Entity | undefined { return entities.find(e=>e===raw); }
function validate(entity: Entity, body: Record<string,unknown>) {
 for(const f of fields[entity]) {
  const v=body[f.key];
  if(typeof v!=='string'||!v.trim()) return `${f.label} is required.`;
  if(v.length>5000) return `${f.label} is too long.`;
  if(f.options && !f.options.includes(v)) return `Invalid ${f.label}.`;
  if(f.type==='number' && (!Number.isFinite(Number(v))||Number(v)<0)) return `Invalid ${f.label}.`;
  if(f.type==='date' && !/^\d{4}-\d{2}-\d{2}$/.test(v)) return `Invalid ${f.label}.`;
 }
 if(entity==='grades' && (Number(body.total)<=0 || Number(body.score)>Number(body.total))) return 'Score must be within the total.';
 return '';
}
app.post('/api/records/:entity',auth,admin,wrap(async(req,res)=>{
 const entity=entityOf(req.params.entity); if(!entity) return res.status(404).json({error:'Unknown collection.'});
 const error=validate(entity,req.body); if(error) return res.status(400).json({error});
 const keys=fields[entity].map(f=>f.key), id=randomUUID();
 const result=await pool.query(`INSERT INTO "${entity}" (id,${keys.map(k=>'"'+k+'"').join(',')}) VALUES (${[id,...keys].map((_,i)=>'$'+(i+1)).join(',')}) RETURNING *`,[id,...keys.map(k=>req.body[k].trim())]);
 res.status(201).json(result.rows[0]);
}));
app.put('/api/records/:entity/:id',auth,admin,wrap(async(req,res)=>{
 const entity=entityOf(req.params.entity); if(!entity) return res.status(404).json({error:'Unknown collection.'});
 const error=validate(entity,req.body); if(error) return res.status(400).json({error});
 const keys=fields[entity].map(f=>f.key);
 const result=await pool.query(`UPDATE "${entity}" SET ${keys.map((k,i)=>'"'+k+'"=$'+(i+1)).join(',')} WHERE id=$${keys.length+1} RETURNING *`,[...keys.map(k=>req.body[k].trim()),req.params.id]);
 if(!result.rowCount) return res.status(404).json({error:'Record not found.'});
 res.json(result.rows[0]);
}));
app.delete('/api/records/:entity/:id',auth,admin,wrap(async(req,res)=>{
 const entity=entityOf(req.params.entity); if(!entity) return res.status(404).json({error:'Unknown collection.'});
 const result=await pool.query(`DELETE FROM "${entity}" WHERE id=$1`,[req.params.id]);
 if(!result.rowCount) return res.status(404).json({error:'Record not found.'});
 res.json({ok:true});
}));
app.get('/api/accounts',auth,admin,wrap(async(_req,res)=>{
 const result=await pool.query("SELECT u.id,u.name,u.email,u.role,coalesce(array_agg(l.student_id) FILTER (WHERE l.student_id IS NOT NULL),'{}') AS \"studentIds\" FROM users u LEFT JOIN user_students l ON l.user_id=u.id GROUP BY u.id ORDER BY u.name");
 res.json(result.rows);
}));
app.post('/api/accounts',auth,admin,wrap(async(req,res)=>{
 const {name,email,password,role,studentIds=[]}=req.body;
 if(typeof name!=='string'||!name.trim()||typeof email!=='string'||!email.includes('@')||typeof password!=='string'||password.length<8||!['admin','student','parent'].includes(role)||!Array.isArray(studentIds)||studentIds.some((id:unknown)=>typeof id!=='string')||(role==='student'&&studentIds.length!==1)||(role==='parent'&&!studentIds.length)) return res.status(400).json({error:'Provide valid account details and linked students.'});
 const client=await pool.connect();
 try {
  await client.query('BEGIN'); const id=randomUUID();
  await client.query('INSERT INTO users VALUES ($1,$2,$3,$4,$5)',[id,name.trim(),email.trim().toLowerCase(),role,hashPassword(password)]);
  if(role!=='admin') for(const sid of studentIds) await client.query('INSERT INTO user_students VALUES ($1,$2)',[id,sid]);
  await client.query('COMMIT'); res.status(201).json({id,name,email,role,studentIds});
 } catch(e) { await client.query('ROLLBACK'); throw e; } finally { client.release(); }
}));
app.use('/api',(_req,res)=>res.status(404).json({error:'Endpoint not found.'}));
app.use(express.static(resolve('dist')));
app.get('*',(_req,res)=>res.sendFile(resolve('dist/index.html')));
app.use((err: Error & {code?:string},_req: Request,res: Response,_next: NextFunction)=>{
 console.error(err);
 res.status(err.code==='23505'||err.code==='23503'?409:500).json({error:err.code==='23505'?'A record with these details already exists.':err.code==='23503'?'A linked record is missing or still in use.':'Unable to complete the request. Check the database connection.'});
});
app.listen(Number(process.env.PORT || 3001),()=>console.log('Campusly API listening on '+(process.env.PORT || 3001)));
