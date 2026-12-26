import express, { type Request, type Response, type NextFunction } from 'express';
import { randomBytes, randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { pool, hashPassword, checkPassword, tokenHash } from './db';
import { apiActivityLogger, readSmsLogContent, readSmsLogFileNames } from './api-logger';
import { cleanupStudentUploads, createStudentExtraRouter, generateAdmissionNo, recordStudentHistory } from './students-extra';
import { cleanupStaffUploads, createTeacherExtraRouter, generateEmployeeId } from './teachers-extra';
import { createAcademicRouter } from './academic';
import { createFeesMgmtRouter } from './fees-mgmt';
import { createAttendanceMgmtRouter } from './attendance-mgmt';
import { createExamsRouter } from './exams';
import { createHomeworkRouter } from './homework';
import { createLibraryRouter } from './library';
import { createTransportRouter } from './transport';
import { createPortalRouter } from './portal';
import { createMaterialsRouter } from './materials';
import { createTeacherPortalRouter } from './teacher-portal';
import { createCommunicationsRouter } from './communications';
import { createAdmissionsRouter } from './admissions';
import { createInventoryRouter } from './inventory';
import { createReportsRouter } from './reports';
import { createSystemRouter, recordLoginEvent } from './system';
import { defaultFeeCategories, entities, fields, type Entity, type Role, type User } from '../shared/model';
const app = express();
app.use(apiActivityLogger);
const jsonParser = express.json({limit:'100kb'});
app.use((req,res,next)=>{
 if(req.method==='POST' && (/^\/api\/(students|teachers)\/[^/]+\/documents\/?$/.test(req.path) || /^\/api\/homework\/[^/]+\/(attachments|submit)\/?$/.test(req.path) || /^\/api\/transport\/documents\/?$/.test(req.path) || /^\/api\/materials\/?$/.test(req.path))) {next();return;}
 jsonParser(req,res,next);
});
type AuthRequest = Request & { user?: User & { studentIds: string[] } };
const wrap = (fn: (req: AuthRequest,res: Response,next: NextFunction)=>Promise<unknown>) => (req: Request,res: Response,next: NextFunction) => { Promise.resolve(fn(req,res,next)).catch(next); };
function cookie(req: Request) { return (req.headers.cookie || '').split(';').map(s=>s.trim()).find(s=>s.startsWith('campus_session='))?.slice(15) || ''; }
const auth = wrap(async(req,res,next)=>{
 const token = cookie(req);
 if(!token) return res.status(401).json({error:'Please sign in.'});
 const result = await pool.query('SELECT u.id,u.name,u.email,u.role FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=$1 AND s.expires>now()',[tokenHash(token)]);
 if(!result.rows[0]) return res.status(401).json({error:'Please sign in.'});
 const links = await pool.query('SELECT student_id FROM user_students WHERE user_id=$1',[result.rows[0].id]);
 const teacher = await pool.query('SELECT teacher_id FROM user_teachers WHERE user_id=$1',[result.rows[0].id]);
 req.user = {...result.rows[0], studentIds:links.rows.map(r=>r.student_id), studentId:links.rows[0]?.student_id,teacherId:teacher.rows[0]?.teacher_id};
 next();
});
function admin(req: AuthRequest,res: Response,next: NextFunction) { if(req.user?.role !== 'admin') return res.status(403).json({error:'Admin access required.'}); next(); }
app.post('/api/login',wrap(async(req,res)=>{
 const {email,password,role} = req.body || {};
 if(typeof email!=='string'||typeof password!=='string'||!['admin','teacher','student','parent'].includes(role)) return res.status(400).json({error:'Enter your email and password.'});
 const result = await pool.query('SELECT * FROM users WHERE lower(email)=lower($1) AND role=$2',[email.trim(),role]);
 const user = result.rows[0];
 if(!user || !checkPassword(password,user.password)) {
  await recordLoginEvent({email:email.trim(),role,outcome:'Failed',ip:req.ip||'',userAgent:String(req.headers['user-agent']||''),reason:'Invalid credentials'});
  return res.status(401).json({error:'Email or password is incorrect for this portal.'});
 }
 await recordLoginEvent({userId:user.id,email:user.email,role:user.role,outcome:'Success',ip:req.ip||'',userAgent:String(req.headers['user-agent']||'')});
 const token = randomBytes(32).toString('hex');
 await pool.query("INSERT INTO sessions VALUES ($1,$2,now()+interval '12 hours')",[tokenHash(token),user.id]);
 res.cookie('campus_session',token,{httpOnly:true,sameSite:'lax',secure:process.env.NODE_ENV==='production',maxAge:43200000,path:'/'});
 const links = await pool.query('SELECT student_id FROM user_students WHERE user_id=$1',[user.id]);
 const teacher = await pool.query('SELECT teacher_id FROM user_teachers WHERE user_id=$1',[user.id]);
 const studentIds = links.rows.map(r=>r.student_id);
 req.user = {id:user.id,name:user.name,email:user.email,role:user.role,studentIds,studentId:studentIds[0],teacherId:teacher.rows[0]?.teacher_id};
 return res.json({id:user.id,name:user.name,email:user.email,role:user.role,studentId:links.rows[0]?.student_id,teacherId:teacher.rows[0]?.teacher_id});
}));
app.post('/api/logout',wrap(async(req,res)=>{ if(cookie(req)) await pool.query('DELETE FROM sessions WHERE token=$1',[tokenHash(cookie(req))]); res.clearCookie('campus_session',{path:'/'}); res.json({ok:true}); }));
app.get('/api/me',auth,(req: AuthRequest,res)=>res.json(req.user));
app.get('/api/data',auth,wrap(async(req,res)=>{
 const data: Record<string,unknown> = {};
 for(const entity of entities) data[entity] = (await pool.query(`SELECT * FROM "${entity}" ORDER BY id`)).rows;
 if(req.user!.role==='admin') {
  const photos=await pool.query('SELECT DISTINCT ON ("studentId") "studentId", id FROM student_documents WHERE "docType"=\'photo\' ORDER BY "studentId", "uploadedAt" DESC');
  const photoMap=new Map(photos.rows.map(r=>[String(r.studentId),String(r.id)]));
  data.students=(data.students as Record<string,string>[]).map(s=>({...s,photoDocId:photoMap.get(s.id)||''}));
  const tPhotos=await pool.query('SELECT DISTINCT ON ("teacherId") "teacherId", id FROM staff_documents WHERE "docType"=\'photo\' ORDER BY "teacherId", "uploadedAt" DESC');
  const tPhotoMap=new Map(tPhotos.rows.map(r=>[String(r.teacherId),String(r.id)]));
  data.teachers=(data.teachers as Record<string,string>[]).map(t=>({...t,photoDocId:tPhotoMap.get(t.id)||''}));
 }
 data.feeStructures=(await pool.query('SELECT * FROM fee_structures ORDER BY description,id')).rows;
 data.feeCategories=(await pool.query('SELECT * FROM fee_categories ORDER BY name')).rows;
 data.classSubjects=(await pool.query('SELECT * FROM class_subjects ORDER BY name')).rows;
 if(req.user!.role==='teacher') {
  const teacherId=req.user!.teacherId;
  const allLessons=data.lessons as {classId:string;teacherId:string}[];
  const classIds=allLessons.filter(l=>l.teacherId===teacherId).map(l=>l.classId);
  const lessons=allLessons.filter(l=>classIds.includes(l.classId));
  const grades=(data.grades as {classId:string;studentId:string}[]).filter(g=>classIds.includes(g.classId));
  const students=(data.students as {id:string;classId:string}[]).filter(s=>classIds.includes(s.classId)||grades.some(g=>g.studentId===s.id));
  data.students=students; data.grades=grades; data.lessons=lessons;
  data.classes=(data.classes as {id:string}[]).filter(c=>classIds.includes(c.id));
  data.teachers=(data.teachers as {id:string}[]).filter(t=>lessons.some(l=>l.teacherId===t.id));
  const studentIds=students.filter(s=>classIds.includes(s.classId)).map(s=>s.id);
  data.attendance=(data.attendance as {studentId:string}[]).filter(a=>studentIds.includes(a.studentId));
  data.fees=[];
  data.announcements=(data.announcements as {audience:string}[]).filter(a=>a.audience==='Everyone'||a.audience==='Teachers');
 } else if(req.user!.role!=='admin') {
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
 if(req.user!.role==='teacher') {data.feeStructures=[];data.feeCategories=[];}
 else if(req.user!.role!=='admin') {
  const classes=(data.classes as {id:string}[]).map(c=>c.id);
  data.feeStructures=(data.feeStructures as {classId:string}[]).filter(f=>classes.includes(f.classId));
 }
 if(req.user!.role!=='admin') {
  const ids=(data.classes as {id:string}[]).map(c=>c.id);
  data.classSubjects=(data.classSubjects as {classId:string}[]).filter(s=>ids.includes(s.classId));
 }
 res.json(data);
}));
async function teacherStudentIds(teacherId:string) {
 const result=await pool.query('SELECT DISTINCT s.id FROM students s JOIN lessons l ON l."classId"=s."classId" WHERE l."teacherId"=$1',[teacherId]);
 return result.rows.map(r=>r.id) as string[];
}
app.post('/api/attendance/batch',auth,wrap(async(req,res)=>{
 const {date,marks}=req.body || {};
 if(req.user?.role!=='admin' && (req.user?.role!=='teacher'||!req.user.teacherId)) return res.status(403).json({error:'Class access required.'});
 if(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Array.isArray(marks)||!marks.length||marks.length>2000||
  marks.some(m=>!m||typeof m.studentId!=='string'||!['Present','Absent','Late','Half Day'].includes(m.status))||
  new Set(marks.map(m=>m.studentId)).size!==marks.length) return res.status(400).json({error:'Invalid attendance marks.'});
 if(req.user?.role==='teacher') {
  const ids=await teacherStudentIds(req.user.teacherId!);
  if(marks.some(m=>!ids.includes(m.studentId))) return res.status(403).json({error:'Class access required.'});
 }
 const client=await pool.connect();
 try {
  await client.query('BEGIN');
  for(const mark of marks) await client.query('INSERT INTO attendance (id,"studentId",date,status) VALUES ($1,$2,$3,$4) ON CONFLICT ("studentId",date) DO UPDATE SET status=EXCLUDED.status',[randomUUID(),mark.studentId,date,mark.status]);
  await client.query('COMMIT'); res.json({ok:true});
 } catch(e) {await client.query('ROLLBACK');throw e;} finally {client.release();}
}));
function entityOf(raw: string): Entity | undefined { return entities.find(e=>e===raw); }
app.post('/api/class-subjects',auth,admin,wrap(async(req,res)=>{
 const {classId}=req.body||{}, name=typeof req.body?.name==='string'?req.body.name.trim():'';
 if(typeof classId!=='string'||!name||name.length>100) return res.status(400).json({error:'Select a class and enter a subject name.'});
 const result=await pool.query('INSERT INTO class_subjects (id,"classId",name) VALUES ($1,$2,$3) RETURNING *',[randomUUID(),classId,name]);
 res.status(201).json(result.rows[0]);
}));
app.put('/api/class-subjects/:id',auth,admin,wrap(async(req,res)=>{
 const name=typeof req.body?.name==='string'?req.body.name.trim():'';
 if(!name||name.length>100) return res.status(400).json({error:'Enter a subject name of up to 100 characters.'});
 const client=await pool.connect();
 try {
  await client.query('BEGIN');
  const current=(await client.query('SELECT * FROM class_subjects WHERE id=$1 FOR UPDATE',[req.params.id])).rows[0];
  if(!current) {await client.query('ROLLBACK');return res.status(404).json({error:'Subject not found.'});}
  const result=await client.query('UPDATE class_subjects SET name=$1 WHERE id=$2 RETURNING *',[name,req.params.id]);
  for(const table of ['lessons','grades']) await client.query(
   `UPDATE ${table} SET subject=$1 WHERE "classId"=$2 AND lower(trim(subject))=lower($3)`,[name,current.classId,current.name]);
  await client.query('COMMIT');res.json(result.rows[0]);
 } catch(e) {await client.query('ROLLBACK');throw e;} finally {client.release();}
}));
app.delete('/api/class-subjects/:id',auth,admin,wrap(async(req,res)=>{
 const current=(await pool.query('SELECT * FROM class_subjects WHERE id=$1',[req.params.id])).rows[0];
 if(!current) return res.status(404).json({error:'Subject not found.'});
 const used=await pool.query(
  'SELECT 1 FROM lessons WHERE "classId"=$1 AND lower(trim(subject))=lower($2) UNION ALL SELECT 1 FROM grades WHERE "classId"=$1 AND lower(trim(subject))=lower($2) LIMIT 1',
  [current.classId,current.name]);
 if(used.rowCount) return res.status(409).json({error:'This subject is used in a timetable or grade record.'});
 await pool.query('DELETE FROM class_subjects WHERE id=$1',[req.params.id]);res.json({ok:true});
}));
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
 if(entity==='grades'||entity==='fees') {
  const year=String(body.academicYear);
  if(!/^\d{4}-\d{4}$/.test(year)||Number(year.slice(5))!==Number(year.slice(0,4))+1) return 'Academic year must use the format 2026-2027.';
 }
 return '';
}
async function feeRecordError(body:Record<string,string>) {
 const result=await pool.query('SELECT * FROM fee_structures WHERE id=$1',[body.structureId]);
 const f=result.rows[0];
 if(!f||f.classId!==body.classId||f.academicYear!==body.academicYear||f.description!==body.description||f.amount!==body.amount||f.date!==body.date)
  return 'Choose a fee item from the selected class and academic year.';
 return '';
}
function structureError(body:Record<string,unknown>) {
 if(!body||['classId','academicYear','categoryId','description','amount','date'].some(k=>typeof body[k]!=='string'||!(body[k] as string).trim())) return 'Complete all fee structure fields.';
 const year=String(body.academicYear);
 if(!/^\d{4}-\d{4}$/.test(year)||Number(year.slice(5))!==Number(year.slice(0,4))+1) return 'Invalid academic year.';
 if(!Number.isFinite(Number(body.amount))||Number(body.amount)<0||!/^\d{4}-\d{2}-\d{2}$/.test(String(body.date))) return 'Invalid amount or due date.';
 return '';
}
app.post('/api/fee-structures',auth,admin,wrap(async(req,res)=>{
 const error=structureError(req.body);if(error) return res.status(400).json({error});
 const {classId,academicYear,categoryId,description,amount,date}=req.body;
 const result=await pool.query('INSERT INTO fee_structures (id,"classId","academicYear","categoryId",description,amount,date) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *',[randomUUID(),classId,academicYear,categoryId,description.trim(),amount,date]);
 res.status(201).json(result.rows[0]);
}));
app.put('/api/fee-structures/:id',auth,admin,wrap(async(req,res)=>{
 const error=structureError(req.body);if(error) return res.status(400).json({error});
 const linked=await pool.query('SELECT 1 FROM fees WHERE "structureId"=$1 LIMIT 1',[req.params.id]);
 if(linked.rowCount) {
  const current=(await pool.query('SELECT * FROM fee_structures WHERE id=$1',[req.params.id])).rows[0];
  const unchanged=current&&['classId','academicYear','description','amount','date'].every(k=>current[k]===req.body[k]);
  if(!unchanged) return res.status(409).json({error:'This fee item has student records. Only its category can be changed.'});
 }
 const {classId,academicYear,categoryId,description,amount,date}=req.body;
 const result=await pool.query('UPDATE fee_structures SET "classId"=$1,"academicYear"=$2,description=$3,amount=$4,date=$5,"categoryId"=$6 WHERE id=$7 RETURNING *',[classId,academicYear,description.trim(),amount,date,categoryId,req.params.id]);
 if(!result.rowCount) return res.status(404).json({error:'Fee item not found.'});
 res.json(result.rows[0]);
}));
app.delete('/api/fee-structures/:id',auth,admin,wrap(async(req,res)=>{
 const result=await pool.query('DELETE FROM fee_structures WHERE id=$1',[req.params.id]);
 if(!result.rowCount) return res.status(404).json({error:'Fee item not found.'});
 res.json({ok:true});
}));
app.post('/api/fee-categories',auth,admin,wrap(async(req,res)=>{
 const name=typeof req.body?.name==='string'?req.body.name.trim():'';
 if(!name||name.length>80) return res.status(400).json({error:'Enter a category name of up to 80 characters.'});
 const duplicate=await pool.query('SELECT 1 FROM fee_categories WHERE lower(name)=lower($1)',[name]);
 if(duplicate.rowCount) return res.status(409).json({error:'This category already exists.'});
 const result=await pool.query('INSERT INTO fee_categories VALUES ($1,$2) RETURNING *',[randomUUID(),name]);
 res.status(201).json(result.rows[0]);
}));
app.put('/api/fee-categories/:id',auth,admin,wrap(async(req,res)=>{
 const name=typeof req.body?.name==='string'?req.body.name.trim():'';
 if(!name||name.length>80) return res.status(400).json({error:'Enter a category name of up to 80 characters.'});
 const duplicate=await pool.query('SELECT 1 FROM fee_categories WHERE lower(name)=lower($1) AND id<>$2',[name,req.params.id]);
 if(duplicate.rowCount) return res.status(409).json({error:'This category already exists.'});
 const result=await pool.query('UPDATE fee_categories SET name=$1 WHERE id=$2 RETURNING *',[name,req.params.id]);
 if(!result.rowCount) return res.status(404).json({error:'Category not found.'});
 res.json(result.rows[0]);
}));
app.delete('/api/fee-categories/:id',auth,admin,wrap(async(req,res)=>{
 if(defaultFeeCategories.some(c=>c.id===req.params.id)) return res.status(409).json({error:'Standard categories cannot be deleted.'});
 const result=await pool.query('DELETE FROM fee_categories WHERE id=$1',[req.params.id]);
 if(!result.rowCount) return res.status(404).json({error:'Category not found.'});
 res.json({ok:true});
}));
const recordAccess=wrap(async(req,res,next)=>{
 if(req.user?.role==='admin') {next();return;}
 if(req.user?.role!=='teacher'||!req.user.teacherId) return res.status(403).json({error:'Access denied.'});
 if(req.params.entity==='attendance') {
  const ids=await teacherStudentIds(req.user.teacherId);
  if(req.params.id) {
   const existing=await pool.query('SELECT "studentId" FROM attendance WHERE id=$1',[req.params.id]);
   if(!existing.rows[0]||!ids.includes(existing.rows[0].studentId)) return res.status(403).json({error:'Class access required.'});
  }
  if(req.method!=='DELETE'&&!ids.includes(req.body?.studentId)) return res.status(403).json({error:'Class access required.'});
  next();return;
 }
 if(req.params.entity!=='grades') return res.status(403).json({error:'Access denied.'});
 const assignments=await pool.query('SELECT DISTINCT "classId" FROM lessons WHERE "teacherId"=$1',[req.user.teacherId]);
 const classes=assignments.rows.map(r=>r.classId);
 if(req.params.id) {
  const existing=await pool.query('SELECT "classId" FROM grades WHERE id=$1',[req.params.id]);
  if(!existing.rows[0]||!classes.includes(existing.rows[0].classId)) return res.status(403).json({error:'Class access required.'});
 }
 if(req.method!=='DELETE' && !classes.includes(req.body?.classId)) return res.status(403).json({error:'Class access required.'});
 if(req.method!=='DELETE') {
  const student=await pool.query('SELECT id FROM students WHERE id=$1 AND "classId"=$2',[req.body?.studentId,req.body?.classId]);
  const historical=req.params.id && await pool.query('SELECT id FROM grades WHERE id=$1 AND "studentId"=$2 AND "classId"=$3',[req.params.id,req.body?.studentId,req.body?.classId]);
  if(!student.rowCount && !(historical && historical.rowCount)) return res.status(400).json({error:'Student does not belong to this class.'});
 }
 next();
});
app.post('/api/records/:entity',auth,recordAccess,wrap(async(req,res)=>{
 const entity=entityOf(req.params.entity); if(!entity) return res.status(404).json({error:'Unknown collection.'});
 const error=validate(entity,req.body); if(error) return res.status(400).json({error});
 if(entity==='fees') {const error=await feeRecordError(req.body);if(error) return res.status(400).json({error});}
 const keys=fields[entity].map(f=>f.key), id=randomUUID();
 const result=await pool.query(`INSERT INTO "${entity}" (id,${keys.map(k=>'"'+k+'"').join(',')}) VALUES (${[id,...keys].map((_,i)=>'$'+(i+1)).join(',')}) RETURNING *`,[id,...keys.map(k=>req.body[k].trim())]);
 if(entity==='students') {
  const admissionNo=await generateAdmissionNo(pool);
  await pool.query('UPDATE students SET "admissionNo"=$1 WHERE id=$2 AND "admissionNo"=\'\'',[admissionNo,id]);
  result.rows[0].admissionNo=result.rows[0].admissionNo||admissionNo;
  await recordStudentHistory(pool,id,'Created',`Student added (${admissionNo}).`,req.user?.email||req.user?.name||'admin','','Approved').catch(()=>{});
 }
 if(entity==='teachers') {
  const employeeId=await generateEmployeeId(pool);
  await pool.query('UPDATE teachers SET "employeeId"=$1 WHERE id=$2 AND "employeeId"=\'\'',[employeeId,id]);
  result.rows[0].employeeId=result.rows[0].employeeId||employeeId;
 }
 res.status(201).json(result.rows[0]);
}));
app.put('/api/records/:entity/:id',auth,recordAccess,wrap(async(req,res)=>{
 const entity=entityOf(req.params.entity); if(!entity) return res.status(404).json({error:'Unknown collection.'});
 const error=validate(entity,req.body); if(error) return res.status(400).json({error});
 if(entity==='fees') {const error=await feeRecordError(req.body);if(error) return res.status(400).json({error});}
 const keys=fields[entity].map(f=>f.key);
 const result=await pool.query(`UPDATE "${entity}" SET ${keys.map((k,i)=>'"'+k+'"=$'+(i+1)).join(',')} WHERE id=$${keys.length+1} RETURNING *`,[...keys.map(k=>req.body[k].trim()),req.params.id]);
 if(!result.rowCount) return res.status(404).json({error:'Record not found.'});
 res.json(result.rows[0]);
}));
app.delete('/api/records/:entity/:id',auth,recordAccess,wrap(async(req,res)=>{
 const entity=entityOf(req.params.entity); if(!entity) return res.status(404).json({error:'Unknown collection.'});
 const result=await pool.query(`DELETE FROM "${entity}" WHERE id=$1`,[req.params.id]);
 if(!result.rowCount) return res.status(404).json({error:'Record not found.'});
 if(entity==='students') await cleanupStudentUploads(req.params.id);
 if(entity==='teachers') await cleanupStaffUploads(req.params.id);
 res.json({ok:true});
}));
app.get('/api/accounts',auth,admin,wrap(async(_req,res)=>{
 const result=await pool.query("SELECT u.id,u.name,u.email,u.role,coalesce(array_agg(l.student_id) FILTER (WHERE l.student_id IS NOT NULL),'{}') AS \"studentIds\",(SELECT teacher_id FROM user_teachers WHERE user_id=u.id) AS \"teacherId\" FROM users u LEFT JOIN user_students l ON l.user_id=u.id GROUP BY u.id ORDER BY u.name");
 res.json(result.rows);
}));
app.post('/api/accounts',auth,admin,wrap(async(req,res)=>{
 const {name,email,password,role,studentIds=[],teacherId}=req.body;
 if(typeof name!=='string'||!name.trim()||typeof email!=='string'||!email.includes('@')||typeof password!=='string'||password.length<8||!['admin','teacher','student','parent'].includes(role)||!Array.isArray(studentIds)||studentIds.some((id:unknown)=>typeof id!=='string')||(role==='student'&&studentIds.length!==1)||(role==='parent'&&!studentIds.length)||(role==='teacher'&&typeof teacherId!=='string')) return res.status(400).json({error:'Provide valid account details and linked records.'});
 const client=await pool.connect();
 try {
  await client.query('BEGIN'); const id=randomUUID();
  await client.query('INSERT INTO users VALUES ($1,$2,$3,$4,$5)',[id,name.trim(),email.trim().toLowerCase(),role,hashPassword(password)]);
  if(role==='student'||role==='parent') for(const sid of studentIds) await client.query('INSERT INTO user_students VALUES ($1,$2)',[id,sid]);
  if(role==='teacher') await client.query('INSERT INTO user_teachers VALUES ($1,$2)',[id,teacherId]);
  await client.query('COMMIT'); res.status(201).json({id,name,email,role,studentIds});
 } catch(e) { await client.query('ROLLBACK'); throw e; } finally { client.release(); }
}));
app.get('/api/logs/files',auth,admin,wrap(async(_req,res)=>{
 const files = await readSmsLogFileNames();
 res.json({files});
}));
app.get('/api/logs',auth,admin,wrap(async(req,res)=>{
 const apiFile = typeof req.query.apiFile==='string' ? req.query.apiFile.trim() : '';
 const date = typeof req.query.date==='string' ? req.query.date.trim() : '';
 if(!apiFile || !date) return res.status(400).json({error:'Select both an API file name and a date.'});
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date)) return res.status(400).json({error:'Date must use YYYY-MM-DD format.'});
 const result = await readSmsLogContent(apiFile, date);
 res.json(result);
}));
app.use('/api/students', createStudentExtraRouter(auth, admin));
app.use('/api/teachers', createTeacherExtraRouter(auth, admin));
app.use('/api/academic', createAcademicRouter(auth, admin));
app.use('/api/fees-mgmt', createFeesMgmtRouter(auth, admin));
app.use('/api/attendance-mgmt', createAttendanceMgmtRouter(auth, admin));
app.use('/api/exams-mgmt', createExamsRouter(auth, admin));
app.use('/api/homework', createHomeworkRouter(auth, admin));
app.use('/api/library', createLibraryRouter(auth, admin));
app.use('/api/transport', createTransportRouter(auth, admin));
app.use('/api/portal', createPortalRouter(auth, admin));
app.use('/api/materials', createMaterialsRouter(auth, admin));
app.use('/api/teacher-portal', createTeacherPortalRouter(auth));
app.use('/api/communications', createCommunicationsRouter(auth, admin));
app.use('/api/admissions', createAdmissionsRouter(auth, admin));
app.use('/api/inventory', createInventoryRouter(auth, admin));
app.use('/api/reports', createReportsRouter(auth, admin));
app.use('/api/system', createSystemRouter(auth, admin));
app.use('/api',(_req,res)=>res.status(404).json({error:'Endpoint not found.'}));
app.use(express.static(resolve('dist')));
app.get('*',(_req,res)=>res.sendFile(resolve('dist/index.html')));
app.use((err: Error & {code?:string;status?:number;type?:string},_req: Request,res: Response,_next: NextFunction)=>{
 console.error(err);
 res.locals.apiError = {name:err.name,message:err.message,code:err.code,stack:err.stack};
 if(err.type==='entity.parse.failed'||err.status===400) {
  res.status(400).json({error:'Invalid JSON request body.'});
  return;
 }
 res.status(err.code==='23505'||err.code==='23503'?409:500).json({error:err.code==='23505'?'A record with these details already exists.':err.code==='23503'?'A linked record is missing or still in use.':'Unable to complete the request. Check the database connection.'});
});
app.listen(Number(process.env.PORT || 3001),()=>console.log('Campusly API listening on '+(process.env.PORT || 3001)));
