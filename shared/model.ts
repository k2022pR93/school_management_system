export type Role = 'admin' | 'student' | 'parent';
export type Entity = 'students' | 'teachers' | 'classes' | 'attendance' | 'grades' | 'fees' | 'lessons' | 'announcements';
export type Row = { id: string; [key: string]: string };
export type Database = Record<Entity, Row[]>;
export type User = { id: string; name: string; email: string; role: Role; studentId?: string };
export const entities: Entity[] = ['students','teachers','classes','attendance','grades','fees','lessons','announcements'];
export const labels: Record<Entity,string> = { students:'Students', teachers:'Teachers', classes:'Classes', attendance:'Attendance', grades:'Grades', fees:'Fees', lessons:'Timetable', announcements:'Announcements' };
export type Field = { key: string; label: string; type?: 'date'|'number'|'time'|'select'|'textarea'; options?: string[]; ref?: Entity; optional?: boolean };
export const fields: Record<Entity, Field[]> = {
 students: [{key:'name',label:'Full name'},{key:'email',label:'Email'},{key:'classId',label:'Class',ref:'classes'},{key:'joined',label:'Joined',type:'date'},{key:'status',label:'Status',type:'select',options:['Active','Inactive']}],
 teachers: [{key:'name',label:'Full name'},{key:'email',label:'Email'},{key:'subject',label:'Subject'}],
 classes: [{key:'name',label:'Class name'},{key:'section',label:'Section'},{key:'room',label:'Room'}],
 attendance: [{key:'studentId',label:'Student',ref:'students'},{key:'date',label:'Date',type:'date'},{key:'status',label:'Status',type:'select',options:['Present','Absent','Late']}],
 grades: [{key:'studentId',label:'Student',ref:'students'},{key:'subject',label:'Subject'},{key:'score',label:'Score',type:'number'},{key:'total',label:'Out of',type:'number'},{key:'date',label:'Date',type:'date'}],
 fees: [{key:'studentId',label:'Student',ref:'students'},{key:'description',label:'Description'},{key:'amount',label:'Amount',type:'number'},{key:'status',label:'Status',type:'select',options:['Paid','Pending']},{key:'date',label:'Due date',type:'date'}],
 lessons: [{key:'classId',label:'Class',ref:'classes'},{key:'subject',label:'Subject'},{key:'teacherId',label:'Teacher',ref:'teachers'},{key:'date',label:'Date',type:'date'},{key:'time',label:'Time',type:'time'}],
 announcements: [{key:'title',label:'Title'},{key:'body',label:'Message',type:'textarea'},{key:'date',label:'Date',type:'date'},{key:'audience',label:'Audience',type:'select',options:['Everyone','Students','Parents']}]
};
export function dateKey(d = new Date()) { return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-'); }
export function dayOffset(n: number) { const d = new Date(); d.setDate(d.getDate()+n); return dateKey(d); }
