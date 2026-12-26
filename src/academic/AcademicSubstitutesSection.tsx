import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { dateKey, type Database } from '../../shared/model';
import { SUBSTITUTE_STATUSES, type SubstituteRow } from '../../shared/academic';
import { api } from '../api';
import { className, displayDate } from '../Dashboard';
import './academic.css';

export function AcademicSubstitutesSection({ db }: { db: Database }) {
 const [rows, setRows] = useState<SubstituteRow[]>([]);
 const [filterDate, setFilterDate] = useState('');
 const [warning, setWarning] = useState('');
 const [error, setError] = useState('');
 const [busy, setBusy] = useState(false);

 const [form, setForm] = useState({
  date: dateKey(),
  classId: db.classes[0]?.id || '',
  subject: '',
  periodTime: '09:00',
  originalTeacherId: '',
  substituteTeacherId: '',
  reason: ''
 });

 const load = useCallback(async () => {
  setError('');
  try {
   const res = await api<{ substitutes: SubstituteRow[] }>('/academic/substitutes' + (filterDate ? `?date=${filterDate}` : ''));
   setRows(res.substitutes);
  } catch (err) { setError((err as Error).message); }
 }, [filterDate]);

 useEffect(() => { void load(); }, [load]);

 async function submit(e: FormEvent) {
  e.preventDefault();
  setBusy(true); setError(''); setWarning('');
  try {
   const res = await api<{ substitute: SubstituteRow; warning?: string }>('/academic/substitutes', 'POST', {
    ...form,
    originalTeacherId: form.originalTeacherId || undefined
   });
   if (res.warning) setWarning(res.warning);
   setForm(f => ({ ...f, subject: '', reason: '', substituteTeacherId: '' }));
   await load();
  } catch (err) { setError((err as Error).message); }
  finally { setBusy(false); }
 }

 async function updateStatus(id: string, status: string) {
  try { await api(`/academic/substitutes/${id}/status`, 'PATCH', { status }); await load(); }
  catch (err) { setError((err as Error).message); }
 }

 async function remove(id: string) {
  try { await api(`/academic/substitutes/${id}`, 'DELETE'); await load(); }
  catch (err) { setError((err as Error).message); }
 }

 const tName = (id: string | null) => id ? db.teachers.find(t => t.id === id)?.name || 'Teacher' : '—';

 return (
  <>
   <div className="page-heading">
    <div><h1>Substitute Teacher Assignment</h1></div>
    <input className="tch-table-input" type="date" aria-label="Filter by date" value={filterDate} onChange={e => setFilterDate(e.target.value)} />
   </div>

   {error && <div className="error" style={{ marginBottom: 14 }} role="alert">{error}</div>}
   {warning && <div className="acad-warning" role="status">{warning}</div>}

   <section className="panel">
    <div className="acad-card-head"><h2>Assign Substitute Period</h2><span className="muted">Automatically checks clashes against regular timetable</span></div>
    <form className="acad-form" onSubmit={e => void submit(e)}>
     <div className="acad-grid cols-4">
      <label>Date *<input type="date" required value={form.date} onChange={e => setForm(f => ({ ...f, date: e.target.value }))} /></label>
      <label>Period Time *<input type="time" required value={form.periodTime} onChange={e => setForm(f => ({ ...f, periodTime: e.target.value }))} /></label>
      <label>Class *<select required value={form.classId} onChange={e => setForm(f => ({ ...f, classId: e.target.value }))}>{db.classes.map(c => <option key={c.id} value={c.id}>{className(db, c.id)}</option>)}</select></label>
      <label>Subject *<input required placeholder="e.g. English" value={form.subject} onChange={e => setForm(f => ({ ...f, subject: e.target.value }))} /></label>
      <label>Original Teacher<select value={form.originalTeacherId} onChange={e => setForm(f => ({ ...f, originalTeacherId: e.target.value }))}><option value="">Select (optional)</option>{db.teachers.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
      <label>Substitute Teacher *<select required value={form.substituteTeacherId} onChange={e => setForm(f => ({ ...f, substituteTeacherId: e.target.value }))}><option value="">Select substitute</option>{db.teachers.map(t => <option key={t.id} value={t.id}>{t.name} ({t.subject})</option>)}</select></label>
      <label className="span-2">Reason<input placeholder="e.g. Teacher on approved leave" value={form.reason} onChange={e => setForm(f => ({ ...f, reason: e.target.value }))} /></label>
     </div>
     <button className="primary" style={{ alignSelf: 'flex-start' }} disabled={busy}><Plus size={15} /> Assign Substitute</button>
    </form>

    <div className="table-scroll">
     <table>
      <thead><tr><th>Date &amp; Time</th><th>Class &amp; Subject</th><th>Original Teacher</th><th>Substitute</th><th>Reason</th><th>Status</th><th></th></tr></thead>
      <tbody>{rows.map(r => (
       <tr key={r.id}>
        <td><b>{displayDate(r.date)}</b><span className="acad-sub-note mono">{r.periodTime}</span></td>
        <td>{className(db, r.classId)}<span className="acad-sub-note">{r.subject}</span></td>
        <td>{tName(r.originalTeacherId)}</td>
        <td><b>{tName(r.substituteTeacherId)}</b></td>
        <td>{r.reason || '—'}</td>
        <td>
         <select className="tch-table-select" value={r.status} onChange={e => void updateStatus(r.id, e.target.value)}>
          {SUBSTITUTE_STATUSES.map(st => <option key={st}>{st}</option>)}
         </select>
        </td>
        <td><button className="icon-button danger" aria-label="Delete substitute" onClick={() => void remove(r.id)}><Trash2 size={15} /></button></td>
       </tr>
      ))}</tbody>
     </table>
     {!rows.length && <div className="empty">No substitute assignments found.</div>}
    </div>
   </section>
  </>
 );
}
