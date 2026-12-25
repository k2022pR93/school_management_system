import { useState, type FormEvent } from 'react';
import { Pencil, Plus, Trash2, X } from 'lucide-react';
import type { Database, Row } from '../shared/model';
import { className } from './Dashboard';

export function ClassSubjectMaster({db,initialClass,close,save,remove}:{db:Database;initialClass:string;close:()=>void;save:(classId:string,name:string,id?:string)=>Promise<void>;remove:(id:string)=>Promise<void>}) {
 const [classId,setClassId]=useState(initialClass),[name,setName]=useState(''),[editing,setEditing]=useState(''),[deleting,setDeleting]=useState('');
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 const subjects=db.classSubjects.filter(s=>s.classId===classId).sort((a,b)=>a.name.localeCompare(b.name));
 function reset() {setName('');setEditing('');setDeleting('');setError('');}
 async function submit(e:FormEvent) {
  e.preventDefault();setBusy(true);setError('');
  try {await save(classId,name,editing||undefined);reset();} catch(e) {setError((e as Error).message);} finally {setBusy(false);}
 }
 function edit(s:Row) {setEditing(s.id);setName(s.name);setDeleting('');setError('');}
 async function deleteSubject() {
  setBusy(true);setError('');
  try {await remove(deleting);reset();} catch(e) {setError((e as Error).message);setDeleting('');} finally {setBusy(false);}
 }
 return <div className="modal-overlay" onMouseDown={close}><section className="modal" role="dialog" aria-modal="true" aria-label="Class subject master" onMouseDown={e=>e.stopPropagation()}>
  <div className="modal-heading"><h2>Subject Master</h2><button className="icon-button" aria-label="Close" onClick={close}><X size={20}/></button></div>
  <div className="record-form">
   <label>Class<select value={classId} onChange={e=>{setClassId(e.target.value);reset();}}><option value="">Select class</option>{db.classes.map(c=><option key={c.id} value={c.id}>{className(db,c.id)}</option>)}</select></label>
   {classId&&<>
    <form className="subject-entry" onSubmit={submit}><label>Subject name<input required maxLength={100} value={name} placeholder="Enter subject name" onChange={e=>setName(e.target.value)}/></label>
     <button className="primary" disabled={busy||!name.trim()}><Plus size={16}/>{editing?'Save name':'Add subject'}</button>
     {editing&&<button type="button" className="secondary" onClick={reset}>Cancel</button>}</form>
    <div className="subject-master-list">{subjects.map(s=><div className="register-row" key={s.id}><b>{s.name}</b><div className="actions">
     <button type="button" className="icon-button" aria-label={'Edit '+s.name} onClick={()=>edit(s)}><Pencil size={16}/></button>
     <button type="button" className="icon-button danger" aria-label={'Delete '+s.name} onClick={()=>{setDeleting(s.id);setError('');}}><Trash2 size={16}/></button></div></div>)}
     {!subjects.length&&<p className="muted">No subjects for this class yet.</p>}</div>
    {deleting&&<div className="subject-delete"><span>Delete this subject?</span><button className="secondary" onClick={reset}>Cancel</button><button className="delete-button" disabled={busy} onClick={deleteSubject}>Delete</button></div>}
   </>}
   {error&&<div className="error" role="alert">{error}</div>}
  </div>
 </section></div>;
}
