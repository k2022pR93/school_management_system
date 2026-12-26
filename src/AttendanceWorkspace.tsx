import { useState, type FormEvent } from 'react';
import { CalendarDays, ClipboardCheck, History, Pencil, Trash2 } from 'lucide-react';
import { academicYear, academicYearOptions, dateKey, type Database, type Row } from '../shared/model';
import { computeAttendanceStats, STUDENT_ATTENDANCE_STATUSES } from '../shared/attendance';
import { className, displayDate } from './Dashboard';
import { StudentPicker } from './StudentPicker';
import './attendance-workspace.css';

type Mark = {studentId:string;status:string};
type Props = {
 db:Database; canMark:boolean;
 save:(date:string,marks:Mark[])=>Promise<void>;
 edit:(r:Row)=>void; remove:(r:Row)=>void;
};

export function AttendanceWorkspace({db,canMark,save,edit,remove}:Props) {
 const [tab,setTab]=useState<'register'|'history'>(canMark?'register':'history');
 const [studentId,setStudentId]=useState(db.students.length===1?db.students[0].id:''),[historyMonth,setHistoryMonth]=useState(dateKey().slice(0,7));
 function showStudent(id:string,month=dateKey().slice(0,7)) {setStudentId(id);setHistoryMonth(month);setTab('history');}
 return <>
  <div className="attendance-tabs" role="tablist" aria-label="Attendance views">
   {canMark&&<button role="tab" aria-selected={tab==='register'} onClick={()=>setTab('register')}><ClipboardCheck size={17}/> Daily register</button>}
   <button role="tab" aria-selected={tab==='history'} onClick={()=>setTab('history')}><History size={17}/> Student history</button>
  </div>
  {tab==='register'&&canMark&&<DailyRegister db={db} save={save} showStudent={showStudent}/>}
  {tab==='history'&&<StudentHistory key={historyMonth} db={db} studentId={studentId} setStudentId={setStudentId} initialMonth={historyMonth} canMark={canMark} edit={edit} remove={remove}/>}
 </>;
}

function DailyRegister({db,save,showStudent}:{db:Database;save:Props['save'];showStudent:(id:string,month?:string)=>void}) {
 const [date,setDate]=useState(dateKey()),[year,setYear]=useState(academicYear()),[classId,setClassId]=useState('');
 const [draft,setDraft]=useState<Record<string,string>>({}),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState('');
 const students=db.students.filter(s=>s.classId===classId&&s.status==='Active').sort((a,b)=>a.name.localeCompare(b.name));
 const years=academicYearOptions(db.attendance.map(a=>academicYear(a.date)));
 const saved=new Map(db.attendance.filter(a=>a.date===date).map(a=>[a.studentId,a.status]));
 const status=(id:string)=>draft[id]??saved.get(id)??'';
 const marked=students.filter(s=>status(s.id)).length;
 function reset() {setDraft({});setMessage('');setError('');}
 function changeYear(value:string) {
  setYear(value);setDate(value===academicYear()?dateKey():value.slice(0,4)+'-07-01');reset();
 }
 function changeDate(value:string) {
  if(value&&Number(academicYear(value).slice(0,4))>Number(academicYear().slice(0,4))) return;
  setDate(value);if(value) setYear(academicYear(value));reset();
 }
 async function submit(e:FormEvent) {
  e.preventDefault();setBusy(true);setError('');setMessage('');
  try {
   await save(date,students.filter(s=>status(s.id)).map(s=>({studentId:s.id,status:status(s.id)})));
   setDraft({});setMessage('Attendance saved successfully.');
  } catch(e) {setError((e as Error).message);} finally {setBusy(false);}
 }
 return <section className="panel table-panel attendance-panel">
  <form onSubmit={submit}>
   <div className="attendance-filters">
    <label>Academic year<select value={year} onChange={e=>changeYear(e.target.value)}>{years.map(y=><option key={y}>{y}</option>)}</select></label>
    <label>Class<select required value={classId} onChange={e=>{setClassId(e.target.value);reset();}}><option value="">Select class</option>{db.classes.map(c=><option key={c.id} value={c.id}>{className(db,c.id)}</option>)}</select></label>
    <label>Date<input required type="date" value={date} min={year.slice(0,4)+'-07-01'} max={year.slice(5)+'-06-30'} onChange={e=>changeDate(e.target.value)}/></label>
   </div>
   {!classId?<div className="empty">Select a class to load its students.</div>:<>
    <div className="attendance-toolbar"><div><b>Student register</b><small>{marked} of {students.length} marked</small></div>
     <div style={{display:'flex',gap:6,flexWrap:'wrap'}}>
      {STUDENT_ATTENDANCE_STATUSES.map(st=><button key={st} type="button" className="secondary" disabled={!students.length||busy} onClick={()=>{setDraft(Object.fromEntries(students.map(s=>[s.id,st])));setMessage('');}}>{st==='Present'?'Mark all present':'All '+st}</button>)}
     </div></div>
    <div className="table-scroll"><table><thead><tr><th>Student</th><th>Attendance</th><th>History</th></tr></thead>
     <tbody>{students.map(s=><tr key={s.id}><td><b>{s.name}</b></td><td><select aria-label={'Attendance for '+s.name} value={status(s.id)} onChange={e=>{setDraft(d=>({...d,[s.id]:e.target.value}));setMessage('');}}>
      <option value="" disabled={saved.has(s.id)}>Select status</option>{STUDENT_ATTENDANCE_STATUSES.map(v=><option key={v}>{v}</option>)}</select></td>
      <td><button type="button" className="clear-filters" onClick={()=>showStudent(s.id,date.slice(0,7))}><History size={15}/> View history</button></td></tr>)}</tbody></table>
     {!students.length&&<div className="empty">No active students in this class.</div>}</div>
    <div className="attendance-footer"><span className="muted">Unmarked students will be left unchanged.</span><button className="primary" disabled={busy||!marked||!date}>{busy?'Saving…':'Save attendance'}</button></div>
   </>}
   {message&&<div className="attendance-message" role="status">{message}</div>}
   {error&&<div className="error" role="alert">{error}</div>}
  </form>
 </section>;
}


function StudentHistory({db,studentId,setStudentId,initialMonth,canMark,edit,remove}:{db:Database;studentId:string;setStudentId:(id:string)=>void;initialMonth:string;canMark:boolean;edit:(r:Row)=>void;remove:(r:Row)=>void}) {
 const [year,setYear]=useState(academicYear(initialMonth+'-01'));
 const [classId,setClassId]=useState(db.students.find(s=>s.id===studentId)?.classId||'');
 const [month,setMonth]=useState(initialMonth);
 const years=academicYearOptions(db.attendance.map(a=>academicYear(a.date)));
 const months=Array.from({length:12},(_,i)=>{
  const index=6+i, y=Number(year.slice(0,4))+Math.floor(index/12), m=index%12+1;
  return y+'-'+String(m).padStart(2,'0');
 });
 const students=db.students.filter(s=>s.classId===classId);
 const selected=students.find(s=>s.id===studentId);
 const records=db.attendance.filter(a=>a.studentId===studentId&&academicYear(a.date)===year)
  .sort((a,b)=>b.date.localeCompare(a.date));
 const monthlyRecords=records.filter(r=>r.date.startsWith(month));
 const monthStats=computeAttendanceStats(monthlyRecords.map(r=>r.status));
 const yearStats=computeAttendanceStats(records.map(r=>r.status));
 return <section className="panel table-panel attendance-panel">
  <div className="attendance-filters">
   <label>Academic year<select value={year} onChange={e=>{const y=e.target.value;setYear(y);setMonth(y===academicYear()?dateKey().slice(0,7):y.slice(0,4)+'-07');setClassId('');setStudentId('');}}>
    {years.map(y=><option key={y}>{y}</option>)}</select></label>
   <label>Class<select value={classId} onChange={e=>{setClassId(e.target.value);setStudentId('');}}>
    <option value="">Select class</option>{db.classes.map(c=><option key={c.id} value={c.id}>{className(db,c.id)}</option>)}</select></label>
   <StudentPicker students={students} value={studentId} disabled={!classId} onChange={setStudentId}/>
   <label>Month<select value={month} onChange={e=>setMonth(e.target.value)}>
    {[...months].reverse().map(m=><option key={m} value={m}>{new Date(m+'-01T12:00:00').toLocaleDateString('en-US',{month:'long',year:'numeric'})}</option>)}
   </select></label>
  </div>
  {!selected?<div className="empty">Select a year, class and student to view monthly attendance.</div>:<>
   <div className="attendance-toolbar"><div><b>{selected.name}</b><small>{className(db,selected.classId)} · {year} · Year attendance: {yearStats.percentage}%</small></div><CalendarDays size={20}/></div>
   <section className="attendance-month">
     <div className="attendance-toolbar"><div><b>{new Date(month+'-01T12:00:00').toLocaleDateString('en-US',{month:'long',year:'numeric'})}</b><small>{monthlyRecords.length} recorded days</small></div></div>
     <div className="attendance-summary">
      <div><small>Present</small><b>{monthStats.present}</b></div>
      <div><small>Absent</small><b>{monthStats.absent}</b></div>
      <div><small>Late</small><b>{monthStats.late}</b></div>
      <div><small>Half Day</small><b>{monthStats.halfDay}</b></div>
      <div className={monthStats.total>0&&monthStats.percentage<75?'low-pct':''}><small>Attendance %</small><b>{monthStats.total?monthStats.percentage+'%':'—'}</b></div>
     </div>
     <div className="table-scroll"><table><thead><tr><th>Date</th><th>Day</th><th>Status</th>{canMark&&<th>Actions</th>}</tr></thead><tbody>
      {monthlyRecords.map(r=><tr key={r.id}><td>{displayDate(r.date)}</td><td>{new Date(r.date+'T12:00:00').toLocaleDateString('en-US',{weekday:'long'})}</td><td><span className={'badge '+r.status.toLowerCase().replace(/\s+/g,'-')}>{r.status}</span></td>
       {canMark&&<td><div className="actions"><button className="icon-button" aria-label={'Edit attendance for '+r.date} onClick={()=>edit(r)}><Pencil size={16}/></button>
        <button className="icon-button danger" aria-label={'Delete attendance for '+r.date} onClick={()=>remove(r)}><Trash2 size={16}/></button></div></td>}</tr>)}
     </tbody></table>{!monthlyRecords.length&&<div className="empty">No attendance records for this month.</div>}</div>
    </section>
  </>}
 </section>;
}
