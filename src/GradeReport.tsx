import { useEffect, useMemo, useState } from 'react';
import { CalendarDays, ChevronDown, Download, GraduationCap, Plus, Search, School, Pencil, Trash2 } from 'lucide-react';
import { academicYear, gradeSummary, type Database, type Row, type User } from '../shared/model';
import { className, initials } from './Dashboard';
import './grades.css';
type Props={db:Database;user:User;add:(defaults:Record<string,string>)=>void;edit:(r:Row)=>void;remove:(r:Row)=>void};
const assessmentKey=(r:Row)=>JSON.stringify([r.assessmentType,r.assessmentName]);
const assessmentLabel=(key:string)=>{const [type,name]=JSON.parse(key) as string[];return type==='Unspecified'?name:type+' · '+name;};
export function GradeReport({db,user,add,edit,remove}:Props) {
 const [initial]=useState(()=>new URLSearchParams(window.location.search));
 const [year,setYear]=useState(initial.get('year')||academicYear());
 const [classId,setClassId]=useState(initial.get('class')||'');
 const [studentId,setStudentId]=useState(initial.get('student')||'');
 const [assessment,setAssessment]=useState(initial.get('assessment')||'');
 const [search,setSearch]=useState(''),[open,setOpen]=useState(false),[active,setActive]=useState(0);
 const [pdfBusy,setPdfBusy]=useState(false),[error,setError]=useState('');
 const years=useMemo(()=>{
  const start=Number(academicYear().slice(0,4));
  return Array.from(new Set([...[start-1,start,start+1].map(y=>y+'-'+(y+1)),...db.grades.map(g=>g.academicYear)])).filter(Boolean).sort().reverse();
 },[db.grades]);
 const selectedYear=years.includes(year)?year:years[0];
 const selectedClass=db.classes.find(c=>c.id===classId)?.id||db.classes.find(c=>db.grades.some(g=>g.classId===c.id&&g.academicYear===selectedYear))?.id||db.classes[0]?.id||'';
 const classGrades=useMemo(()=>db.grades.filter(g=>g.academicYear===selectedYear&&g.classId===selectedClass),[db.grades,selectedYear,selectedClass]);
 const students=useMemo(()=>db.students.filter(s=>s.classId===selectedClass||classGrades.some(g=>g.studentId===s.id)).sort((a,b)=>a.name.localeCompare(b.name)),[db.students,selectedClass,classGrades]);
 const student=students.find(s=>s.id===studentId)||students.find(s=>classGrades.some(g=>g.studentId===s.id))||students[0];
 const allResults=classGrades.filter(g=>g.studentId===student?.id);
 const assessments=Array.from(new Set(allResults.map(assessmentKey))).sort((a,b)=>assessmentLabel(a).localeCompare(assessmentLabel(b)));
 const selectedAssessment=assessments.includes(assessment)?assessment:'';
 const results=selectedAssessment?allResults.filter(g=>assessmentKey(g)===selectedAssessment):allResults;
 const groups=Array.from(new Set(results.map(assessmentKey)));
 const summary=gradeSummary(results);
 const suggestions=students.filter(s=>s.name.toLowerCase().includes(search.trim().toLowerCase()));
 const canEdit=user.role==='admin'||user.role==='teacher';
 useEffect(()=>{
  const p=new URLSearchParams();
  if(selectedYear!==academicYear()) p.set('year',selectedYear);
  if(selectedClass) p.set('class',selectedClass);
  if(student) p.set('student',student.id);
  if(selectedAssessment) p.set('assessment',selectedAssessment);
  const q=p.toString();
  window.history.replaceState(null,'',window.location.pathname+(q?'?'+q:''));
 },[selectedYear,selectedClass,student?.id,selectedAssessment]);
 useEffect(()=>{
  const onPop=()=>{
   if(window.location.pathname.replace(/\/+$/,'')!=='/grades') return;
   const p=new URLSearchParams(window.location.search);
   setYear(p.get('year')||academicYear());setClassId(p.get('class')||'');setStudentId(p.get('student')||'');setAssessment(p.get('assessment')||'');setOpen(false);
  };
  window.addEventListener('popstate',onPop);return()=>window.removeEventListener('popstate',onPop);
 },[]);
 function choose(s:Row) {setStudentId(s.id);setAssessment('');setOpen(false);setSearch('');}
 function addGrade() {
  const [type,name]=selectedAssessment?JSON.parse(selectedAssessment) as string[]:['Unit test',''];
  add({studentId:student?.id||'',classId:selectedClass,academicYear:selectedYear,assessmentType:type,assessmentName:name});
 }
 async function download() {
  if(!student||!allResults.length) return;
  setPdfBusy(true);setError('');
  try {
   const {downloadReport}=await import('./reportPdf');
   await downloadReport({student:student.name,className:className(db,selectedClass),year:selectedYear,rows:allResults});
  } catch {setError('Unable to create the PDF. Please try again.');} finally {setPdfBusy(false);}
 }
 return <>
  <div className="page-heading"><div><div className="eyebrow"><span/> SCHOOL WORKSPACE</div><h1>Student results</h1><p>Review subject marks and download a complete report card.</p></div>
   {canEdit&&<button className="primary" onClick={addGrade} disabled={!selectedClass||!student}><Plus size={18}/> Add grade</button>}</div>
  <section className="panel report-filters">
   <div className="report-filter-grid">
    <label>Academic year<div className="filter-input"><CalendarDays size={16}/><select value={selectedYear} onChange={e=>{setYear(e.target.value);setAssessment('');}}>{years.map(y=><option key={y}>{y}</option>)}</select></div></label>
    <label>Class<div className="filter-input"><School size={16}/><select value={selectedClass} onChange={e=>{setClassId(e.target.value);setStudentId('');setAssessment('');}}><option value="" disabled>Select class</option>{db.classes.map(c=><option key={c.id} value={c.id}>{className(db,c.id)}</option>)}</select></div></label>
    <div className="student-combo">
     <label htmlFor="report-student">Student</label>
     <div className="filter-input"><Search size={16}/><input id="report-student" role="combobox" aria-expanded={open} aria-controls="report-student-options" aria-autocomplete="list" aria-activedescendant={open&&suggestions[active]?'report-option-'+active:undefined}
      placeholder="Search student name" value={open?search:student?.name||''}
      onFocus={()=>{setSearch('');setActive(0);setOpen(true);}}
      onClick={()=>{if(!open){setSearch('');setActive(0);setOpen(true);}}}
      onBlur={()=>setOpen(false)}
      onChange={e=>{setSearch(e.target.value);setActive(0);setOpen(true);}}
      onKeyDown={e=>{
       if(e.key==='Escape') setOpen(false);
       if(e.key==='ArrowDown'){e.preventDefault();setOpen(true);setActive(i=>Math.min(i+1,Math.max(0,suggestions.length-1)));}
       if(e.key==='ArrowUp'){e.preventDefault();setActive(i=>Math.max(0,i-1));}
       if(e.key==='Enter'&&open&&suggestions[active]){e.preventDefault();choose(suggestions[active]);}
      }}/><ChevronDown size={15}/></div>
     {open&&<div className="combo-options" id="report-student-options" role="listbox">
      {suggestions.map((s,i)=><button type="button" role="option" aria-selected={i===active} id={'report-option-'+i} key={s.id} onMouseDown={e=>e.preventDefault()} onClick={()=>choose(s)}>{s.name}</button>)}
      {!suggestions.length&&<div className="empty">No students found.</div>}
     </div>}
    </div>
    <label>Assessment<div className="filter-input"><GraduationCap size={16}/><select value={selectedAssessment} onChange={e=>setAssessment(e.target.value)}><option value="">All assessments</option>{assessments.map(a=><option key={a} value={a}>{assessmentLabel(a)}</option>)}</select></div></label>
   </div>
  </section>
  {error&&<div className="error">{error}</div>}
  {student?<section className="panel report-card">
   <div className="report-header"><div className="person"><span className="avatar a0 report-avatar">{initials(student.name)}</span><div><div className="eyebrow"><span/> STUDENT REPORT CARD</div><h2>{student.name}</h2><p className="muted">{className(db,selectedClass)} · {selectedYear}</p></div></div>
    <button className="secondary" onClick={download} disabled={pdfBusy||!allResults.length}><Download size={17}/>{pdfBusy?'Preparing PDF…':'Download Result PDF'}</button></div>
   <div className="report-stats">
    <div><small>Total marks</small><strong>{summary.obtained} / {summary.maximum}</strong></div>
    <div><small>Percentage</small><strong>{summary.maximum?summary.percentage+'%':'—'}</strong></div>
    <div><small>Overall grade</small><strong>{summary.maximum?summary.grade:'—'}</strong></div>
   </div>
   {!results.length&&<div className="empty">No results for this student in the selected year and class.</div>}
   {groups.map(key=>{
    const rows=results.filter(g=>assessmentKey(g)===key), subtotal=gradeSummary(rows);
    return <div className="report-section" key={key}>
     <div className="report-section-title"><h3>{assessmentLabel(key)}</h3><span className="muted">{subtotal.obtained} / {subtotal.maximum} · {subtotal.percentage}%</span></div>
     <div className="table-scroll"><table><thead><tr><th>Subject</th><th>Marks obtained</th><th>Maximum marks</th><th>Percentage</th>{canEdit&&<th>Actions</th>}</tr></thead>
      <tbody>{rows.map(r=><tr key={r.id}><td><b>{r.subject}</b></td><td>{r.score}</td><td>{r.total}</td><td><span className="badge active">{Math.round(Number(r.score)/Number(r.total)*1000)/10}%</span></td>
       {canEdit&&<td><div className="actions"><button className="icon-button" aria-label={'Edit '+r.subject} onClick={()=>edit(r)}><Pencil size={16}/></button><button className="icon-button danger" aria-label={'Delete '+r.subject} onClick={()=>remove(r)}><Trash2 size={16}/></button></div></td>}</tr>)}</tbody></table></div>
    </div>;
   })}
   <p className="grade-scale">Grade scale used · A ≥ 90% · B ≥ 80% · C ≥ 70% · D ≥ 60% · F below 60%</p>
  </section>:<div className="panel empty">No students available for the selected class.</div>}
  <p className="report-note">PDF includes all assessments for the selected student, class and academic year.</p>
 </>;
}
