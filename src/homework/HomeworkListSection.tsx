import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { BookOpen, Download, Paperclip, Plus, Send, Trash2, Upload } from 'lucide-react';
import { dateKey, type Database, type User } from '../../shared/model';
import {
 formatFileSize, HOMEWORK_STATUSES, HOMEWORK_TYPES, type HomeworkRow
} from '../../shared/homework';
import { api } from '../api';
import { className, displayDate } from '../Dashboard';
import '../academic/academic.css';

function readFileBase64(file: File): Promise<string> {
 return new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result || ''));
  reader.onerror = () => reject(new Error('Failed to read file.'));
  reader.readAsDataURL(file);
 });
}

export function HomeworkListSection({ db, user }: { db: Database; user: User }) {
 const canManage = user.role === 'admin' || user.role === 'teacher';
 const isStudent = user.role === 'student';

 const [items, setItems] = useState<HomeworkRow[]>([]);
 const [filterClass, setFilterClass] = useState('');
 const [filterSubject, setFilterSubject] = useState('');
 const [filterStatus, setFilterStatus] = useState('');
 const [error, setError] = useState('');
 const [msg, setMsg] = useState('');
 const [busy, setBusy] = useState(false);

 const [form, setForm] = useState({
  title: '', description: '', homeworkType: 'Homework',
  classId: db.classes[0]?.id || '', subject: '',
  assignedDate: dateKey(), dueDate: dateKey(), maxMarks: '10', status: 'Active'
 });

 // Student submission drawer state
 const [submittingId, setSubmittingId] = useState('');
 const [subText, setSubText] = useState('');
 const [subFile, setSubFile] = useState<File | null>(null);

 const load = useCallback(async () => {
  setError('');
  try {
   const params = new URLSearchParams();
   if (filterClass) params.set('classId', filterClass);
   if (filterSubject) params.set('subject', filterSubject);
   if (filterStatus) params.set('status', filterStatus);
   const qs = params.toString();
   const res = await api<{ homework: HomeworkRow[] }>(`/homework${qs ? '?' + qs : ''}`);
   setItems(res.homework);
  } catch (e) { setError((e as Error).message); }
 }, [filterClass, filterSubject, filterStatus]);

 useEffect(() => { void load(); }, [load]);

 const classSubjects = db.classSubjects.filter(s => s.classId === form.classId).map(s => s.name);
 const allSubjects = Array.from(new Set(items.map(i => i.subject))).sort();

 async function createHomework(e: FormEvent) {
  e.preventDefault(); setBusy(true); setError(''); setMsg('');
  try {
   await api('/homework', 'POST', { ...form, maxMarks: Number(form.maxMarks || 10) });
   setMsg(`Created "${form.title}". You can now upload file attachments below.`);
   setForm(f => ({ ...f, title: '', description: '' }));
   await load();
  } catch (err) { setError((err as Error).message); }
  finally { setBusy(false); }
 }

 async function uploadAttachment(hwId: string, e: ChangeEvent<HTMLInputElement>) {
  const file = e.target.files?.[0];
  e.target.value = '';
  if (!file) return;
  if (file.size > 5 * 1024 * 1024) { setError('Attachment must be 5 MB or smaller.'); return; }
  setBusy(true); setError(''); setMsg('');
  try {
   const contentBase64 = await readFileBase64(file);
   await api(`/homework/${hwId}/attachments`, 'POST', {
    fileName: file.name, mimeType: file.type || 'application/octet-stream', contentBase64
   });
   setMsg(`Attached "${file.name}".`);
   await load();
  } catch (err) { setError((err as Error).message); }
  finally { setBusy(false); }
 }

 async function submitStudentHomework(e: FormEvent) {
  e.preventDefault();
  if (!submittingId) return;
  setBusy(true); setError(''); setMsg('');
  try {
   let payload: Record<string, unknown> = { submissionText: subText };
   if (subFile) {
    if (subFile.size > 5 * 1024 * 1024) throw new Error('File must be 5 MB or smaller.');
    const contentBase64 = await readFileBase64(subFile);
    payload = { ...payload, fileName: subFile.name, mimeType: subFile.type || 'application/octet-stream', contentBase64 };
   }
   await api(`/homework/${submittingId}/submit`, 'POST', payload);
   setMsg('Homework submitted successfully.');
   setSubmittingId(''); setSubText(''); setSubFile(null);
   await load();
  } catch (err) { setError((err as Error).message); }
  finally { setBusy(false); }
 }

 return (
  <>
   <div className="page-heading">
    <div>
     <h1>Homework &amp; Assignments</h1>
     <p>{canManage ? 'Create class-wise and subject-wise homework, attach study files, and track deadlines.' : isStudent ? 'View assigned homework, download attachments, and submit your work.' : 'Track your child’s homework deadlines, submissions, marks, and teacher feedback.'}</p>
    </div>
   </div>
   {error && <div className="error" style={{ marginBottom: 14 }} role="alert">{error}</div>}
   {msg && <div className="stu-notice">{msg}</div>}

   {canManage && (
    <section className="panel" style={{ marginBottom: 16 }}>
     <div className="acad-card-head"><h2><BookOpen size={16} style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />Create Homework / Assignment</h2></div>
     <form className="acad-form" onSubmit={e => void createHomework(e)}>
      <div className="acad-grid cols-3">
       <label className="span-2">Title *<input required placeholder="e.g. Chapter 4 Algebra Practice Sheet" value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))} /></label>
       <label>Type<select value={form.homeworkType} onChange={e => setForm(f => ({ ...f, homeworkType: e.target.value }))}>{HOMEWORK_TYPES.map(t => <option key={t}>{t}</option>)}</select></label>
       <label>Class *<select required value={form.classId} onChange={e => setForm(f => ({ ...f, classId: e.target.value, subject: '' }))}><option value="">Select class</option>{db.classes.map(c => <option key={c.id} value={c.id}>{className(db, c.id)}</option>)}</select></label>
       <label>Subject *
        {classSubjects.length
         ? <select required value={form.subject} onChange={e => setForm(f => ({ ...f, subject: e.target.value }))}><option value="">Select subject</option>{classSubjects.map(s => <option key={s}>{s}</option>)}</select>
         : <input required placeholder="e.g. Mathematics" value={form.subject} onChange={e => setForm(f => ({ ...f, subject: e.target.value }))} />}
       </label>
       <label>Max Marks<input type="number" min="0" step="0.5" value={form.maxMarks} onChange={e => setForm(f => ({ ...f, maxMarks: e.target.value }))} /></label>
       <label>Assigned Date *<input type="date" required value={form.assignedDate} onChange={e => setForm(f => ({ ...f, assignedDate: e.target.value }))} /></label>
       <label>Submission Deadline *<input type="date" required value={form.dueDate} onChange={e => setForm(f => ({ ...f, dueDate: e.target.value }))} /></label>
       <label>Status<select value={form.status} onChange={e => setForm(f => ({ ...f, status: e.target.value }))}>{HOMEWORK_STATUSES.map(s => <option key={s}>{s}</option>)}</select></label>
       <label className="span-all">Instructions / Description<textarea placeholder="Describe the task, submission expectations, or references…" value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} /></label>
      </div>
      <button className="primary" style={{ alignSelf: 'flex-start' }} disabled={busy}><Plus size={15} /> Create Homework</button>
     </form>
    </section>
   )}

   <section className="panel" style={{ marginBottom: 16 }}>
    <div className="acad-grid cols-3">
     {canManage && (
      <label>Filter Class<select value={filterClass} onChange={e => setFilterClass(e.target.value)}><option value="">All Classes</option>{db.classes.map(c => <option key={c.id} value={c.id}>{className(db, c.id)}</option>)}</select></label>
     )}
     <label>Filter Subject<select value={filterSubject} onChange={e => setFilterSubject(e.target.value)}><option value="">All Subjects</option>{allSubjects.map(s => <option key={s}>{s}</option>)}</select></label>
     <label>Filter Status<select value={filterStatus} onChange={e => setFilterStatus(e.target.value)}><option value="">All Statuses</option>{HOMEWORK_STATUSES.map(s => <option key={s}>{s}</option>)}</select></label>
    </div>
   </section>

   <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
    {items.map(hw => {
     const overdue = hw.status === 'Active' && hw.dueDate < dateKey();
     return (
      <section className="panel" key={hw.id}>
       <div className="acad-card-head">
        <div>
         <h2>{hw.title}</h2>
         <div className="acad-sub-note">
          <span className="badge">{hw.homeworkType}</span> · <b>{className(db, hw.classId)}</b> · <b>{hw.subject}</b> · Max {hw.maxMarks} marks · Due: <b style={{ color: overdue ? '#b42318' : undefined }}>{displayDate(hw.dueDate)}{overdue ? ' (Overdue)' : ''}</b>
         </div>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
         <span className={'badge ' + hw.status.toLowerCase()}>{hw.status}</span>
         {canManage && <span className="badge active">{hw.submissionCount || 0} submitted · {hw.evaluatedCount || 0} graded</span>}
         {canManage && (
          <label className="secondary" style={{ cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6, padding: '7px 11px', borderRadius: 8, border: '1px solid var(--line)', fontSize: 13 }}>
           <Upload size={13} /> Attach File
           <input type="file" hidden accept=".pdf,.jpg,.jpeg,.png,.webp,.txt,.doc,.docx" onChange={e => void uploadAttachment(hw.id, e)} />
          </label>
         )}
         {canManage && (
          <button className="icon-button danger" aria-label="Delete homework" onClick={() => void api(`/homework/${hw.id}`, 'DELETE').then(load)}><Trash2 size={15} /></button>
         )}
        </div>
       </div>
       {hw.description && <p style={{ marginBottom: 12 }}>{hw.description}</p>}

       {hw.attachments.length > 0 && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
         {hw.attachments.map(att => (
          <div key={att.id} className="badge" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 10px' }}>
           <Paperclip size={12} />
           <a href={`/api/homework/${hw.id}/attachments/${att.id}/download`} style={{ color: 'inherit', textDecoration: 'underline' }}>
            {att.fileName} ({formatFileSize(att.fileSize)})
           </a>
           <Download size={12} />
           {canManage && <button type="button" onClick={() => void api(`/homework/${hw.id}/attachments/${att.id}`, 'DELETE').then(load)} style={{ border: 'none', background: 'none', cursor: 'pointer', color: '#b42318', padding: 0 }}>×</button>}
          </div>
         ))}
        </div>
       )}

       {!canManage && (
        <div style={{ borderTop: '1px solid var(--line)', paddingTop: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
         {hw.mySubmission ? (
          <div>
           <span className={'badge ' + (hw.mySubmission.status === 'Evaluated' ? 'paid' : hw.mySubmission.status === 'Late' || hw.mySubmission.status === 'Resubmit' ? 'absent' : 'active')}>{hw.mySubmission.status}</span>
           {hw.mySubmission.marksObtained !== null && <b style={{ marginLeft: 10 }}>Marks: {hw.mySubmission.marksObtained} / {hw.maxMarks}</b>}
           {hw.mySubmission.feedback && <div className="acad-sub-note">Teacher feedback: {hw.mySubmission.feedback}</div>}
          </div>
         ) : <span className="muted">Not submitted yet</span>}
         {isStudent && hw.status === 'Active' && (
          <button className="primary" onClick={() => { setSubmittingId(hw.id); setSubText(hw.mySubmission?.submissionText || ''); }}>
           <Send size={14} /> {hw.mySubmission ? 'Update Submission' : 'Submit Homework'}
          </button>
         )}
        </div>
       )}

       {isStudent && submittingId === hw.id && (
        <form className="acad-form" style={{ marginTop: 12, marginBottom: 0 }} onSubmit={e => void submitStudentHomework(e)}>
         <label>Your Answer / Notes<textarea placeholder="Write your solution or submission notes…" value={subText} onChange={e => setSubText(e.target.value)} /></label>
         <label>Attach File (PDF, Image, TXT, DOC, DOCX · max 5 MB)<input type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,.txt,.doc,.docx" onChange={e => setSubFile(e.target.files?.[0] || null)} /></label>
         <div style={{ display: 'flex', gap: 8 }}>
          <button className="primary" disabled={busy}><Send size={14} /> Submit</button>
          <button type="button" className="secondary" onClick={() => { setSubmittingId(''); setSubFile(null); }}>Cancel</button>
         </div>
        </form>
       )}
      </section>
     );
    })}
    {!items.length && <section className="panel"><div className="empty">No homework or assignments found.</div></section>}
   </div>
  </>
 );
}
