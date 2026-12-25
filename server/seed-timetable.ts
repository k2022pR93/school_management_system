import { pool } from './db';
import { academicYear, type Row } from '../shared/model';
import { lessonDate, lessonsForDay, monday, yearStart } from '../shared/timetable';

const start=Number(academicYear().slice(0,4));
const classIds=['grade-test-v1-class-10','grade-test-v1-class-11'];
const subjects=['Mathematics','Science','English','History'];
const names=[
 ['Test Morgan Ellis','Test Riley Stone','Test Casey Vale','Test Jordan Finch'],
 ['Test Taylor West','Test Avery Lake','Test Quinn Wells','Test Robin Hayes']
];
const client=await pool.connect();
let teachersAdded=0, periodsAdded=0, skipped=0;
try {
 await client.query('BEGIN');
 const classes=await client.query('SELECT id FROM classes WHERE id=ANY($1::text[])',[classIds]);
 if(classes.rowCount!==classIds.length) throw new Error('Run npm run db:seed:grades first to create the test classes.');
 const existingTeacher=await client.query('SELECT id FROM teachers WHERE id=$1',['grade-test-v1-teacher']);
 if(!existingTeacher.rowCount) throw new Error('The grade-test teacher is missing. Run npm run db:seed:grades first.');
 const teacherIds:string[][]=[];
 for(const [c] of classIds.entries()) {
  teacherIds[c]=[];
  for(const [s,subject] of subjects.entries()) {
   const id=c===0&&s===0?'grade-test-v1-teacher':'timetable-test-v1-teacher-'+c+'-'+s;
   teacherIds[c][s]=id;
   if(id==='grade-test-v1-teacher') continue;
   const result=await client.query('INSERT INTO teachers (id,name,email,subject) VALUES ($1,$2,$3,$4) ON CONFLICT (id) DO NOTHING',
    [id,names[c][s],'timetable-test-'+c+'-'+s+'@example.test',subject]);
   teachersAdded+=result.rowCount||0;
  }
 }
 const existing=(await client.query('SELECT * FROM lessons WHERE "classId"=ANY($1::text[])',[classIds])).rows as Row[];
 for(const y of [start-1,start]) {
  const year=y+'-'+(y+1), week=monday(yearStart(year));
  for(const [c,classId] of classIds.entries()) for(let day=1;day<=6;day++) {
   for(let slot=0;slot<4;slot++) {
    const subjectIndex=(slot+day-1)%subjects.length;
    const time=(9+slot)+':'+(c===0?'00':'30');
    const normalizedTime=time.padStart(5,'0');
    if(lessonsForDay(existing,year,classId,day).some(l=>l.time===normalizedTime)) {skipped++;continue;}
    const id='timetable-test-v1-'+y+'-'+c+'-'+day+'-'+slot;
    const date=lessonDate(year,day,week), subject=subjects[subjectIndex], teacherId=teacherIds[c][subjectIndex];
    const result=await client.query('INSERT INTO lessons (id,"classId",subject,"teacherId",date,time) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (id) DO NOTHING',
     [id,classId,subject,teacherId,date,normalizedTime]);
    if(result.rowCount) {periodsAdded++;existing.push({id,classId,subject,teacherId,date,time:normalizedTime});}
   }
  }
 }
 await client.query('COMMIT');
 console.log('Timetable test seed complete. Newly inserted:',{teachers:teachersAdded,periods:periodsAdded,occupiedSlotsSkipped:skipped});
 console.log('Select Grade 10 (Test) · A or Grade 11 (Test) · B in Timetable.');
} catch(error) {await client.query('ROLLBACK');throw error;}
finally {client.release();await pool.end();}
