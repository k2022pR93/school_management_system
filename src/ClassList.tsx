import { useEffect, useMemo, useState } from 'react';
import { Search, ChevronLeft, ChevronRight, Pencil, Trash2 } from 'lucide-react';
import type { Row } from '../shared/model';
import './students.css';

type ListState = { search:string; page:number; limit:number };
function readState():ListState {
 const params=new URLSearchParams(window.location.search);
 const page=Number(params.get('page')||1), limit=Number(params.get('limit')||10);
 return {search:params.get('q')||'',page:Number.isSafeInteger(page)&&page>0?page:1,limit:[10,20,50].includes(limit)?limit:10};
}
export function ClassList({rows,students=[],admin,edit,remove}:{rows:Row[];students?:Row[];admin:boolean;edit:(r:Row)=>void;remove:(r:Row)=>void}) {
 const [state,setState]=useState<ListState>(readState);
 useEffect(()=>{
  const params=new URLSearchParams();
  if(state.search) params.set('q',state.search);
  if(state.page!==1) params.set('page',String(state.page));
  if(state.limit!==10) params.set('limit',String(state.limit));
  const query=params.toString();
  window.history.replaceState(null,'',window.location.pathname+(query?'?'+query:''));
 },[state]);
 useEffect(()=>{
  const onPop=()=>{if(window.location.pathname.replace(/\/+$/,'')==='/classes') setState(readState());};
  window.addEventListener('popstate',onPop);
  return ()=>window.removeEventListener('popstate',onPop);
 },[]);
 const matched=useMemo(()=>{
  const q=state.search.trim().toLowerCase();
  return rows.filter(r=>[r.name,r.section,r.room].some(v=>v.toLowerCase().includes(q)));
 },[rows,state.search]);
 const pages=Math.max(1,Math.ceil(matched.length/state.limit)), current=Math.min(state.page,pages);
 useEffect(()=>{if(state.page!==current) setState(s=>({...s,page:current}));},[state.page,current]);
 const start=(current-1)*state.limit;
 return <section className="panel table-panel">
  <div className="list-toolbar"><div className="search-box"><Search size={18}/><input aria-label="Search classes" placeholder="Search classes…" value={state.search} onChange={e=>setState(s=>({...s,search:e.target.value,page:1}))}/></div><span className="muted">{matched.length} records</span></div>
  <div className="table-scroll"><table><thead><tr><th>Class name</th><th>Section</th><th>Room</th><th>Students</th>{admin&&<th>Actions</th>}</tr></thead>
   <tbody>{matched.slice(start,start+state.limit).map(r=><tr key={r.id}><td><b>{r.name}</b></td><td>{r.section}</td><td>{r.room}</td><td>{students.filter(s=>s.classId===r.id).length}</td>
    {admin&&<td><div className="actions"><button className="icon-button" aria-label={'Edit '+r.name} onClick={()=>edit(r)}><Pencil size={16}/></button><button className="icon-button danger" aria-label={'Delete '+r.name} onClick={()=>remove(r)}><Trash2 size={16}/></button></div></td>}
   </tr>)}</tbody></table>{!matched.length&&<div className="empty">No classes found.</div>}
  </div>
  <div className="pagination">
   <span className="muted">{matched.length?start+1:0}–{Math.min(start+state.limit,matched.length)} of {matched.length}</span>
   <label className="page-size">Rows per page<select value={state.limit} onChange={e=>setState(s=>({...s,limit:Number(e.target.value),page:1}))}>{[10,20,50].map(n=><option key={n}>{n}</option>)}</select></label>
   <div className="page-controls"><button className="page-button" disabled={current<=1} aria-label="Previous page" onClick={()=>setState(s=>({...s,page:current-1}))}><ChevronLeft size={17}/></button>
    <span>Page {current} of {pages}</span><button className="page-button" disabled={current>=pages} aria-label="Next page" onClick={()=>setState(s=>({...s,page:current+1}))}><ChevronRight size={17}/></button></div>
  </div>
 </section>;
}
