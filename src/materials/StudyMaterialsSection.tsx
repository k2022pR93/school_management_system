import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { BookOpen, Download, ExternalLink, Plus, Trash2 } from 'lucide-react';
import type { Database, User } from '../../shared/model';
import { formatFileSize } from '../../shared/homework';
import { api } from '../api';
import { className } from '../Dashboard';
import '../academic/academic.css';

const MATERIAL_TYPES = ['Notes', 'Worksheet', 'Syllabus', 'Reference', 'Video Link', 'Question Bank', 'Other'] as const;

interface StudyMaterialRow {
 id: string; title: string; description: string; classId: string | null; subject: string;
 materialType: string; externalUrl: string; fileName: string; mimeType: string;
 fileSize: number; uploadedBy: string; createdAt: string;
}

function readBase64(file: File): Promise<string> {
 return new Promise((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(String(r.result || ''));
  r.onerror = () => reject(new Error('Failed to read file.'));
  r.readAsDataURL(file);
 });
}

export function StudyMaterialsSection({ db, user }: { db: Database; user: User }) {
 const canManage = user.role === 'admin' || user.role === 'teacher';
 const [materials, setMaterials] = useState<StudyMaterialRow[]>([]);
 const [classFilter, setClassFilter] = useState('');
 const [subjectFilter, setSubjectFilter] = useState('');
 const [error, setError] = useState('');
 const [msg, setMsg] = useState('');
 const [busy, setBusy] = useState(false);

 const [form, setForm] = useState({
  title: '', description: '', classId: '', subject: '', materialType: 'Notes', externalUrl: ''
 });
 const [file, setFile] = useState<File | null>(null);

 const load = useCallback(async () => {
  setError('');
  try {
   const params = new URLSearchParams();
   if (classFilter) params.set('classId', classFilter);
   if (subjectFilter) params.set('subject', subjectFilter);
   const qs = params.toString();
   const res = await api<{ materials: StudyMaterialRow[] }>(`/materials${qs ? '?' + qs : ''}`);
   setMaterials(Array.isArray(res?.materials) ? res.materials : []);
  } catch (e) { setError((e as Error).message); }
 }, [classFilter, subjectFilter]);

 useEffect(() => { void load(); }, [load]);

 async function submit(e: FormEvent) {
  e.preventDefault(); setBusy(true); setError(''); setMsg('');
  try {
   let payload: Record<string, unknown> = { ...form, classId: form.classId || null };
   if (file) {
    if (file.size > 5 * 1024 * 1024) throw new Error('File must be 5 MB or smaller.');
    payload = { ...payload, fileName: file.name, mimeType: file.type || 'application/octet-stream', contentBase64: await readBase64(file) };
   }
   await api('/materials', 'POST', payload);
   setMsg(`Uploaded "${form.title}".`);
   setForm({ title: '', description: '', classId: '', subject: '', materialType: 'Notes', externalUrl: '' });
   setFile(null);
   await load();
  } catch (err) { setError((err as Error).message); }
  finally { setBusy(false); }
 }

 const allSubjects = Array.from(new Set(materials.map(m => m.subject))).sort();

 return (
  <>
   <div className="page-heading">
    <div>
     <h1>Study Materials</h1>
     <p>{canManage ? 'Upload class-wise notes, worksheets, syllabus PDFs, and reference links for students.' : 'Download class notes, worksheets, question banks, and study resources.'}</p>
    </div>
   </div>
   {error && <div className="error" style={{ marginBottom: 14 }}>{error}</div>}
   {msg && <div className="stu-notice">{msg}</div>}

   {canManage && (
    <section className="panel" style={{ marginBottom: 16 }}>
     <div className="acad-card-head"><h2><BookOpen size={16} style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />Upload Study Material</h2></div>
     <form className="acad-form" onSubmit={e => void submit(e)}>
      <div className="acad-grid cols-3">
       <label>Title *<input required placeholder="e.g. Quadratic Equations Notes" value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))} /></label>
       <label>Subject *<input required placeholder="e.g. Mathematics" value={form.subject} onChange={e => setForm(f => ({ ...f, subject: e.target.value }))} /></label>
       <label>Type<select value={form.materialType} onChange={e => setForm(f => ({ ...f, materialType: e.target.value }))}>{MATERIAL_TYPES.map(t => <option key={t}>{t}</option>)}</select></label>
       <label>Class (blank = All)<select value={form.classId} onChange={e => setForm(f => ({ ...f, classId: e.target.value }))}><option value="">All Classes</option>{db.classes.map(c => <option key={c.id} value={c.id}>{className(db, c.id)}</option>)}</select></label>
       <label>File Attachment (PDF/Image/TXT/DOCX, max 5 MB)<input type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,.txt,.doc,.docx" onChange={(e: ChangeEvent<HTMLInputElement>) => setFile(e.target.files?.[0] || null)} /></label>
       <label>External Resource URL (optional)<input type="url" placeholder="https://…" value={form.externalUrl} onChange={e => setForm(f => ({ ...f, externalUrl: e.target.value }))} /></label>
       <label className="span-all">Description<input placeholder="Summary of chapters or topics covered" value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} /></label>
      </div>
      <button className="primary" style={{ alignSelf: 'flex-start' }} disabled={busy}><Plus size={14} /> Save Material</button>
     </form>
    </section>
   )}

   <section className="panel" style={{ marginBottom: 16 }}>
    <div className="acad-grid cols-2">
     {canManage && <label>Filter Class<select value={classFilter} onChange={e => setClassFilter(e.target.value)}><option value="">All Classes</option>{db.classes.map(c => <option key={c.id} value={c.id}>{className(db, c.id)}</option>)}</select></label>}
     <label>Filter Subject<select value={subjectFilter} onChange={e => setSubjectFilter(e.target.value)}><option value="">All Subjects</option>{allSubjects.map(s => <option key={s}>{s}</option>)}</select></label>
    </div>
   </section>

   <section className="panel table-panel">
    <div className="table-scroll">
     <table>
      <thead><tr><th>Title</th><th>Subject</th><th>Type</th><th>Class</th><th>Resource</th>{canManage && <th>Actions</th>}</tr></thead>
      <tbody>{materials.map(m => (
       <tr key={m.id}>
        <td><b>{m.title}</b>{m.description ? <div className="acad-sub-note">{m.description}</div> : null}</td>
        <td>{m.subject}</td>
        <td><span className="badge">{m.materialType}</span></td>
        <td>{m.classId ? className(db, m.classId) : 'All Classes'}</td>
        <td>
         <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {m.fileName && <a href={`/api/materials/${m.id}/download`} className="badge" style={{ display: 'inline-flex', gap: 5, alignItems: 'center', textDecoration: 'underline' }}><Download size={12} /> {m.fileName} ({formatFileSize(m.fileSize)})</a>}
          {m.externalUrl && <a href={m.externalUrl} target="_blank" rel="noreferrer" className="badge" style={{ display: 'inline-flex', gap: 5, alignItems: 'center', textDecoration: 'underline' }}><ExternalLink size={12} /> Open Link</a>}
          {!m.fileName && !m.externalUrl && <span className="muted">—</span>}
         </div>
        </td>
        {canManage && <td><button className="icon-button danger" aria-label="Delete material" onClick={() => void api(`/materials/${m.id}`, 'DELETE').then(load)}><Trash2 size={14} /></button></td>}
       </tr>
      ))}</tbody>
     </table>
     {!materials.length && <div className="empty">No study materials available yet.</div>}
    </div>
   </section>
  </>
 );
}
