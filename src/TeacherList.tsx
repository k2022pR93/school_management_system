import { useEffect, useMemo, useState } from 'react';
import { Search, Mail, BookOpen, RotateCcw, ChevronLeft, ChevronRight, Pencil, Trash2 } from 'lucide-react';
import type { Database, Row } from '../shared/model';
import { initials } from './Dashboard';
import './students.css';

type Filters = { search:string; email:string; subject:string; page:number; limit:number };
const defaults:Filters = {search:'',email:'',subject:'',page:1,limit:10};
function readFilters():Filters {
 const params=new URLSearchParams(window.location.search);
 const page=Number(params.get('page') || 1), limit=Number(params.get('limit') || 10);
 return {search:params.get('q')||'',email:params.get('email')||'',subject:params.get('subject')||'',
  page:Number.isSafeInteger(page)&&page>0?page:1,limit:[10,20,50].includes(limit)?limit:10};
}
function writeFilters(f:Filters) {
 const params=new URLSearchParams();
 if(f.search) params.set('q',f.search);
 if(f.email) params.set('email',f.email);
 if(f.subject) params.set('subject',f.subject);
 if(f.page!==1) params.set('page',String(f.page));
 if(f.limit!==10) params.set('limit',String(f.limit));
 const query=params.toString();
 window.history.replaceState(null,'',window.location.pathname+(query?'?'+query:''));
}
export function TeacherList({db,admin,edit,remove}:{db:Database;admin:boolean;edit:(r:Row)=>void;remove:(r:Row)=>void}) {
 const [filters,setFilters]=useState<Filters>(readFilters);
 useEffect(()=>{writeFilters(filters);},[filters]);
 useEffect(()=>{
  const onPop=()=>{if(window.location.pathname.replace(/\/+$/,'')==='/teachers') setFilters(readFilters());};
  window.addEventListener('popstate',onPop);
  return ()=>window.removeEventListener('popstate',onPop);
 },[]);
 function update(patch:Partial<Filters>) {setFilters(f=>({...f,...patch,page:patch.page ?? 1}));}
 const subjects=useMemo(()=>Array.from(new Set(db.teachers.map(t=>t.subject.trim()).filter(Boolean))).sort((a,b)=>a.localeCompare(b)),[db.teachers]);
 const matched=useMemo(()=>{
  const q=filters.search.trim().toLowerCase(), email=filters.email.trim().toLowerCase();
  return db.teachers.filter(t=>
   (!q || [t.name,t.email,t.subject].some(v=>v.toLowerCase().includes(q))) &&
   (!email || t.email.toLowerCase().includes(email)) &&
   (!filters.subject || t.subject.trim()===filters.subject));
 },[db.teachers,filters.search,filters.email,filters.subject]);
 const pages=Math.max(1,Math.ceil(matched.length/filters.limit)), current=Math.min(filters.page,pages);
 useEffect(()=>{if(filters.page!==current) setFilters(f=>({...f,page:current}));},[filters.page,current]);
 const start=(current-1)*filters.limit, visible=matched.slice(start,start+filters.limit);
 return <section className="panel table-panel teacher-list">
  <div className="student-filters">
   <div className="student-search"><div className="search-box"><Search size={18}/><input aria-label="Search teachers" placeholder="Search teachers…" value={filters.search} onChange={e=>update({search:e.target.value})}/></div><span className="muted">{matched.length} records</span></div>
   <div className="filter-grid teacher-filter-grid">
    <label>Email<div className="filter-input"><Mail size={16}/><input type="email" placeholder="Filter by email" value={filters.email} onChange={e=>update({email:e.target.value})}/></div></label>
    <label>Subject<div className="filter-input"><BookOpen size={16}/><select value={filters.subject} onChange={e=>update({subject:e.target.value})}><option value="">All subjects</option>{subjects.map(s=><option key={s} value={s}>{s}</option>)}</select></div></label>
   </div>
   {(filters.search||filters.email||filters.subject)&&<button className="clear-filters" onClick={()=>setFilters({...defaults,limit:filters.limit})}><RotateCcw size={14}/> Clear filters</button>}
  </div>
  <div className="table-scroll"><table><thead><tr><th>Full name</th><th>Email</th><th>Subject</th>{admin&&<th>Actions</th>}</tr></thead>
   <tbody>{visible.map((r,i)=><tr key={r.id}>
    <td><div className="person"><span className={'avatar a'+((start+i)%5)}>{initials(r.name)}</span><b>{r.name}</b></div></td>
    <td>{r.email}</td><td>{r.subject}</td>
    {admin&&<td><div className="actions"><button className="icon-button" aria-label={'Edit '+r.name} onClick={()=>edit(r)}><Pencil size={16}/></button><button className="icon-button danger" aria-label={'Delete '+r.name} onClick={()=>remove(r)}><Trash2 size={16}/></button></div></td>}
   </tr>)}</tbody></table>
   {!visible.length&&<div className="empty">No teachers match your filters.</div>}
  </div>
  <div className="pagination">
   <span className="muted">{matched.length?start+1:0}–{Math.min(start+filters.limit,matched.length)} of {matched.length}</span>
   <label className="page-size">Rows per page<select value={filters.limit} onChange={e=>update({limit:Number(e.target.value)})}>{[10,20,50].map(n=><option key={n}>{n}</option>)}</select></label>
   <div className="page-controls"><button className="page-button" disabled={current<=1} aria-label="Previous page" onClick={()=>update({page:current-1})}><ChevronLeft size={17}/></button>
    <span>Page {current} of {pages}</span>
    <button className="page-button" disabled={current>=pages} aria-label="Next page" onClick={()=>update({page:current+1})}><ChevronRight size={17}/></button></div>
  </div>
 </section>;
}
