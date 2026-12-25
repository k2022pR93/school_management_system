export type Role = 'admin' | 'teacher' | 'student' | 'parent';
export type Entity = 'students' | 'teachers' | 'classes' | 'attendance' | 'grades' | 'fees' | 'lessons' | 'announcements';
export type Row = { id: string; [key: string]: string };
export type Database = Record<Entity, Row[]> & {feeStructures:Row[];feeCategories:Row[];classSubjects:Row[]};
export type User = { id: string; name: string; email: string; role: Role; studentId?: string; teacherId?: string };
export const entities: Entity[] = ['students','teachers','classes','attendance','grades','fees','lessons','announcements'];
export const labels: Record<Entity,string> = { students:'Students', teachers:'Teachers', classes:'Classes', attendance:'Attendance', grades:'Grades', fees:'Fees', lessons:'Timetable', announcements:'Announcements' };
export type Field = { key: string; label: string; type?: 'date'|'number'|'time'|'select'|'textarea'; options?: string[]; ref?: Entity; optional?: boolean };
export const fields: Record<Entity, Field[]> = {
 students: [{key:'name',label:'Full name'},{key:'email',label:'Email'},{key:'classId',label:'Class',ref:'classes'},{key:'joined',label:'Joined',type:'date'},{key:'status',label:'Status',type:'select',options:['Active','Inactive']}],
 teachers: [{key:'name',label:'Full name'},{key:'email',label:'Email'},{key:'subject',label:'Subject'}],
 classes: [{key:'name',label:'Class name'},{key:'section',label:'Section'},{key:'room',label:'Room'}],
 attendance: [{key:'studentId',label:'Student',ref:'students'},{key:'date',label:'Date',type:'date'},{key:'status',label:'Status',type:'select',options:['Present','Absent','Late']}],
 grades: [{key:'studentId',label:'Student',ref:'students'},{key:'classId',label:'Class',ref:'classes'},{key:'academicYear',label:'Academic year'},{key:'assessmentType',label:'Assessment type',type:'select',options:['Unit test','Semester','Unspecified']},{key:'assessmentName',label:'Assessment name'},{key:'subject',label:'Subject'},{key:'score',label:'Marks obtained',type:'number'},{key:'total',label:'Maximum marks',type:'number'},{key:'date',label:'Date',type:'date'}],
 fees: [{key:'studentId',label:'Student',ref:'students'},{key:'classId',label:'Class',ref:'classes'},{key:'academicYear',label:'Academic year'},{key:'structureId',label:'Fee item'},{key:'description',label:'Description'},{key:'amount',label:'Amount',type:'number'},{key:'status',label:'Status',type:'select',options:['Paid','Pending']},{key:'date',label:'Due date',type:'date'}],
 lessons: [{key:'classId',label:'Class',ref:'classes'},{key:'subject',label:'Subject'},{key:'teacherId',label:'Teacher',ref:'teachers'},{key:'date',label:'Date',type:'date'},{key:'time',label:'Time',type:'time'}],
 announcements: [{key:'title',label:'Title'},{key:'body',label:'Message',type:'textarea'},{key:'date',label:'Date',type:'date'},{key:'audience',label:'Audience',type:'select',options:['Everyone','Teachers','Students','Parents']}]
};
export function dateKey(d = new Date()) { return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-'); }
export function dayOffset(n: number) { const d = new Date(); d.setDate(d.getDate()+n); return dateKey(d); }
export function academicYear(date=dateKey()) {
 const year=Number(date.slice(0,4))-(Number(date.slice(5,7))<7?1:0);
 return year+'-'+(year+1);
}
export function academicYearOptions(existing:string[]=[]) {
 const current=Number(academicYear().slice(0,4));
 const nearby=[-2,-1,0,1,2].map(offset=>(current+offset)+'-'+(current+offset+1));
 return Array.from(new Set([...nearby,...existing])).filter(y=>
  /^\d{4}-\d{4}$/.test(y)&&Number(y.slice(5))===Number(y.slice(0,4))+1
 ).sort().reverse();
}
export const defaultFeeCategories:Row[]=[
 {id:'tuition',name:'Tuition'}, {id:'admission',name:'Admission'}, {id:'examination',name:'Examination'},
 {id:'transport',name:'Transport'}, {id:'laboratory',name:'Laboratory'}, {id:'library',name:'Library'},
 {id:'sports',name:'Sports'}, {id:'other',name:'Other'}
];
export function feeCategoryFor(description:string) {
 const text=description.toLowerCase();
 return defaultFeeCategories.find(c=>c.id!=='other'&&text.includes(c.name.toLowerCase()))?.id||'other';
}
export function deriveClassSubjects(lessons:Row[],grades:Row[]):Row[] {
 const subjects=new Map<string,Row>();
 for(const row of [...lessons,...grades]) {
  const name=row.subject?.trim(), classId=row.classId;
  if(!name||!classId) continue;
  const key=classId+'|'+name.toLowerCase();
  if(!subjects.has(key)) subjects.set(key,{id:'subject-'+encodeURIComponent(key),classId,name});
 }
 return Array.from(subjects.values());
}
export function gradeSummary(rows:Row[]) {
 const obtained=rows.reduce((n,r)=>n+Number(r.score),0), maximum=rows.reduce((n,r)=>n+Number(r.total),0);
 const percentage=maximum?Math.round(obtained/maximum*1000)/10:0;
 const grade=percentage>=90?'A':percentage>=80?'B':percentage>=70?'C':percentage>=60?'D':'F';
 return {obtained,maximum,percentage,grade};
}
