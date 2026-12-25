import { pool } from './db';
import { academicYear, dateKey } from '../shared/model';

const currentStart=Number(academicYear().slice(0,4));
const classes=[
 {id:'grade-test-v1-class-10',name:'Grade 10 (Test)',section:'A',room:'Test 10'},
 {id:'grade-test-v1-class-11',name:'Grade 11 (Test)',section:'B',room:'Test 11'}
];
const names=['Ava Morgan','Leo Patel','Maya Chen','Sam Rivera','Nina Brooks','Owen Reed','Zoe Ellis','Ivy Shah'];
const students=names.map((name,i)=>({
 id:'grade-test-v1-student-'+(i+1),name:'Test '+name,
 email:'grade-test-student-'+(i+1)+'@example.test',classId:classes[Math.floor(i/4)].id,
 joined:(currentStart-1)+'-07-01',status:'Active'
}));
const teacher={id:'grade-test-v1-teacher',name:'Test Morgan Ellis',email:'grade-test-teacher@example.test',subject:'Mathematics'};
const subjects=[{name:'Mathematics',max:100},{name:'Science',max:80},{name:'English',max:50},{name:'History',max:40}];
const assessments=[
 {type:'Unit test',name:'Unit 1',month:'08',day:'20'},
 {type:'Unit test',name:'Unit 2',month:'10',day:'20'},
 {type:'Semester',name:'Semester 1',month:'12',day:'15'},
 {type:'Semester',name:'Semester 2',month:'05',day:'15'}
];
const client=await pool.connect();
const counts:Record<string,number>={classes:0,students:0,teachers:0,lessons:0,grades:0};
try {
 await client.query('BEGIN');
 for(const c of classes) {
  const result=await client.query('INSERT INTO classes (id,name,section,room) VALUES ($1,$2,$3,$4) ON CONFLICT (id) DO NOTHING',[c.id,c.name,c.section,c.room]);
  counts.classes+=result.rowCount||0;
 }
 const t=await client.query('INSERT INTO teachers (id,name,email,subject) VALUES ($1,$2,$3,$4) ON CONFLICT (id) DO NOTHING',[teacher.id,teacher.name,teacher.email,teacher.subject]);
 counts.teachers+=t.rowCount||0;
 for(const s of students) {
  const result=await client.query('INSERT INTO students (id,name,email,"classId",joined,status) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (id) DO NOTHING',[s.id,s.name,s.email,s.classId,s.joined,s.status]);
  counts.students+=result.rowCount||0;
 }
 for(const c of classes) {
  for(const subject of subjects) await client.query(
   'INSERT INTO class_subjects (id,"classId",name) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING',
   ['grade-test-subject-'+c.id+'-'+subject.name.toLowerCase(),c.id,subject.name]);
  const result=await client.query('INSERT INTO lessons (id,"classId",subject,"teacherId",date,time) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (id) DO NOTHING',
   ['grade-test-v1-lesson-'+c.id,c.id,teacher.subject,teacher.id,dateKey(),'09:00']);
  counts.lessons+=result.rowCount||0;
 }
 for(const start of [currentStart-1,currentStart]) {
  const year=start+'-'+(start+1);
  for(const [i,s] of students.entries()) for(const [a,assessment] of assessments.entries()) for(const [j,subject] of subjects.entries()) {
   const date=(assessment.month==='05'?start+1:start)+'-'+assessment.month+'-'+assessment.day;
   const percent=55+((i*13+a*9+j*7+(start%3)*4)%46);
   const score=Math.round(subject.max*percent/100);
   const id='grade-test-v1-'+start+'-'+(i+1)+'-'+(a+1)+'-'+(j+1);
   const result=await client.query(
    'INSERT INTO grades (id,"studentId","classId","academicYear","assessmentType","assessmentName",subject,score,total,date) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT (id) DO NOTHING',
    [id,s.id,s.classId,year,assessment.type,assessment.name,subject.name,String(score),String(subject.max),date]);
   counts.grades+=result.rowCount||0;
  }
 }
 await client.query('COMMIT');
 console.log('Grade test seed complete. Newly inserted:',counts);
 console.log('Select Grade 10 (Test) · A or Grade 11 (Test) · B in Grades.');
} catch(error) {
 await client.query('ROLLBACK');throw error;
} finally {client.release();await pool.end();}
