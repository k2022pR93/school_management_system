import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, Clock, Pencil, Plus, School, Settings2, Trash2, UserRound, X } from 'lucide-react';
import { academicYear, academicYearOptions, dateKey, type Database, type Row, type User } from '../shared/model';
import { lessonDate, lessonsForDay, monday, shiftDate, weekdays, yearEnd, yearStart } from '../shared/timetable';
import { className } from './Dashboard';
import { ClassSubjectMaster } from './ClassSubjectMaster';
import './timetable.css';

function validYear(s:string|null):s is string {
 return !!s && /^\d{4}-\d{4}$/.test(s) && Number(s.slice(5))===Number(s.slice(0,4))+1;
}
function validDate(s:string|null):s is string {
 return !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(new Date(s+'T12:00:00').getTime());
}
function weekForYear(year:string) {
 return monday(academicYear()===year?dateKey():yearStart(year));
}
function weekInYear(value:string,year:string) {
 const week=monday(value);
 return week<=yearEnd(year)&&shiftDate(week,6)>=yearStart(year)?week:weekForYear(year);
}
function shortDate(date:string) {
 return new Date(date+'T12:00:00').toLocaleDateString('en-US',{month:'short',day:'numeric'});
}
function timeLabel(time:string) {
 const [h,m]=time.split(':').map(Number);
 return Number.isFinite(h)?(h%12||12)+':'+String(m||0).padStart(2,'0')+(h<12?' AM':' PM'):time;
}
type Props={db:Database;user:User;save:(v:Record<string,string>,id?:string)=>Promise<void>;remove:(r:Row)=>void;
 saveSubject:(classId:string,name:string,id?:string)=>Promise<void>;removeSubject:(id:string)=>Promise<void>};
export function Timetable({db,user,save,remove,saveSubject,removeSubject}:Props) {
 const [params]=useState(()=>new URLSearchParams(window.location.search));
 const [year,setYear]=useState(()=>validYear(params.get('year'))?params.get('year')!:academicYear());
 const [classId,setClassId]=useState(params.get('class')||'');
 const [week,setWeek]=useState(()=>validDate(params.get('week'))?weekInYear(params.get('week')!,year):weekForYear(year));
 const [day,setDay]=useState(()=>{const d=Number(params.get('day')||0);return d>=0&&d<=6&&Number.isInteger(d)?d:0;});
 const [managing,setManaging]=useState(false);
 const [subjectMaster,setSubjectMaster]=useState(false);
 const [editing,setEditing]=useState<{day:number;row?:Row}|null>(null);
 const admin=user.role==='admin';
 const years=useMemo(()=>academicYearOptions(db.lessons.map(l=>academicYear(l.date))),[db.lessons]);
 const selectedYear=years.includes(year)?year:academicYear();
 const selectedClass=db.classes.find(c=>c.id===classId)?.id ||
  db.classes.find(c=>db.lessons.some(l=>l.classId===c.id&&academicYear(l.date)===selectedYear))?.id || db.classes[0]?.id || '';
 const shownWeek=shiftDate(week,0);
 const start=yearStart(selectedYear), end=yearEnd(selectedYear);
 const inYear=(i:number)=>{const date=shiftDate(shownWeek,i);return date>=start&&date<=end;};
 const weekRows=weekdays.map((_,i)=>inYear(i)?lessonsForDay(db.lessons,selectedYear,selectedClass,i+1):[]);
 const canPrev=shiftDate(shownWeek,-1)>=start, canNext=shiftDate(shownWeek,7)<=end;
 useEffect(()=>{
  const p=new URLSearchParams();
  p.set('year',selectedYear);
  if(selectedClass) p.set('class',selectedClass);
  p.set('week',shownWeek);
  if(day) p.set('day',String(day));
  window.history.replaceState(null,'',window.location.pathname+'?'+p.toString());
 },[selectedYear,selectedClass,shownWeek,day]);
 useEffect(()=>{
  const onPop=()=>{
   if(window.location.pathname.replace(/\/+$/,'')!=='/timetable') return;
   const p=new URLSearchParams(window.location.search), y=validYear(p.get('year'))?p.get('year')!:academicYear();
   setYear(y);setClassId(p.get('class')||'');setWeek(validDate(p.get('week'))?weekInYear(p.get('week')!,y):weekForYear(y));
   const d=Number(p.get('day')||0);setDay(d>=0&&d<=6&&Number.isInteger(d)?d:0);setEditing(null);
  };
  window.addEventListener('popstate',onPop);return()=>window.removeEventListener('popstate',onPop);
 },[]);
 function changeYear(y:string) {setYear(y);setWeek(weekForYear(y));setDay(0);}
 function moveWeek(n:number) {setWeek(w=>shiftDate(w,n*7));}
 function teacherName(id:string) {return db.teachers.find(t=>t.id===id)?.name||'Teacher';}
 function period(row:Row,d:number) {
  return <div className="period-card" key={row.id}>
   <div className="period-time"><Clock size={14}/>{timeLabel(row.time)}</div>
   <strong>{row.subject}</strong><span className="period-teacher"><UserRound size={14}/>{teacherName(row.teacherId)}</span>
   {admin&&managing&&<div className="period-actions"><button className="icon-button" aria-label={'Edit '+row.subject} onClick={()=>setEditing({day:d,row})}><Pencil size={15}/></button>
    <button className="icon-button danger" aria-label={'Delete '+row.subject} onClick={()=>remove(row)}><Trash2 size={15}/></button></div>}
  </div>;
 }
 return <>
  <div className="page-heading"><div><div className="eyebrow"><span/> SCHOOL WORKSPACE</div><h1>Timetable</h1><p>Weekly subject schedules by class and academic year.</p></div>
   {admin&&<div className="heading-actions"><button className="secondary" onClick={()=>setSubjectMaster(true)}>Subject Master</button>
    <button className={managing?'primary':'secondary'} onClick={()=>setManaging(!managing)}><Settings2 size={17}/>{managing?'Done managing':'Manage timetable'}</button></div>}</div>
  <section className="panel timetable-filters"><div className="report-filter-grid">
   <label>Academic year<div className="filter-input"><CalendarDays size={16}/><select value={selectedYear} onChange={e=>changeYear(e.target.value)}>{years.map(y=><option key={y}>{y}</option>)}</select></div></label>
   <label>Class<div className="filter-input"><School size={16}/><select value={selectedClass} onChange={e=>setClassId(e.target.value)}><option value="" disabled>Select class</option>{db.classes.map(c=><option key={c.id} value={c.id}>{className(db,c.id)}</option>)}</select></div></label>
  </div></section>
  <section className="panel timetable-panel">
   <div className="week-heading"><div><h2>Weekly schedule</h2><p>{shortDate(shownWeek)} – {shortDate(shiftDate(shownWeek,5))}, {shiftDate(shownWeek,5).slice(0,4)}</p></div>
    <div className="week-controls"><button className="page-button" aria-label="Previous week" disabled={!canPrev} onClick={()=>moveWeek(-1)}><ChevronLeft size={17}/></button>
     <button className="page-button" aria-label="Next week" disabled={!canNext} onClick={()=>moveWeek(1)}><ChevronRight size={17}/></button></div></div>
   <div className="day-tabs" aria-label="Timetable day">
    <button className={day===0?'selected':''} aria-pressed={day===0} onClick={()=>setDay(0)}>Week</button>
    {weekdays.map((name,i)=><button key={name} className={day===i+1?'selected':''} aria-pressed={day===i+1} onClick={()=>setDay(i+1)}><b>{name.slice(0,3)}</b><small>{shortDate(shiftDate(shownWeek,i))}</small></button>)}
   </div>
   {!selectedClass?<div className="empty">Select a class to view its timetable.</div>:day===0?
    <div className="week-grid">{weekdays.map((name,i)=><div className="week-day" key={name}>
     <button className="week-day-title" onClick={()=>setDay(i+1)}><b>{name}</b><small>{shortDate(shiftDate(shownWeek,i))}</small></button>
     {weekRows[i].map(r=>period(r,i+1))}
     {!weekRows[i].length&&<div className="day-empty">No periods</div>}
     {admin&&managing&&inYear(i)&&<button className="add-period" onClick={()=>setEditing({day:i+1})}><Plus size={15}/> Add period</button>}
    </div>)}</div>:
    <div className="day-schedule"><div className="day-schedule-heading"><h3>{weekdays[day-1]} · {shortDate(shiftDate(shownWeek,day-1))}</h3>
     {admin&&managing&&inYear(day-1)&&<button className="secondary" onClick={()=>setEditing({day})}><Plus size={16}/> Add period</button>}</div>
     {weekRows[day-1].map(r=>period(r,day))}
     {!weekRows[day-1].length&&<div className="empty">No periods scheduled for this day.</div>}</div>}
  </section>
  <p className="report-note">Periods repeat weekly within the selected academic year. Sunday is excluded.</p>
  {subjectMaster&&<ClassSubjectMaster db={db} initialClass={selectedClass} close={()=>setSubjectMaster(false)} save={saveSubject} remove={removeSubject}/>}
  {editing&&<PeriodEditor db={db} year={selectedYear} classId={selectedClass} day={editing.day} week={shownWeek} row={editing.row}
   close={()=>setEditing(null)} save={async(v,id)=>{
    await save(v,id);
    const savedYear=academicYear(v.date);
    if(savedYear!==selectedYear) changeYear(savedYear);
    setClassId(v.classId);setEditing(null);
   }}/>}
 </>;
}
function PeriodEditor({db,year,classId,day,week,row,close,save}:{db:Database;year:string;classId:string;day:number;week:string;row?:Row;close:()=>void;save:(v:Record<string,string>,id?:string)=>Promise<void>}) {
 const [selectedYear,setSelectedYear]=useState(year);
 const years=academicYearOptions([year,selectedYear,...db.lessons.map(l=>academicYear(l.date))]);
 const [v,setV]=useState({classId:row?.classId||classId,
  subject:db.classSubjects.find(s=>s.classId===row?.classId&&s.name.toLowerCase()===row?.subject?.trim().toLowerCase())?.name||'',
  teacherId:row?.teacherId||'',day:String(day),time:row?.time||'09:00'});
 const subjects=db.classSubjects.filter(s=>s.classId===v.classId).sort((a,b)=>a.name.localeCompare(b.name));
 const [error,setError]=useState(''),[busy,setBusy]=useState(false);
 async function submit(e:FormEvent) {
  e.preventDefault();setBusy(true);setError('');
  try {
   const date=lessonDate(selectedYear,Number(v.day),week);
   const conflict=lessonsForDay(db.lessons,selectedYear,v.classId,Number(v.day)).some(l=>l.id!==row?.id&&l.time===v.time);
   if(conflict) throw new Error('This class already has a period starting at that time.');
   await save({classId:v.classId,subject:v.subject.trim(),teacherId:v.teacherId,date,time:v.time},row?.id);
  } catch(e) {setError((e as Error).message);} finally {setBusy(false);}
 }
 return <div className="modal-overlay" onMouseDown={close}><section className="modal" role="dialog" aria-modal="true" aria-label="Timetable period" onMouseDown={e=>e.stopPropagation()}>
  <div className="modal-heading"><h2>{row?'Edit period':'Add period'}</h2><button className="icon-button" aria-label="Close" onClick={close}><X size={20}/></button></div>
  <form className="record-form" onSubmit={submit}>
   <label>Academic year<select required value={selectedYear} onChange={e=>setSelectedYear(e.target.value)}>{years.map(y=><option key={y} value={y}>{y}</option>)}</select></label>
   <label>Class<select required value={v.classId} onChange={e=>setV({...v,classId:e.target.value,subject:''})}>{db.classes.map(c=><option key={c.id} value={c.id}>{className(db,c.id)}</option>)}</select></label>
   <label>Weekday<select value={v.day} onChange={e=>setV({...v,day:e.target.value})}>{weekdays.map((d,i)=><option key={d} value={i+1}>{d}</option>)}</select></label>
   <label>Subject<select required value={v.subject} onChange={e=>setV({...v,subject:e.target.value})}>
    <option value="">{subjects.length?'Select subject':'Add subjects in Subject Master first'}</option>{subjects.map(s=><option key={s.id} value={s.name}>{s.name}</option>)}
   </select></label>
   <label>Teacher<select required value={v.teacherId} onChange={e=>setV({...v,teacherId:e.target.value})}><option value="">Select teacher</option>{db.teachers.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
   <label>Start time<input type="time" required value={v.time} onChange={e=>setV({...v,time:e.target.value})}/></label>
   {error&&<div className="error">{error}</div>}<div className="modal-actions"><button type="button" className="secondary" onClick={close}>Cancel</button><button className="primary" disabled={busy}>Save period</button></div>
  </form>
 </section></div>;
}
