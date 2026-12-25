import { useEffect, useState, type FormEvent } from 'react';
import { CalendarDays, School, Search, Plus, Pencil, Trash2, Check, ChevronDown, Tags } from 'lucide-react';
import { academicYear, academicYearOptions, dateKey, defaultFeeCategories, type Database, type Row, type User } from '../shared/model';
import { className, displayDate } from './Dashboard';
import './fees.css';

type Props={
 db:Database;user:User;
 saveStructure:(v:Record<string,string>,id?:string)=>Promise<void>;
 removeStructure:(id:string)=>Promise<void>;
 saveFee:(v:Record<string,string>,id?:string)=>Promise<void>;
 saveCategory:(name:string,id?:string)=>Promise<void>;
 removeCategory:(id:string)=>Promise<void>;
};
const amount=(n:number|string)=>Number(n).toLocaleString('en-US',{maximumFractionDigits:2});
export function FeeReport({db,user,saveStructure,removeStructure,saveFee,saveCategory,removeCategory}:Props) {
 const [params]=useState(()=>new URLSearchParams(window.location.search));
 const [year,setYear]=useState(params.get('year')||academicYear());
 const [classId,setClassId]=useState(params.get('class')||'');
 const [studentId,setStudentId]=useState(params.get('student')||'');
 const [query,setQuery]=useState(''),[open,setOpen]=useState(false);
 const [editing,setEditing]=useState<{row?:Row}|null>(null),[deleting,setDeleting]=useState<Row|null>(null);
 const [busy,setBusy]=useState(''),[error,setError]=useState('');
 const [category,setCategory]=useState(''),[manageCategories,setManageCategories]=useState(false);
 const years=academicYearOptions(db.feeStructures.map(f=>f.academicYear));
 const selectedYear=years.includes(year)?year:academicYear();
 const selectedClass=db.classes.find(c=>c.id===classId)?.id||
  db.classes.find(c=>db.feeStructures.some(f=>f.classId===c.id&&f.academicYear===selectedYear))?.id||db.classes[0]?.id||'';
 const structure=db.feeStructures.filter(f=>f.classId===selectedClass&&f.academicYear===selectedYear).sort((a,b)=>a.date.localeCompare(b.date)||a.description.localeCompare(b.description));
 const visibleStructure=structure.filter(f=>!category||f.categoryId===category);
 const categoryName=(id:string)=>db.feeCategories.find(c=>c.id===id)?.name||'Other';
 const students=db.students.filter(s=>s.classId===selectedClass||db.fees.some(f=>f.studentId===s.id&&f.classId===selectedClass&&f.academicYear===selectedYear)).sort((a,b)=>a.name.localeCompare(b.name));
 const student=students.find(s=>s.id===studentId);
 const matches=students.filter(s=>s.name.toLowerCase().includes(query.trim().toLowerCase()));
 const records=db.fees.filter(f=>f.studentId===student?.id&&f.classId===selectedClass&&f.academicYear===selectedYear);
 const total=structure.reduce((n,f)=>n+Number(f.amount),0);
 const paid=structure.reduce((n,f)=>n+(records.some(r=>r.structureId===f.id&&r.status==='Paid')?Number(f.amount):0),0);
 const admin=user.role==='admin';
 useEffect(()=>{
  const p=new URLSearchParams();p.set('year',selectedYear);
  if(selectedClass) p.set('class',selectedClass);
  if(student) p.set('student',student.id);
  window.history.replaceState(null,'',window.location.pathname+'?'+p.toString());
 },[selectedYear,selectedClass,student?.id]);
 useEffect(()=>{
  const onPop=()=>{
   if(window.location.pathname.replace(/\/+$/,'')!=='/fees') return;
   const p=new URLSearchParams(window.location.search);
   setYear(p.get('year')||academicYear());setClassId(p.get('class')||'');setStudentId(p.get('student')||'');setOpen(false);setQuery('');
  };
  window.addEventListener('popstate',onPop);return()=>window.removeEventListener('popstate',onPop);
 },[]);
 function chooseStudent(s:Row) {setStudentId(s.id);setQuery('');setOpen(false);setError('');}
 async function toggle(item:Row) {
  if(!student) return;
  const record=records.find(r=>r.structureId===item.id);
  setBusy(item.id);setError('');
  try {
   await saveFee({studentId:student.id,classId:selectedClass,academicYear:selectedYear,structureId:item.id,
    description:item.description,amount:item.amount,date:item.date,status:record?.status==='Paid'?'Pending':'Paid'},record?.id);
  } catch(e) {setError((e as Error).message);} finally {setBusy('');}
 }
 async function confirmDelete() {
  if(!deleting) return;
  setBusy(deleting.id);setError('');
  try {await removeStructure(deleting.id);setDeleting(null);} catch(e) {setError((e as Error).message);} finally {setBusy('');}
 }
 return <>
  <div className="page-heading"><div><div className="eyebrow"><span/> SCHOOL WORKSPACE</div><h1>Fees</h1><p>Review class fee structures and student payments.</p></div>
   {admin&&<div className="heading-actions"><button className="secondary" onClick={()=>setManageCategories(true)}><Tags size={17}/> Manage categories</button>
    <button className="primary" disabled={!selectedClass} onClick={()=>setEditing({})}><Plus size={18}/> Add fee item</button></div>}</div>
  <section className="panel report-filters"><div className="fee-filter-grid">
   <label>Academic year<div className="filter-input"><CalendarDays size={16}/><select value={selectedYear} onChange={e=>{setYear(e.target.value);setStudentId('');setQuery('');setError('');}}>{years.map(y=><option key={y}>{y}</option>)}</select></div></label>
   <label>Class<div className="filter-input"><School size={16}/><select value={selectedClass} onChange={e=>{setClassId(e.target.value);setStudentId('');setQuery('');setError('');}}>
    <option value="" disabled>Select class</option>{db.classes.map(c=><option key={c.id} value={c.id}>{className(db,c.id)}</option>)}</select></div></label>
  </div></section>
  <section className="panel fee-panel">
   <div className="panel-heading"><div><h2>Fee structure</h2><p>{selectedClass?className(db,selectedClass):'No class'} · {selectedYear}</p></div><strong className="fee-total">{amount(total)}</strong></div>
   <label className="fee-category-filter">Category<select value={category} onChange={e=>setCategory(e.target.value)}><option value="">All categories</option>
    {db.feeCategories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
   <div className="table-scroll"><table><thead><tr><th>Fee item</th><th>Category</th><th>Amount</th><th>Due date</th>{admin&&<th>Actions</th>}</tr></thead>
    <tbody>{visibleStructure.map(f=><tr key={f.id}><td><b>{f.description}</b></td><td><span className="badge active">{categoryName(f.categoryId)}</span></td><td>{amount(f.amount)}</td><td>{displayDate(f.date)}</td>
     {admin&&<td><div className="actions"><button className="icon-button" aria-label={'Edit '+f.description} onClick={()=>setEditing({row:f})}><Pencil size={16}/></button>
      <button className="icon-button danger" aria-label={'Delete '+f.description} onClick={()=>{setError('');setDeleting(f);}}><Trash2 size={16}/></button></div></td>}</tr>)}</tbody></table>
    {!visibleStructure.length&&<div className="empty">{category?'No items in this category.':'No fee items for this class and year.'}{admin&&!category?' Add a fee item to get started.':''}</div>}</div>
  </section>
  <section className="panel fee-panel">
   <div className="panel-heading"><div><h2>Student payments</h2><p>Search for a student in the selected class.</p></div></div>
   <div className="student-combo fee-combo"><label htmlFor="fee-student">Student</label>
    <div className="filter-input"><Search size={16}/><input id="fee-student" role="combobox" aria-expanded={open} aria-controls="fee-options" aria-autocomplete="list"
     placeholder="Search student name" value={open?query:student?.name||''} onFocus={()=>{setQuery('');setOpen(true);}}
     onClick={()=>{if(!open){setQuery('');setOpen(true);}}} onBlur={()=>setOpen(false)}
     onChange={e=>{setQuery(e.target.value);setOpen(true);}}
     onKeyDown={e=>{if(e.key==='Escape') setOpen(false);if(e.key==='Enter'&&open&&matches[0]) {e.preventDefault();chooseStudent(matches[0]);}}}/><ChevronDown size={15}/></div>
    {open&&<div className="combo-options" role="listbox" id="fee-options">{matches.map(s=><button type="button" role="option" aria-selected={s.id===studentId} key={s.id} onMouseDown={e=>e.preventDefault()} onClick={()=>chooseStudent(s)}>{s.name}</button>)}
     {!matches.length&&<div className="empty">No students found.</div>}</div>}
   </div>
   {student?<><div className="report-stats fee-stats">
    <div><small>Total fees</small><strong>{amount(total)}</strong></div><div><small>Paid</small><strong>{amount(paid)}</strong></div>
    <div><small>Pending</small><strong>{amount(total-paid)}</strong></div></div>
    <div className="table-scroll"><table><thead><tr><th>Fee item</th><th>Amount</th><th>Status</th>{admin&&<th>Action</th>}</tr></thead>
     <tbody>{structure.map(f=>{
      const r=records.find(r=>r.structureId===f.id), status=r?.status==='Paid'?'Paid':'Pending';
      return <tr key={f.id}><td>{f.description}<small className="fee-category-label">{categoryName(f.categoryId)}</small></td><td>{amount(f.amount)}</td><td><span className={'badge '+status.toLowerCase()}>{status}</span></td>
       {admin&&<td><button className="text-button" disabled={!!busy} onClick={()=>toggle(f)}>{status==='Paid'?'Mark pending':'Mark paid'}</button></td>}</tr>;
     })}</tbody></table>{!structure.length&&<div className="empty">No fee items to display.</div>}</div>
   </>:<div className="empty">Select a student to see paid and pending fees.</div>}
  </section>
  {error&&<div className="error">{error}</div>}
  {editing&&<StructureEditor db={db} year={selectedYear} classId={selectedClass} row={editing.row} close={()=>setEditing(null)}
   save={async(v,id)=>{await saveStructure(v,id);setYear(v.academicYear);setClassId(v.classId);setEditing(null);}}/>}
  {manageCategories&&<CategoryManager categories={db.feeCategories} structures={db.feeStructures} close={()=>setManageCategories(false)} save={saveCategory} remove={removeCategory}/>}
  {deleting&&<div className="modal-overlay"><section className="modal" role="dialog" aria-modal="true" aria-label="Delete fee item">
   <div className="modal-heading"><h2>Delete fee item?</h2></div><p className="muted">Items with student records cannot be deleted.</p>
   {error&&<div className="error">{error}</div>}<div className="modal-actions"><button className="secondary" onClick={()=>{setDeleting(null);setError('');}}>Cancel</button>
    <button className="delete-button" disabled={!!busy} onClick={confirmDelete}>Delete item</button></div></section></div>}
 </>;
}
function StructureEditor({db,year,classId,row,close,save}:{db:Database;year:string;classId:string;row?:Row;close:()=>void;save:(v:Record<string,string>,id?:string)=>Promise<void>}) {
 const [v,setV]=useState({academicYear:row?.academicYear||year,classId:row?.classId||classId,categoryId:row?.categoryId||'other',description:row?.description||'',amount:row?.amount||'',date:row?.date||dateKey()});
 const [error,setError]=useState(''),[busy,setBusy]=useState(false);
 async function submit(e:FormEvent) {e.preventDefault();setBusy(true);try {await save({...v,description:v.description.trim()},row?.id);}catch(e){setError((e as Error).message);}finally{setBusy(false);} }
 return <div className="modal-overlay" onMouseDown={close}><section className="modal" role="dialog" aria-modal="true" aria-label="Fee item" onMouseDown={e=>e.stopPropagation()}>
  <div className="modal-heading"><h2>{row?'Edit fee item':'Add fee item'}</h2></div>
  <form className="record-form" onSubmit={submit}>
   <label>Academic year<select required value={v.academicYear} onChange={e=>setV({...v,academicYear:e.target.value})}>
    {academicYearOptions([v.academicYear,...db.feeStructures.map(f=>f.academicYear)]).map(y=><option key={y}>{y}</option>)}</select></label>
   <label>Class<select required value={v.classId} onChange={e=>setV({...v,classId:e.target.value})}>{db.classes.map(c=><option key={c.id} value={c.id}>{className(db,c.id)}</option>)}</select></label>
   <label>Category<select required value={v.categoryId} onChange={e=>setV({...v,categoryId:e.target.value})}>{db.feeCategories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
   <label>Fee item<input required value={v.description} onChange={e=>setV({...v,description:e.target.value})}/></label>
   <label>Amount<input type="number" min="0" step="0.01" required value={v.amount} onChange={e=>setV({...v,amount:e.target.value})}/></label>
   <label>Due date<input type="date" required value={v.date} onChange={e=>setV({...v,date:e.target.value})}/></label>
   {error&&<div className="error">{error}</div>}<div className="modal-actions"><button type="button" className="secondary" onClick={close}>Cancel</button>
    <button className="primary" disabled={busy}><Check size={16}/> Save item</button></div>
  </form></section></div>;
}
function CategoryManager({categories,structures,close,save,remove}:{categories:Row[];structures:Row[];close:()=>void;save:(name:string,id?:string)=>Promise<void>;remove:(id:string)=>Promise<void>}) {
 const [name,setName]=useState(''),[editing,setEditing]=useState(''),[deleting,setDeleting]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 async function submit(e:FormEvent) {
  e.preventDefault();setBusy(true);setError('');
  try {await save(name.trim(),editing||undefined);setName('');setEditing('');}
  catch(e) {setError((e as Error).message);} finally {setBusy(false);}
 }
 async function confirmDelete() {
  setBusy(true);setError('');
  try {await remove(deleting);setDeleting('');} catch(e) {setError((e as Error).message);} finally {setBusy(false);}
 }
 return <div className="modal-overlay" onMouseDown={close}><section className="modal" role="dialog" aria-modal="true" aria-label="Manage fee categories" onMouseDown={e=>e.stopPropagation()}>
  <div className="modal-heading"><h2>Manage categories</h2></div>
  <form className="record-form" onSubmit={submit}><label>Category name<input required maxLength={80} value={name} onChange={e=>setName(e.target.value)} placeholder="e.g. Activity fee"/></label>
   <div className="modal-actions">{editing&&<button type="button" className="secondary" onClick={()=>{setEditing('');setName('');}}>Cancel edit</button>}
    <button className="primary" disabled={busy}>{editing?'Save category':'Add category'}</button></div></form>
  <div className="category-list">{categories.map(c=><div className="category-row" key={c.id}><span>{c.name}</span><div className="actions">
   <button className="icon-button" aria-label={'Edit '+c.name} onClick={()=>{setEditing(c.id);setName(c.name);setError('');}}><Pencil size={15}/></button>
   {!defaultFeeCategories.some(d=>d.id===c.id)&&<button className="icon-button danger" aria-label={'Delete '+c.name} disabled={structures.some(f=>f.categoryId===c.id)} onClick={()=>setDeleting(c.id)}><Trash2 size={15}/></button>}
  </div></div>)}</div>
  {deleting&&<div className="modal-actions"><button className="secondary" onClick={()=>setDeleting('')}>Cancel</button><button className="delete-button" disabled={busy} onClick={confirmDelete}>Delete category</button></div>}
  {error&&<div className="error">{error}</div>}<div className="modal-actions"><button className="secondary" onClick={close}>Done</button></div>
 </section></div>;
}
