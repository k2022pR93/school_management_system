import { useState } from 'react';
import { Eye, Search, X } from 'lucide-react';
import type { Database, User } from '../shared/model';
import './account-directory.css';

type Account = User & {studentIds:string[];status?:string};
export function AccountDirectory({accounts,db}:{accounts:Account[];db:Database}) {
 const [query,setQuery]=useState(''),[portal,setPortal]=useState(''),[status,setStatus]=useState(''),[detail,setDetail]=useState<Account|null>(null);
 const statuses=Array.from(new Set(accounts.map(a=>a.status||'Not tracked'))).sort();
 const visible=accounts.filter(a=>
  (a.name+' '+a.email).toLowerCase().includes(query.trim().toLowerCase())&&
  (!portal||a.role===portal)&&(!status||(a.status||'Not tracked')===status));
 function linked(a:Account) {
  const teacher=a.teacherId?db.teachers.find(t=>t.id===a.teacherId)?.name:undefined;
  const students=a.studentIds.map(id=>db.students.find(s=>s.id===id)?.name||'Record unavailable');
  return teacher?[teacher]:students;
 }
 function clear() {setQuery('');setPortal('');setStatus('');}
 return <>
  <section className="panel table-panel">
   <div className="account-filters">
    <label>Search<div className="search-box"><Search size={17}/><input placeholder="Search name or email" value={query} onChange={e=>setQuery(e.target.value)}/></div></label>
    <label>Portal<select value={portal} onChange={e=>setPortal(e.target.value)}><option value="">All portals</option>{['admin','teacher','student','parent'].map(r=><option key={r} value={r}>{r[0].toUpperCase()+r.slice(1)}</option>)}</select></label>
    <label>Status<select value={status} onChange={e=>setStatus(e.target.value)}><option value="">All statuses</option>{statuses.map(s=><option key={s}>{s}</option>)}</select></label>
    {(query||portal||status)&&<button className="clear-filters" onClick={clear}>Clear filters</button>}
   </div>
   <div className="account-count muted">{visible.length} accounts</div>
   <div className="table-scroll"><table><thead><tr><th>Name</th><th>Email</th><th>Portal</th><th>Linked records</th><th>Status</th><th>Actions</th></tr></thead>
    <tbody>{visible.map(a=><tr key={a.id}><td><b>{a.name}</b></td><td>{a.email}</td><td><span className="badge active">{a.role}</span></td>
     <td>{linked(a).join(', ')||'—'}</td><td>{a.status||'Not tracked'}</td>
     <td><button className="icon-button" aria-label={'View details for '+a.name} onClick={()=>setDetail(a)}><Eye size={17}/></button></td></tr>)}</tbody>
   </table>{!visible.length&&<div className="empty">No accounts match your filters.</div>}</div>
  </section>
  {detail&&<div className="modal-overlay" onMouseDown={()=>setDetail(null)}><section className="modal" role="dialog" aria-modal="true" aria-label="Account details" onMouseDown={e=>e.stopPropagation()}>
   <div className="modal-heading"><h2>Account details</h2><button className="icon-button" aria-label="Close" onClick={()=>setDetail(null)}><X size={20}/></button></div>
   <dl className="account-details">{[['Name',detail.name],['Email',detail.email],['Portal',detail.role],['Status',detail.status||'Not tracked'],['Linked records',linked(detail).join(', ')||'None']].map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
   <div className="modal-actions"><button className="secondary" onClick={()=>setDetail(null)}>Close</button></div>
  </section></div>}
 </>;
}
