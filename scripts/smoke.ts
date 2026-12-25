import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
const database = process.env.TEST_DATABASE_URL;
if (!database) throw new Error('Set TEST_DATABASE_URL to an initialized disposable test database.');
const port = 3187;
const child = spawn(process.execPath,['--import','tsx','server/index.ts'],{
 env:{...process.env,DATABASE_URL:database,PORT:String(port)},stdio:['ignore','pipe','pipe']
});
let logs='';
child.stdout.on('data',chunk=>{logs+=chunk;});
child.stderr.on('data',chunk=>{logs+=chunk;});
const base='http://127.0.0.1:'+port+'/api';
async function request(path:string,method='GET',body?:unknown,cookie?:string) {
 const response=await fetch(base+path,{method,headers:{...(body?{'Content-Type':'application/json'}:{}),...(cookie?{Cookie:cookie}:{})},body:body?JSON.stringify(body):undefined});
 const data=await response.json() as Record<string,any>;
 if(!response.ok) throw new Error(path+' '+response.status+' '+JSON.stringify(data));
 return {data,cookie:response.headers.get('set-cookie')?.split(';')[0]};
}
try {
 let listening=false;
 for(let i=0;i<50;i++) {
  try {await fetch(base+'/me');listening=true;break;} catch {await new Promise(r=>setTimeout(r,200));}
 }
 if(!listening) throw new Error('Server did not start. '+logs);
 const password=process.env.SEED_PASSWORD||'CampuslyDemo2026!';
 const sessions:Record<string,string>={};
 for(const role of ['admin','teacher','student','parent']) {
  const login=await request('/login','POST',{email:role+'@campusly.edu',password,role});
  assert.equal(login.data.role,role); assert.ok(login.cookie); sessions[role]=login.cookie;
 }
 const admin=await request('/data','GET',undefined,sessions.admin);
 const sampleStudent=admin.data.students[0];
 const category=await request('/fee-categories','POST',{name:'Smoke activity category'},sessions.admin);
 const feeItem=await request('/fee-structures','POST',{
  classId:sampleStudent.classId,academicYear:admin.data.grades[0].academicYear,categoryId:category.data.id,
  description:'Smoke test activity fee',amount:'125',date:'2026-12-20'
 },sessions.admin);
 await request('/records/fees','POST',{
  studentId:sampleStudent.id,classId:feeItem.data.classId,academicYear:feeItem.data.academicYear,
  structureId:feeItem.data.id,description:feeItem.data.description,amount:feeItem.data.amount,
  date:feeItem.data.date,status:'Paid'
 },sessions.admin);
 const student=await request('/data','GET',undefined,sessions.student);
 const parent=await request('/data','GET',undefined,sessions.parent);
 const teacher=await request('/data','GET',undefined,sessions.teacher);
 assert.ok(teacher.data.classes.length);
 assert.ok(teacher.data.grades.every((g:{classId:string})=>teacher.data.classes.some((c:{id:string})=>c.id===g.classId)));
 assert.ok(teacher.data.announcements.some((a:{audience:string})=>a.audience==='Everyone'));
 const assignedStudent=teacher.data.students.find((s:{classId:string})=>teacher.data.classes.some((c:{id:string})=>c.id===s.classId));
 assert.ok(assignedStudent);
 await request('/attendance/batch','POST',{date:'2099-01-02',marks:[{studentId:assignedStudent.id,status:'Present'}]},sessions.teacher);
 const teacherGrade=teacher.data.grades[0];
 if(teacherGrade) {
  const {studentId,classId,academicYear,assessmentType,assessmentName,subject,score,total,date}=teacherGrade;
  await request('/records/grades','POST',{studentId,classId,academicYear,assessmentType,assessmentName,subject,score,total,date},sessions.teacher);
 }
 assert.ok(admin.data.students.length>student.data.students.length);
 assert.equal(student.data.students.length,1);
 assert.equal(parent.data.students[0].id,student.data.students[0].id);
 const suffix=randomUUID().slice(0,8);
 const created=await request('/records/students','POST',{name:'Smoke Test '+suffix,email:'smoke-'+suffix+'@example.test',classId:admin.data.classes[0].id,joined:new Date().toISOString().slice(0,10),status:'Active'},sessions.admin);
 await request('/attendance/batch','POST',{date:'2099-01-01',marks:[{studentId:created.data.id,status:'Present'}]},sessions.admin);
 const updated=await request('/data','GET',undefined,sessions.admin);
 assert.ok(updated.data.attendance.some((a:{studentId:string;date:string})=>a.studentId===created.data.id&&a.date==='2099-01-01'));
 for(const cookie of Object.values(sessions)) await request('/logout','POST',undefined,cookie);
 console.log('Portal sign-in, teacher grades, scoped records, student creation and attendance register passed.');
} finally {child.kill();}
