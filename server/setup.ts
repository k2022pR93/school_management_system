import { readFile } from 'node:fs/promises';
import { pool, hashPassword } from './db';
import { entities, fields } from '../shared/model';
import { seedData, demoUsers } from '../shared/seed';
const client = await pool.connect();
try {
 await client.query('BEGIN');
 await client.query(await readFile(new URL('./schema.sql', import.meta.url),'utf8'));
 const data = seedData();
 for (const entity of ['classes','teachers',...entities.filter(e=>e!=='classes' && e!=='teachers')] as typeof entities) {
  const keys = ['id',...fields[entity].map(f=>f.key)];
  for (const row of data[entity]) await client.query(
   `INSERT INTO "${entity}" (${keys.map(k=>'"'+k+'"').join(',')}) VALUES (${keys.map((_,i)=>'$'+(i+1)).join(',')}) ON CONFLICT (id) DO NOTHING`, keys.map(k=>row[k]));
 }
 for (const user of Object.values(demoUsers)) {
  await client.query('INSERT INTO users (id,name,email,role,password) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (id) DO NOTHING',[user.id,user.name,user.email,user.role,hashPassword(process.env.SEED_PASSWORD || 'CampuslyDemo2026!')]);
  if(user.studentId) await client.query('INSERT INTO user_students VALUES ($1,$2) ON CONFLICT DO NOTHING',[user.id,user.studentId]);
  if(user.teacherId) await client.query('INSERT INTO user_teachers VALUES ($1,$2) ON CONFLICT DO NOTHING',[user.id,user.teacherId]);
 }
 await client.query('COMMIT');
 console.log('Database initialized with sample school records and demo accounts.');
} catch(error) { await client.query('ROLLBACK'); throw error; }
finally { client.release(); await pool.end(); }
