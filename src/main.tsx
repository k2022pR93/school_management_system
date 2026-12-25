import React, { useEffect, useState, type FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { LayoutDashboard, UsersRound, UserCheck, School, CalendarCheck, GraduationCap, Wallet, CalendarDays, Megaphone, KeyRound, LogOut, Menu, X, Search, Plus, Pencil, Trash2, ChevronRight, ChevronDown, CircleHelp, Check, ShieldCheck } from 'lucide-react';
import { type Database, type Entity, type Row, type User, type Role, entities, fields, labels, dateKey, academicYear, academicYearOptions, defaultFeeCategories, feeCategoryFor } from '../shared/model';
import { seedData, demoUsers } from '../shared/seed';
import { Login } from './Login';
import { Dashboard, initials, displayDate, className } from './Dashboard';
import { BrandMark } from './SchoolArt';
import { api } from './api';
import { StudentList } from './StudentList';
import { TeacherList } from './TeacherList';
import { ClassList } from './ClassList';
import { AttendanceList } from './AttendanceList';
import { GradeReport } from './GradeReport';
import { Timetable } from './Timetable';
import { FeeReport } from './FeeReport';
import './style.css';
const icons = {dashboard:LayoutDashboard,students:UsersRound,teachers:UserCheck,classes:School,attendance:CalendarCheck,grades:GraduationCap,fees:Wallet,lessons:CalendarDays,announcements:Megaphone,accounts:KeyRound};
type Page = 'dashboard'|'accounts'|Entity;
type Account = User & {studentIds:string[]};
const adminPages:Page[]=['dashboard','students','teachers','classes','attendance','grades','lessons','fees','announcements','accounts'];
const portalPages:Page[]=['dashboard','attendance','grades','lessons','fees','announcements'];
const teacherPages:Page[]=['dashboard','classes','attendance','grades','lessons','announcements'];
const pagePaths:Record<Page,string> = {
 dashboard:'/dashboard',students:'/students',teachers:'/teachers',classes:'/classes',
 attendance:'/attendance',grades:'/grades',lessons:'/timetable',fees:'/fees',
 announcements:'/announcements',accounts:'/accounts'
};
function pageFromPath():Page {
 const path=window.location.pathname.replace(/\/+$/,'') || '/';
 return (Object.keys(pagePaths) as Page[]).find(p=>pagePaths[p]===path) || 'dashboard';
}
function allowedPage(page:Page, user:User):Page {
 if(user.role==='teacher') return teacherPages.includes(page)?page:'dashboard';
 return (user.role==='admin'?adminPages:portalPages).includes(page)?page:'dashboard';
}
function pageLabel(page:Page) { return page==='dashboard'?'Dashboard':page==='accounts'?'Portal accounts':labels[page]; }
function readDemo(): Database {
 try {
  const saved=localStorage.getItem('campusly-data-v1');
  if(saved) {
   const db=JSON.parse(saved) as Database;
   db.grades=db.grades.map(g=>({...g,classId:g.classId||db.students.find(s=>s.id===g.studentId)?.classId||'',
    academicYear:g.academicYear||academicYear(g.date),assessmentType:g.assessmentType||'Unspecified',assessmentName:g.assessmentName||'Unspecified'}));
   if(!db.feeStructures) {
    db.feeStructures=[];
    db.fees=db.fees.map(f=>{
     const classId=f.classId||db.students.find(s=>s.id===f.studentId)?.classId||'', year=f.academicYear||academicYear(f.date);
     let item=db.feeStructures.find(s=>s.classId===classId&&s.academicYear===year&&s.description===f.description&&s.amount===f.amount&&s.date===f.date);
     if(!item) {item={id:'demo-fee-'+f.id,classId,academicYear:year,description:f.description,amount:f.amount,date:f.date};db.feeStructures.push(item);}
     return {...f,classId,academicYear:year,structureId:item.id};
    });
   }
   if(!db.feeCategories) db.feeCategories=defaultFeeCategories.map(c=>({...c}));
   db.feeStructures=db.feeStructures.map(f=>({...f,categoryId:f.categoryId||feeCategoryFor(f.description)}));
   return db;
  }
 } catch { /* use fresh sample data */ }
 return seedData();
}
function scopedDemo(db:Database,u:User):Database {
 if(u.role==='admin') return db;
 if(u.role==='teacher') {
  const ids=db.lessons.filter(l=>l.teacherId===u.teacherId).map(l=>l.classId);
  const lessons=db.lessons.filter(l=>ids.includes(l.classId));
  const grades=db.grades.filter(g=>ids.includes(g.classId));
  return {...db,lessons,grades,classes:db.classes.filter(c=>ids.includes(c.id)),
   students:db.students.filter(s=>ids.includes(s.classId)||grades.some(g=>g.studentId===s.id)),
   teachers:db.teachers.filter(t=>lessons.some(l=>l.teacherId===t.id)),
   attendance:db.attendance.filter(a=>db.students.some(s=>s.id===a.studentId&&ids.includes(s.classId))),
   fees:[],feeStructures:[],feeCategories:[],announcements:db.announcements.filter(a=>a.audience==='Everyone'||a.audience==='Teachers')};
 }
 const students=db.students.filter(s=>s.id===u.studentId), classIds=students.map(s=>s.classId);
 const lessons=db.lessons.filter(l=>classIds.includes(l.classId));
 return {...db,students,classes:db.classes.filter(c=>classIds.includes(c.id)),lessons,
  feeStructures:db.feeStructures.filter(f=>classIds.includes(f.classId)||db.fees.some(r=>r.studentId===u.studentId&&r.structureId===f.id)),
  teachers:db.teachers.filter(t=>lessons.some(l=>l.teacherId===t.id)),
  attendance:db.attendance.filter(r=>r.studentId===u.studentId),grades:db.grades.filter(r=>r.studentId===u.studentId),
  fees:db.fees.filter(r=>r.studentId===u.studentId),
  announcements:db.announcements.filter(r=>r.audience==='Everyone'||r.audience===(u.role==='student'?'Students':'Parents'))};
}
function App() {
 const [user,setUser]=useState<User|null>(null), [demo,setDemo]=useState(false), [ready,setReady]=useState(false), [dataReady,setDataReady]=useState(false);
 const [db,setDb]=useState<Database>(()=>({students:[],teachers:[],classes:[],attendance:[],grades:[],fees:[],feeStructures:[],feeCategories:[],lessons:[],announcements:[]})), [page,setPage]=useState<Page>(pageFromPath);
 const [menu,setMenu]=useState(false), [search,setSearch]=useState(''), [error,setError]=useState('');
 const [editing,setEditing]=useState<{entity:Entity;row?:Row;defaults?:Record<string,string>}|null>(null), [deleting,setDeleting]=useState<{entity:Entity;row:Row}|null>(null);
 const [accounts,setAccounts]=useState<Account[]>([]), [accountOpen,setAccountOpen]=useState(false);
 const [registerOpen,setRegisterOpen]=useState(false);
 useEffect(()=>{
  const role=sessionStorage.getItem('campusly-demo-role');
  if(role && Object.prototype.hasOwnProperty.call(demoUsers,role)) {
   const restored=demoUsers[role];
   setDemo(true);setDb(scopedDemo(readDemo(),restored));setUser(restored);setDataReady(true);setReady(true);
   return;
  }
  api<User>('/me').then(setUser).catch(()=>{}).finally(()=>setReady(true));
 },[]);
 useEffect(()=>{
  const onPop=()=>{setPage(pageFromPath());setSearch('');setMenu(false);setError('');setEditing(null);setDeleting(null);setAccountOpen(false);setRegisterOpen(false);};
  window.addEventListener('popstate',onPop);
  return ()=>window.removeEventListener('popstate',onPop);
 },[]);
 useEffect(()=>{
  if(!ready || !user) return;
  const target=allowedPage(page,user);
  if(target!==page) setPage(target);
  if(window.location.pathname!==pagePaths[target]) window.history.replaceState(null,'',pagePaths[target]);
 },[ready,user,page]);
 useEffect(()=>{
  if(user&&!demo) {
   setDataReady(false);
   api<Database>('/data').then(setDb).catch(e=>setError(e.message)).finally(()=>setDataReady(true));
  }
 },[user,demo]);
 useEffect(()=>{
  if(page==='accounts'&&user?.role==='admin') {
   if(demo) { try {setAccounts(JSON.parse(localStorage.getItem('campusly-accounts-v1')||JSON.stringify(Object.values(demoUsers).map(u=>({...u,studentIds:u.studentId?[u.studentId]:[]})))));} catch {setAccounts([]);} }
   else api<Account[]>('/accounts').then(setAccounts).catch(e=>setError(e.message));
  }
 },[page,user,demo]);
 function enterDemo(u:User) {sessionStorage.setItem('campusly-demo-role',u.role);setDemo(true);setDb(scopedDemo(readDemo(),u));setDataReady(true);setUser(u);setError('');}
 async function logout() {
  if(!demo) { try {await api('/logout','POST');} catch(e) {setError((e as Error).message);return;} }
  sessionStorage.removeItem('campusly-demo-role');window.history.replaceState(null,'','/');
  setUser(null);setDemo(false);setDataReady(false);setPage('dashboard');setSearch('');setMenu(false);setError('');
 }
 function go(p:Page) {
  if(p!==page) window.history.pushState(null,'',pagePaths[p]);
  setPage(p);setSearch('');setMenu(false);setError('');window.scrollTo(0,0);
 }
 async function saveRecord(entity:Entity,values:Record<string,string>,id?:string) {
  if(demo) {
   const row={...values,id:id||crypto.randomUUID()};
   const full=readDemo();
   const next={...full,[entity]:id?full[entity].map(r=>r.id===id?row:r):[...full[entity],row]};
   setDb(scopedDemo(next,user!));localStorage.setItem('campusly-data-v1',JSON.stringify(next));
  } else {
   await api('/records/'+entity+(id?'/'+id:''),id?'PUT':'POST',values);
   setDb(await api<Database>('/data'));
  }
  setEditing(null);
 }
 async function deleteRecord() {
  if(!deleting) return;
  const {entity,row}=deleting;
  try {
   if(demo) {
    const full=readDemo();
    const next={...full,[entity]:full[entity].filter(r=>r.id!==row.id)};
    if(entity==='classes'&&db.students.some(s=>s.classId===row.id) || entity==='teachers'&&db.lessons.some(l=>l.teacherId===row.id)) throw new Error('This record is still linked to another record.');
    if(entity==='students') for(const e of ['attendance','grades','fees'] as Entity[]) next[e]=next[e].filter(r=>r.studentId!==row.id);
    if(entity==='classes') next.lessons=next.lessons.filter(r=>r.classId!==row.id);
    setDb(scopedDemo(next,user!));localStorage.setItem('campusly-data-v1',JSON.stringify(next));
   } else {await api('/records/'+entity+'/'+row.id,'DELETE');setDb(await api<Database>('/data'));}
   setDeleting(null);
  } catch(e) {setError((e as Error).message);setDeleting(null);}
 }
 async function saveAccount(values:Record<string,string>,studentIds:string[]) {
  const body={...values,studentIds};
  if(demo) {
   if(accounts.some(a=>a.email.toLowerCase()===values.email.toLowerCase())) throw new Error('Email already exists.');
   const next=[...accounts,{id:crypto.randomUUID(),name:values.name,email:values.email,role:values.role as Role,studentIds,teacherId:values.teacherId}];
   setAccounts(next);localStorage.setItem('campusly-accounts-v1',JSON.stringify(next));
  } else {await api('/accounts','POST',body);setAccounts(await api<Account[]>('/accounts'));}
  setAccountOpen(false);
 }
 async function saveRegister(date:string,marks:{studentId:string;status:string}[]) {
  if(demo) {
   const full=readDemo();
   const next={...full,attendance:[...full.attendance.filter(a=>a.date!==date||!marks.some(m=>m.studentId===a.studentId)),
    ...marks.map(m=>({id:crypto.randomUUID(),date,...m}))]};
   setDb(scopedDemo(next,user!));localStorage.setItem('campusly-data-v1',JSON.stringify(next));
  } else {await api('/attendance/batch','POST',{date,marks});setDb(await api<Database>('/data'));}
  setRegisterOpen(false);
 }
 async function saveFeeStructure(values:Record<string,string>,id?:string) {
  if(demo) {
   const full=readDemo();
   if(id&&full.fees.some(f=>f.structureId===id)) {
    const current=full.feeStructures.find(f=>f.id===id);
    if(!current||['classId','academicYear','description','amount','date'].some(k=>current[k]!==values[k])) throw new Error('Only the category can be changed for an item with student records.');
   }
   const row={...values,id:id||crypto.randomUUID()};
   const next={...full,feeStructures:id?full.feeStructures.map(f=>f.id===id?row:f):[...full.feeStructures,row]};
   setDb(scopedDemo(next,user!));localStorage.setItem('campusly-data-v1',JSON.stringify(next));
  } else {
   await api('/fee-structures'+(id?'/'+id:''),id?'PUT':'POST',values);
   setDb(await api<Database>('/data'));
  }
 }
 async function removeFeeStructure(id:string) {
  if(demo) {
   const full=readDemo();
   if(full.fees.some(f=>f.structureId===id)) throw new Error('This fee item has student records and cannot be deleted.');
   const next={...full,feeStructures:full.feeStructures.filter(f=>f.id!==id)};
   setDb(scopedDemo(next,user!));localStorage.setItem('campusly-data-v1',JSON.stringify(next));
  } else {await api('/fee-structures/'+id,'DELETE');setDb(await api<Database>('/data'));}
 }
 async function saveFeeCategory(name:string,id?:string) {
  if(demo) {
   const full=readDemo();
   if(full.feeCategories.some(c=>c.id!==id&&c.name.toLowerCase()===name.toLowerCase())) throw new Error('This category already exists.');
   const row={id:id||crypto.randomUUID(),name};
   const next={...full,feeCategories:id?full.feeCategories.map(c=>c.id===id?row:c):[...full.feeCategories,row]};
   setDb(scopedDemo(next,user!));localStorage.setItem('campusly-data-v1',JSON.stringify(next));
  } else {
   await api('/fee-categories'+(id?'/'+id:''),id?'PUT':'POST',{name});setDb(await api<Database>('/data'));
  }
 }
 async function removeFeeCategory(id:string) {
  if(demo) {
   const full=readDemo();
   if(defaultFeeCategories.some(c=>c.id===id)||full.feeStructures.some(f=>f.categoryId===id)) throw new Error('This category cannot be deleted.');
   const next={...full,feeCategories:full.feeCategories.filter(c=>c.id!==id)};
   setDb(scopedDemo(next,user!));localStorage.setItem('campusly-data-v1',JSON.stringify(next));
  } else {await api('/fee-categories/'+id,'DELETE');setDb(await api<Database>('/data'));}
 }
 if(!ready) return <div className="loading"><BrandMark/> Loading Campusly…</div>;
 if(!user) return <Login onLogin={u=>{sessionStorage.removeItem('campusly-demo-role');setUser(u);setDemo(false);}} onDemo={enterDemo}/>;
 const pages=user.role==='admin'?adminPages:user.role==='teacher'?teacherPages:portalPages;
 const rows=page!=='dashboard'&&page!=='accounts'?db[page].filter(r=>Object.values(r).some(v=>v.toLowerCase().includes(search.toLowerCase()))):[];
 return <div className="app-shell">
  {menu&&<div className="scrim" onClick={()=>setMenu(false)}/>}
  <aside className={'sidebar '+(menu?'open':'')}>
   <div className="brand side-brand"><BrandMark/><span>Campusly</span><button className="mobile-close icon-button" onClick={()=>setMenu(false)}><X size={20}/></button></div>
   <div className="school-switch"><span className="school-icon"><School size={20}/></span><div><b>Oakridge Academy</b><small>School workspace</small></div></div>
   <div className="nav-caption">WORKSPACE</div>
   <nav>{pages.map(p=>{const Icon=icons[p];return <button key={p} className={'nav-item '+(page===p?'active':'')} onClick={()=>go(p)}><Icon size={19}/><span>{pageLabel(p)}</span>{page===p&&<ChevronRight size={15} className="nav-arrow"/>}</button>;})}</nav>
   <div className="sidebar-bottom"><div className="profile"><span className="avatar a0">{initials(user.name)}</span><div><b>{user.name}</b><small>{user.role==='admin'?'School Admin':user.role==='teacher'?'Teacher':user.role==='student'?'Student':'Parent'}</small></div></div>
    <button className="logout" onClick={logout}><LogOut size={17}/> {demo?'Exit demo':'Sign out'}</button></div>
  </aside>
  <div className="workspace">
   <header className="topbar"><div className="crumb"><button className="icon-button menu-button" onClick={()=>setMenu(true)} aria-label="Open navigation"><Menu size={21}/></button><span>Workspace</span><ChevronRight size={15}/><b>{pageLabel(page)}</b></div>
    <div className="top-meta">{demo&&<span className="demo-pill"><i/> Demo mode</span>}<span className="today"><CalendarDays size={16}/>{new Date().toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric'})}</span><span className="avatar a0">{initials(user.name)}</span></div>
   </header>
   <main className="content">
    {error&&<div className="error dismiss">{error}<button className="icon-button" onClick={()=>setError('')}><X size={16}/></button></div>}
    {page==='dashboard'?<Dashboard db={db} user={user} go={go}/>:page==='accounts'?<>
     <div className="page-heading"><div><div className="eyebrow"><span/> SCHOOL WORKSPACE</div><h1>Portal accounts</h1><p>Manage access for school administrators, students and parents.</p></div><button className="primary" onClick={()=>setAccountOpen(true)}><Plus size={18}/> Add account</button></div>
     <section className="panel table-panel"><div className="table-scroll"><table><thead><tr><th>Name</th><th>Email</th><th>Portal</th><th>Linked students</th></tr></thead><tbody>{accounts.map(a=><tr key={a.id}><td>{a.name}</td><td>{a.email}</td><td><span className="badge active">{a.role}</span></td><td>{a.studentIds.map(id=>db.students.find(s=>s.id===id)?.name||'—').join(', ')||'—'}</td></tr>)}</tbody></table>{!accounts.length&&<div className="empty">No accounts to display.</div>}</div></section>
    </>:page==='students'?<>
     <div className="page-heading"><div><div className="eyebrow"><span/> SCHOOL WORKSPACE</div><h1>Students</h1><p>Manage school student records.</p></div>
      {user.role==='admin'&&<button className="primary" onClick={()=>setEditing({entity:'students'})}><Plus size={18}/> Add student</button>}</div>
     {dataReady?<StudentList db={db} admin={user.role==='admin'} edit={row=>setEditing({entity:'students',row})} remove={row=>setDeleting({entity:'students',row})}/>:<div className="panel muted">Loading students…</div>}
    </>:page==='teachers'?<>
     <div className="page-heading"><div><div className="eyebrow"><span/> SCHOOL WORKSPACE</div><h1>Teachers</h1><p>Manage school teacher records.</p></div>
      {user.role==='admin'&&<button className="primary" onClick={()=>setEditing({entity:'teachers'})}><Plus size={18}/> Add teacher</button>}</div>
     {dataReady?<TeacherList db={db} admin={user.role==='admin'} edit={row=>setEditing({entity:'teachers',row})} remove={row=>setDeleting({entity:'teachers',row})}/>:<div className="panel muted">Loading teachers…</div>}
    </>:page==='classes'?<>
     <div className="page-heading"><div><div className="eyebrow"><span/> SCHOOL WORKSPACE</div><h1>Classes</h1><p>Manage school class records.</p></div>
      {user.role==='admin'&&<button className="primary" onClick={()=>setEditing({entity:'classes'})}><Plus size={18}/> Add class</button>}</div>
     {dataReady?<ClassList rows={db.classes} admin={user.role==='admin'} edit={row=>setEditing({entity:'classes',row})} remove={row=>setDeleting({entity:'classes',row})}/>:<div className="panel muted">Loading classes…</div>}
    </>:page==='attendance'?<>
     <div className="page-heading"><div><div className="eyebrow"><span/> SCHOOL WORKSPACE</div><h1>Attendance</h1><p>{user.role==='admin'||user.role==='teacher'?'Manage class attendance records.':'View your attendance records.'}</p></div>
      {(user.role==='admin'||user.role==='teacher')&&<div className="heading-actions"><button className="secondary" onClick={()=>setRegisterOpen(true)}><CalendarCheck size={18}/> Class register</button><button className="primary" onClick={()=>setEditing({entity:'attendance'})}><Plus size={18}/> Add attendance record</button></div>}</div>
     {dataReady?<AttendanceList db={db} admin={user.role==='admin'||user.role==='teacher'} edit={row=>setEditing({entity:'attendance',row})} remove={row=>setDeleting({entity:'attendance',row})}/>:<div className="panel muted">Loading attendance…</div>}
    </>:page==='fees'?<>
     {dataReady?<FeeReport db={db} user={user} saveStructure={saveFeeStructure} removeStructure={removeFeeStructure}
      saveFee={(v,id)=>saveRecord('fees',v,id)} saveCategory={saveFeeCategory} removeCategory={removeFeeCategory}/>:<div className="panel muted">Loading fees…</div>}
    </>:page==='lessons'?<>
     {dataReady?<Timetable db={db} user={user} save={(v,id)=>saveRecord('lessons',v,id)} remove={row=>setDeleting({entity:'lessons',row})}/>:<div className="panel muted">Loading timetable…</div>}
    </>:page==='grades'?<>
     {dataReady?<GradeReport db={db} user={user} add={defaults=>setEditing({entity:'grades',defaults})}
      edit={row=>setEditing({entity:'grades',row})} remove={row=>setDeleting({entity:'grades',row})}/>:<div className="panel muted">Loading grades…</div>}
    </>:<>
     <div className="page-heading"><div><div className="eyebrow"><span/> SCHOOL WORKSPACE</div><h1>{labels[page]}</h1><p>{user.role==='admin'?'Manage school '+labels[page].toLowerCase()+' records.':'View your '+labels[page].toLowerCase()+' records.'}</p></div>
      {user.role==='admin'&&<div className="heading-actions"><button className="primary" onClick={()=>setEditing({entity:page})}><Plus size={18}/> Add {singular(page)}</button></div>}</div>
     <section className="panel table-panel"><div className="list-toolbar"><div className="search-box"><Search size={18}/><input placeholder={'Search '+labels[page].toLowerCase()+'…'} value={search} onChange={e=>setSearch(e.target.value)}/></div><span className="muted">{rows.length} records</span></div>
      <div className="table-scroll"><table><thead><tr>{fields[page].map(f=><th key={f.key}>{f.label}</th>)}{user.role==='admin'&&<th>Actions</th>}</tr></thead><tbody>{rows.map(r=><tr key={r.id}>{fields[page].map(f=><td key={f.key}>
       {f.ref?(f.ref==='classes'?className(db,r[f.key]):db[f.ref].find(x=>x.id===r[f.key])?.name||'—'):
       f.key==='status'?<span className={'badge '+r[f.key].toLowerCase()}>{r[f.key]}</span>:
       f.type==='date'?displayDate(r[f.key]):
       r[f.key]}
      </td>)}{user.role==='admin'&&<td><div className="actions"><button className="icon-button" aria-label="Edit record" onClick={()=>setEditing({entity:page,row:r})}><Pencil size={16}/></button><button className="icon-button danger" aria-label="Delete record" onClick={()=>setDeleting({entity:page,row:r})}><Trash2 size={16}/></button></div></td>}</tr>)}</tbody></table>
       {!rows.length&&<div className="empty">No records found.</div>}</div>
     </section>
    </>}
   </main>
  </div>
  {editing&&<RecordModal entity={editing.entity} row={editing.row} defaults={editing.defaults} db={db} close={()=>setEditing(null)} save={saveRecord}/>}
  {deleting&&<Modal title="Delete record?" close={()=>setDeleting(null)}><p className="muted">This will permanently delete the record and any dependent records.</p><div className="modal-actions"><button className="secondary" onClick={()=>setDeleting(null)}>Cancel</button><button className="delete-button" onClick={deleteRecord}>Delete record</button></div></Modal>}
  {accountOpen&&<AccountModal db={db} close={()=>setAccountOpen(false)} save={saveAccount} demo={demo}/>}
  {registerOpen&&<RegisterModal db={db} close={()=>setRegisterOpen(false)} save={saveRegister}/>}
 </div>;
}
function RegisterModal({db,close,save}:{db:Database;close:()=>void;save:(date:string,marks:{studentId:string;status:string}[])=>Promise<void>}) {
 const [classId,setClassId]=useState(''),[date,setDate]=useState(dateKey()),[marks,setMarks]=useState<Record<string,string>>({}),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const students=db.students.filter(s=>s.classId===classId&&s.status==='Active');
 function status(id:string) {return marks[id]||db.attendance.find(a=>a.studentId===id&&a.date===date)?.status||'Present';}
 async function submit(e:FormEvent) {e.preventDefault();setBusy(true);try {await save(date,students.map(s=>({studentId:s.id,status:status(s.id)})));}catch(e){setError((e as Error).message);}finally{setBusy(false);} }
 return <Modal title="Class attendance register" close={close}><form className="record-form" onSubmit={submit}>
  <label>Class<select required value={classId} onChange={e=>{setClassId(e.target.value);setMarks({});}}><option value="">Select class</option>{db.classes.map(c=><option key={c.id} value={c.id}>{className(db,c.id)}</option>)}</select></label>
  <label>Date<input required type="date" value={date} onChange={e=>{setDate(e.target.value);setMarks({});}}/></label>
  {students.map(s=><div className="register-row" key={s.id}><b>{s.name}</b><select value={status(s.id)} onChange={e=>setMarks({...marks,[s.id]:e.target.value})}>{['Present','Absent','Late'].map(v=><option key={v}>{v}</option>)}</select></div>)}
  {classId&&!students.length&&<div className="empty">No active students in this class.</div>}
  {error&&<div className="error">{error}</div>}<div className="modal-actions"><button type="button" className="secondary" onClick={close}>Cancel</button><button className="primary" disabled={busy||!students.length}>Save register</button></div>
 </form></Modal>;
}
function singular(e:Entity) { return ({students:'student',teachers:'teacher',classes:'class',attendance:'attendance record',grades:'grade',fees:'fee',lessons:'lesson',announcements:'announcement'})[e]; }
function Modal({title,close,children}:{title:string;close:()=>void;children:React.ReactNode}) {
 useEffect(()=>{const fn=(e:KeyboardEvent)=>{if(e.key==='Escape') close();};window.addEventListener('keydown',fn);return()=>window.removeEventListener('keydown',fn);},[close]);
 return <div className="modal-overlay" onMouseDown={close}><section className="modal" role="dialog" aria-modal="true" aria-label={title} onMouseDown={e=>e.stopPropagation()}><div className="modal-heading"><h2>{title}</h2><button className="icon-button" onClick={close} aria-label="Close"><X size={20}/></button></div>{children}</section></div>;
}
function RecordModal({entity,row,defaults,db,close,save}:{entity:Entity;row?:Row;defaults?:Record<string,string>;db:Database;close:()=>void;save:(e:Entity,v:Record<string,string>,id?:string)=>Promise<void>}) {
 const [values,setValues]=useState<Record<string,string>>(()=>Object.fromEntries(fields[entity].map(f=>[f.key,row?.[f.key]||defaults?.[f.key]|| (f.key==='academicYear'?academicYear():f.type==='date'?dateKey():f.type==='time'?'09:00':f.options?.[0]||'')])));
 function change(key:string,value:string) {
  setValues(v=>{
   const next={...v,[key]:value};
   if(entity==='grades'&&key==='studentId') next.classId=db.students.find(s=>s.id===value)?.classId||'';
   if(entity==='grades'&&key==='classId'&&db.students.find(s=>s.id===v.studentId)?.classId!==value) next.studentId='';
   return next;
  });
 }
 const [error,setError]=useState(''),[busy,setBusy]=useState(false);
 async function submit(e:FormEvent) {e.preventDefault();setBusy(true);try {await save(entity,values,row?.id);} catch(e) {setError((e as Error).message);} finally {setBusy(false);} }
 return <Modal title={(row?'Edit ':'Add ')+singular(entity)} close={close}><form className="record-form" onSubmit={submit}>
  {fields[entity].map(f=><label key={f.key}>{f.label}
   {f.key==='academicYear'?<select required value={values[f.key]} onChange={e=>change(f.key,e.target.value)}>
    {academicYearOptions([values[f.key],...db.grades.map(g=>g.academicYear)]).map(y=><option key={y} value={y}>{y}</option>)}</select>:
    f.ref||f.options?<select required value={values[f.key]} onChange={e=>change(f.key,e.target.value)}><option value="">Select {f.label.toLowerCase()}</option>
    {f.ref?(entity==='grades'&&f.key==='studentId'&&values.classId?db.students.filter(s=>s.classId===values.classId||s.id===values.studentId):db[f.ref]).map(r=><option key={r.id} value={r.id}>{f.ref==='classes'?className(db,r.id):r.name}</option>):f.options?.map(o=><option key={o}>{o}</option>)}</select>:
    f.type==='textarea'?<textarea required value={values[f.key]} onChange={e=>setValues({...values,[f.key]:e.target.value})}/>:
    <input required type={f.type||'text'} min={f.type==='number'?0:undefined} step={f.type==='number'?'any':undefined} value={values[f.key]} onChange={e=>change(f.key,e.target.value)}/>}
  </label>)}
  {error&&<div className="error">{error}</div>}<div className="modal-actions"><button type="button" className="secondary" onClick={close}>Cancel</button><button className="primary" disabled={busy}><Check size={17}/> Save record</button></div>
 </form></Modal>;
}
function AccountModal({db,close,save,demo}:{db:Database;close:()=>void;save:(v:Record<string,string>,ids:string[])=>Promise<void>;demo:boolean}) {
 const [v,setV]=useState({name:'',email:'',password:'',role:'student',teacherId:''}), [ids,setIds]=useState<string[]>([]),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 async function submit(e:FormEvent) {e.preventDefault();if((v.role==='student'||v.role==='parent')&&(!ids.length||v.role==='student'&&ids.length!==1)){setError('Select linked students.');return;}setBusy(true);try{await save(v,ids);}catch(e){setError((e as Error).message);}finally{setBusy(false);} }
 return <Modal title="Add portal account" close={close}><form className="record-form" onSubmit={submit}>
  {(['name','email','password'] as const).map(k=><label key={k}>{k[0].toUpperCase()+k.slice(1)}<input required type={k==='password'?'password':k==='email'?'email':'text'} minLength={k==='password'?8:undefined} value={v[k]} onChange={e=>setV({...v,[k]:e.target.value})}/></label>)}
  <label>Portal<select value={v.role} onChange={e=>{setV({...v,role:e.target.value,teacherId:''});setIds([]);}}>{['admin','teacher','student','parent'].map(r=><option key={r}>{r}</option>)}</select></label>
  {v.role==='teacher'&&<label>Linked teacher<select required value={v.teacherId} onChange={e=>setV({...v,teacherId:e.target.value})}><option value="">Select teacher</option>{db.teachers.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label>}
  {(v.role==='student'||v.role==='parent')&&<label>Linked student{v.role==='parent'?'s':''}<select required multiple={v.role==='parent'} value={v.role==='parent'?ids:ids[0]||''} onChange={e=>setIds(Array.from(e.target.selectedOptions).map(o=>o.value).filter(Boolean))}>
   {v.role==='student'&&<option value="">Select student</option>}{db.students.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>}
  {demo&&<small className="muted">Demo accounts are local examples and cannot sign in to the server.</small>}
  {error&&<div className="error">{error}</div>}<div className="modal-actions"><button type="button" className="secondary" onClick={close}>Cancel</button><button className="primary" disabled={busy}>Create account</button></div>
 </form></Modal>;
}
createRoot(document.getElementById('root')!).render(<App/>);
