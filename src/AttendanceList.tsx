import { useEffect, useMemo, useState } from 'react';
import { Search, CalendarDays, ListFilter, RotateCcw, ChevronLeft, ChevronRight, Pencil, Trash2 } from 'lucide-react';
import type { Database, Row } from '../shared/model';
import { displayDate } from './Dashboard';
import './students.css';

type Filters = { search:string; date:string; status:string; page:number; limit:number };
const defaults:Filters={search:'',date:'',status:'',page:1,limit:10};
const statuses=['Present','Absent','Late'];
function readFilters():Filters {
 const params=new URLSearchParams(window.location.search);
 const page=Number(params.get('page')||1), limit=Number(params.get('limit')||10);
 return {search:params.get('q')||'',date:params.get('date')||'',
  status:statuses.includes(params.get('status')||'')?params.get('status')!:'',
  page:Number.isSafeInteger(page)&&page>0?page:1,limit:[10,20,50].includes(limit)?limit:10};
}
export function AttendanceList({db,admin,edit,remove,showStudent}:{db:Database;admin:boolean;edit:(r:Row)=>void;remove:(r:Row)=>void;showStudent?:(id:string,month?:string)=>void}) {
 const [filters,setFilters]=useState<Filters>(readFilters);
 useEffect(()=>{
  const params=new URLSearchParams();
  if(filters.search) params.set('q',filters.search);
  if(filters.date) params.set('date',filters.date);
  if(filters.status) params.set('status',filters.status);
  if(filters.page!==1) params.set('page',String(filters.page));
  if(filters.limit!==10) params.set('limit',String(filters.limit));
  const query=params.toString();
  window.history.replaceState(null,'',window.location.pathname+(query?'?'+query:''));
 },[filters]);
 useEffect(()=>{
  const onPop=()=>{if(window.location.pathname.replace(/\/+$/,'')==='/attendance') setFilters(readFilters());};
  window.addEventListener('popstate',onPop);
  return ()=>window.removeEventListener('popstate',onPop);
 },[]);
 function update(patch:Partial<Filters>) {setFilters(f=>({...f,...patch,page:patch.page??1}));}
 const names=useMemo(()=>new Map(db.students.map(s=>[s.id,s.name])),[db.students]);
 const matched=useMemo(()=>{
  const q=filters.search.trim().toLowerCase();
  return db.attendance.filter(a=>
   (!q || (names.get(a.studentId)||'').toLowerCase().includes(q)) &&
   (!filters.date || a.date===filters.date) && (!filters.status || a.status===filters.status));
 },[db.attendance,names,filters.search,filters.date,filters.status]);
 const pages=Math.max(1,Math.ceil(matched.length/filters.limit)), current=Math.min(filters.page,pages);
 useEffect(()=>{if(filters.page!==current) setFilters(f=>({...f,page:current}));},[filters.page,current]);
 const start=(current-1)*filters.limit;
 return <section className="panel table-panel">
  <div className="student-filters">
   <div className="student-search"><div className="search-box"><Search size={18}/><input aria-label="Search by student name" placeholder="Search student name…" value={filters.search} onChange={e=>update({search:e.target.value})}/></div><span className="muted">{matched.length} records</span></div>
   <div className="filter-grid teacher-filter-grid">
    <label>Date<div className="filter-input"><CalendarDays size={16}/><input type="date" value={filters.date} onChange={e=>update({date:e.target.value})}/></div></label>
    <label>Status<div className="filter-input"><ListFilter size={16}/><select value={filters.status} onChange={e=>update({status:e.target.value})}><option value="">All statuses</option>{statuses.map(s=><option key={s}>{s}</option>)}</select></div></label>
   </div>
   {(filters.search||filters.date||filters.status)&&<button className="clear-filters" onClick={()=>setFilters({...defaults,limit:filters.limit})}><RotateCcw size={14}/> Clear filters</button>}
  </div>
  <div className="table-scroll"><table><thead><tr><th>Student</th><th>Date</th><th>Status</th>{admin&&<th>Actions</th>}</tr></thead>
   <tbody>{matched.slice(start,start+filters.limit).map(r=><tr key={r.id}>
    <td>{showStudent?<button className="student-history-link" onClick={()=>showStudent(r.studentId,r.date.slice(0,7))}>{names.get(r.studentId)||'Student'}</button>:names.get(r.studentId)||'Student'}</td><td>{displayDate(r.date)}</td><td><span className={'badge '+r.status.toLowerCase()}>{r.status}</span></td>
    {admin&&<td><div className="actions"><button className="icon-button" aria-label={'Edit attendance for '+(names.get(r.studentId)||'student')} onClick={()=>edit(r)}><Pencil size={16}/></button><button className="icon-button danger" aria-label={'Delete attendance for '+(names.get(r.studentId)||'student')} onClick={()=>remove(r)}><Trash2 size={16}/></button></div></td>}
   </tr>)}</tbody></table>
   {!matched.length&&<div className="empty">No attendance records match your filters.</div>}
  </div>
  <div className="pagination">
   <span className="muted">{matched.length?start+1:0}–{Math.min(start+filters.limit,matched.length)} of {matched.length}</span>
   <label className="page-size">Rows per page<select value={filters.limit} onChange={e=>update({limit:Number(e.target.value)})}>{[10,20,50].map(n=><option key={n}>{n}</option>)}</select></label>
   <div className="page-controls"><button className="page-button" disabled={current<=1} aria-label="Previous page" onClick={()=>update({page:current-1})}><ChevronLeft size={17}/></button>
    <span>Page {current} of {pages}</span><button className="page-button" disabled={current>=pages} aria-label="Next page" onClick={()=>update({page:current+1})}><ChevronRight size={17}/></button></div>
  </div>
 </section>;
}
