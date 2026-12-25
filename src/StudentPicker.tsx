import { useId, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import type { Row } from '../shared/model';

export function StudentPicker({students,value,onChange,disabled=false}:{students:Row[];value:string;onChange:(id:string)=>void;disabled?:boolean}) {
 const id=useId(), input=useRef<HTMLInputElement>(null);
 const [open,setOpen]=useState(false),[query,setQuery]=useState(''),[active,setActive]=useState(0);
 const selected=students.find(s=>s.id===value);
 const options=students.filter(s=>s.name.toLowerCase().includes(query.trim().toLowerCase())).sort((a,b)=>a.name.localeCompare(b.name));
 function choose(student:Row) {onChange(student.id);setOpen(false);setQuery('');setActive(0);}
 function show() {if(!disabled&&!open) {setQuery('');setActive(0);setOpen(true);}}
 return <div className="student-picker" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node|null)) {setOpen(false);setQuery('');}}}>
  <label htmlFor={id}>Student</label>
  <div className="student-picker-input">
   <input ref={input} id={id} disabled={disabled} role="combobox" aria-autocomplete="list" aria-expanded={open&&!disabled} aria-controls={id+'-list'}
    aria-activedescendant={open&&options[active]?id+'-option-'+active:undefined}
    placeholder="Search or select student" value={open?query:selected?.name||''}
    onFocus={show} onClick={show} onChange={e=>{setQuery(e.target.value);setActive(0);setOpen(true);}}
    onKeyDown={e=>{
     if(e.key==='Escape') {setOpen(false);setQuery('');}
     if(e.key==='ArrowDown'||e.key==='ArrowUp') {
      e.preventDefault();
      if(!open) {show();return;}
      setActive(i=>options.length?Math.max(0,Math.min(options.length-1,i+(e.key==='ArrowDown'?1:-1))):0);
     }
     if(e.key==='Enter'&&open) {e.preventDefault();if(options[active]) choose(options[active]);}
    }}/>
   <button type="button" disabled={disabled} tabIndex={-1} aria-label="Toggle student options" onMouseDown={e=>e.preventDefault()} onClick={()=>{if(open) {setOpen(false);setQuery('');} else {input.current?.focus();show();}}}><ChevronDown size={17}/></button>
  </div>
  {open&&!disabled&&<div className="student-picker-options" id={id+'-list'} role="listbox" aria-label="Students">
   {options.map((s,i)=><div key={s.id} id={id+'-option-'+i} role="option" aria-selected={s.id===value}
    className={i===active?'highlighted':''} onMouseDown={e=>e.preventDefault()} onMouseEnter={()=>setActive(i)} onClick={()=>choose(s)}>{s.name}</div>)}
   {!options.length&&<div className="student-picker-empty">No matching students</div>}
  </div>}
 </div>;
}
