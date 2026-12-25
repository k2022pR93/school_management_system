import { createHash } from 'node:crypto';
import { pool } from './db';
import { academicYear, dayOffset } from '../shared/model';

// Stable IDs make this safe to run repeatedly without duplicating or overwriting records.
function seedId(...parts: string[]) {
 return 'demo-fee-' + createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0,24);
}
const items = [
 {name:'Annual tuition',category:'tuition',amount:'450',due:14},
 {name:'Examination fee',category:'examination',amount:'75',due:21},
 {name:'School transport',category:'transport',amount:'120',due:10},
 {name:'Laboratory materials',category:'laboratory',amount:'55',due:18},
 {name:'Library membership',category:'library',amount:'30',due:7},
 {name:'Sports activities',category:'sports',amount:'40',due:25},
 {name:'Admission fee',category:'admission',amount:'150',due:30}
];
const client = await pool.connect();
try {
 await client.query('BEGIN');
 const year = academicYear();
 const classes = (await client.query<{id:string}>('SELECT id FROM classes ORDER BY id')).rows;
 if (!classes.length) throw new Error('Add at least one class before seeding fees.');
 let structures = 0, payments = 0;
 for (const cls of classes) {
  const students = (await client.query<{id:string}>('SELECT id FROM students WHERE "classId"=$1 ORDER BY id',[cls.id])).rows;
  for (const item of items) {
   const id = seedId(year,cls.id,item.name);
   const date = dayOffset(item.due);
   const created = await client.query(
    'INSERT INTO fee_structures (id,"classId","academicYear",description,amount,date,"categoryId") VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (id) DO NOTHING',
    [id,cls.id,year,item.name,item.amount,date,item.category]);
   structures += created.rowCount || 0;
   // Read the saved values in case a demo item was edited after an earlier run.
   const saved = (await client.query('SELECT description,amount,date FROM fee_structures WHERE id=$1',[id])).rows[0];
   for (const [index,student] of students.entries()) {
    const payment = await client.query(
     'INSERT INTO fees (id,"studentId","classId","academicYear","structureId",description,amount,status,date) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT (id) DO NOTHING',
     [seedId(id,student.id),student.id,cls.id,year,id,saved.description,saved.amount,(index+items.indexOf(item))%3===0?'Pending':'Paid',saved.date]);
    payments += payment.rowCount || 0;
   }
  }
 }
 await client.query('COMMIT');
 console.log(`Added ${structures} sample fee items and ${payments} student fee records for ${year}.`);
} catch(error) { await client.query('ROLLBACK'); throw error; }
finally { client.release(); await pool.end(); }
