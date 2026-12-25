import { pool } from './db';
import { academicYear } from '../shared/model';
import { lessonDate, monday, yearStart } from '../shared/timetable';

const current=Number(academicYear().slice(0,4));
const classes=[
 {id:'history-test-class-9',name:'Grade 9 (History Test)',section:'A',room:'Test 91',subjects:['Mathematics','Science','English']},
 {id:'history-test-class-10',name:'Grade 10 (History Test)',section:'B',room:'Test 101',subjects:['History','Geography','English']}
];
const names=[['Ava Reed','Leo Stone','Maya Vale','Sam Brooks'],['Nina Lake','Owen West','Zoe Finch','Ivy Wells']];
const feeItems=[
 {name:'Tuition fee',category:'tuition',amount:'450',month:'08'},
 {name:'Examination fee',category:'examination',amount:'75',month:'12'},
 {name:'Library fee',category:'library',amount:'30',month:'02'}
];
const client=await pool.connect();
const counts:Record<string,number>={};
async function insert(kind:string,sql:string,values:string[]) {
 const result=await client.query(sql,values);
 counts[kind]=(counts[kind]||0)+(result.rowCount||0);
}
try {
 await client.query('BEGIN');
 for(const [c,cls] of classes.entries()) {
  await insert('classes','INSERT INTO classes (id,name,section,room) VALUES ($1,$2,$3,$4) ON CONFLICT (id) DO NOTHING',
   [cls.id,cls.name,cls.section,cls.room]);
  for(const [j,subject] of cls.subjects.entries()) {
   await insert('subjects','INSERT INTO class_subjects (id,"classId",name) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING',
    ['history-test-subject-'+c+'-'+j,cls.id,subject]);
   await insert('teachers','INSERT INTO teachers (id,name,email,subject) VALUES ($1,$2,$3,$4) ON CONFLICT (id) DO NOTHING',
    ['history-test-teacher-'+c+'-'+j,'Test '+subject+' Teacher '+(c+1),'history-test-teacher-'+c+'-'+j+'@example.test',subject]);
  }
  for(const [i,name] of names[c].entries()) {
   await insert('students','INSERT INTO students (id,name,email,"classId",joined,status) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (id) DO NOTHING',
    ['history-test-student-'+c+'-'+i,'Test '+name,'history-test-student-'+c+'-'+i+'@example.test',cls.id,(current-2)+'-07-01','Active']);
  }
  for(const start of [current-2,current-1]) {
   const year=start+'-'+(start+1);
   const week=monday(yearStart(year));
   for(const [i] of names[c].entries()) {
    const student='history-test-student-'+c+'-'+i;
    for(const month of ['08','09','10','11','12','02','05']) for(const day of ['05','12','19']) {
     const date=(month<'07'?start+1:start)+'-'+month+'-'+day;
     const n=i+Number(month)+Number(day)+c+start;
     const status=n%9===0?'Absent':n%7===0?'Late':'Present';
     await insert('attendance','INSERT INTO attendance (id,"studentId",date,status) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING',
      ['history-test-att-'+start+'-'+c+'-'+i+'-'+month+'-'+day,student,date,status]);
    }
    for(const [a,assessment] of ['Unit 1','Unit 2','Semester 1','Semester 2'].entries()) for(const [j,subject] of cls.subjects.entries()) {
     const date=[start+'-08-20',start+'-10-20',start+'-12-15',(start+1)+'-05-15'][a];
     const score=String(60+(i*7+j*5+a*3+c*4+start)%41);
     await insert('grades','INSERT INTO grades (id,"studentId","classId","academicYear","assessmentType","assessmentName",subject,score,total,date) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT (id) DO NOTHING',
      ['history-test-grade-'+start+'-'+c+'-'+i+'-'+a+'-'+j,student,cls.id,year,a<2?'Unit test':'Semester',assessment,subject,score,'100',date]);
    }
   }
   for(const [j,item] of feeItems.entries()) {
    const id='history-test-fee-item-'+start+'-'+c+'-'+j;
    const date=(item.month<'07'?start+1:start)+'-'+item.month+'-20';
    await insert('fee items','INSERT INTO fee_structures (id,"classId","academicYear",description,amount,date,"categoryId") VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (id) DO NOTHING',
     [id,cls.id,year,item.name,item.amount,date,item.category]);
    const saved=(await client.query('SELECT description,amount,date FROM fee_structures WHERE id=$1',[id])).rows[0];
    for(const [i] of names[c].entries()) await insert('fee records',
     'INSERT INTO fees (id,"studentId","classId","academicYear","structureId",description,amount,status,date) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT (id) DO NOTHING',
     ['history-test-payment-'+start+'-'+c+'-'+j+'-'+i,'history-test-student-'+c+'-'+i,cls.id,year,id,saved.description,saved.amount,(i+j)%3===0?'Pending':'Paid',saved.date]);
   }
   for(let day=1;day<=6;day++) for(let slot=0;slot<2;slot++) {
    const j=(day+slot-1)%cls.subjects.length;
    await insert('periods','INSERT INTO lessons (id,"classId",subject,"teacherId",date,time) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (id) DO NOTHING',
     ['history-test-lesson-'+start+'-'+c+'-'+day+'-'+slot,cls.id,cls.subjects[j],'history-test-teacher-'+c+'-'+j,lessonDate(year,day,week),slot?'10:00':'09:00']);
   }
  }
 }
 await client.query('COMMIT');
 console.log('Historical test data added for '+(current-2)+'-'+(current-1)+' and '+(current-1)+'-'+current+':',counts);
} catch(error) {await client.query('ROLLBACK');throw error;}
finally {client.release();await pool.end();}
