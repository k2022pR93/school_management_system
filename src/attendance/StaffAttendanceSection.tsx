import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { UserCheck } from 'lucide-react';
import { dateKey, type Database } from '../../shared/model';
import { STAFF_ATTENDANCE_STATUSES, type StaffAttendanceRow } from '../../shared/staff';
import { api } from '../api';
import '../academic/academic.css';

export function StaffAttendanceSection({ db }: { db: Database }) {
 const [date, setDate] = useState(dateKey());
 const [staffTypeFilter, setStaffTypeFilter] = useState<'All' | 'Teaching' | 'Non-Teaching'>('All');
 const [records, setRecords] = useState<StaffAttendanceRow[]>([]);
 const [draft, setDraft] = useState<Record<string, { status: string; notes: string }>>({});
 const [busy, setBusy] = useState(false);
 const [msg, setMsg] = useState('');
 const [error, setError] = useState('');

 const load = useCallback(async () => {
  setError('');
  try {
   const res = await api<{ records: StaffAttendanceRow[] }>(`/teachers/attendance?date=${date}`);
   setRecords(res.records);
   setDraft({});
  } catch (e) { setError((e as Error).message); }
 }, [date]);

 useEffect(() => { void load(); }, [load]);

 const savedMap = new Map(records.map(r => [r.teacherId, r]));
 const statusOf = (id: string) => draft[id]?.status ?? savedMap.get(id)?.status ?? '';
 const notesOf = (id: string) => draft[id]?.notes ?? savedMap.get(id)?.notes ?? '';

 const staff = db.teachers.filter(t => {
  if ((t.status || 'Active') === 'Inactive') return false;
  if (staffTypeFilter === 'All') return true;
  return (t.staffType || 'Teaching') === staffTypeFilter;
 });
 const marked = staff.filter(t => statusOf(t.id)).length;

 async function save(e: FormEvent) {
  e.preventDefault();
  const marks = staff.filter(t => statusOf(t.id)).map(t => ({
   teacherId: t.id,
   status: statusOf(t.id),
   notes: notesOf(t.id)
  }));
  if (!marks.length) return;
  setBusy(true); setError(''); setMsg('');
  try {
   await api('/teachers/attendance/batch', 'POST', { date, marks });
   setMsg(`Saved attendance for ${marks.length} staff member(s).`);
   await load();
  } catch (err) { setError((err as Error).message); }
  finally { setBusy(false); }
 }

 return (
  <>
   <div className="page-heading">
    <div><h1>Teacher &amp; Staff Attendance</h1><p>Daily and bulk attendance for teaching and non-teaching staff.</p></div>
   </div>
   <section className="panel table-panel">
    <form onSubmit={e => void save(e)}>
     <div className="acad-form" style={{ borderBottom: '1px solid var(--line)' }}>
      <div className="acad-grid cols-3">
       <label>Date<input type="date" required value={date} onChange={e => { setDate(e.target.value); setMsg(''); }} /></label>
       <label>Staff Category
        <select value={staffTypeFilter} onChange={e => setStaffTypeFilter(e.target.value as 'All' | 'Teaching' | 'Non-Teaching')}>
         <option value="All">All Staff ({db.teachers.filter(t => (t.status || 'Active') !== 'Inactive').length})</option>
         <option value="Teaching">Teachers Only</option>
         <option value="Non-Teaching">Non-Teaching Staff Only</option>
        </select>
       </label>
       <div style={{ display: 'flex', alignItems: 'flex-end', gap: 6, flexWrap: 'wrap' }}>
        {(['Present', 'Absent', 'Late', 'Half Day', 'On Leave'] as const).map(st => (
         <button key={st} type="button" className="secondary" disabled={!staff.length || busy}
          onClick={() => setDraft(d => ({ ...d, ...Object.fromEntries(staff.map(t => [t.id, { status: st, notes: notesOf(t.id) }])) }))}>
          {st === 'Present' ? 'All Present' : st}
         </button>
        ))}
       </div>
      </div>
     </div>
     {error && <div className="error" style={{ margin: '12px 20px' }} role="alert">{error}</div>}
     {msg && <div className="stu-notice" style={{ margin: '12px 20px' }}>{msg}</div>}
     <div className="table-scroll">
      <table>
       <thead><tr><th>Staff Member</th><th>Employee ID</th><th>Category</th><th>Status</th><th>Notes</th></tr></thead>
       <tbody>
        {staff.map(t => (
         <tr key={t.id}>
          <td><b>{t.name}</b><div className="acad-sub-note">{t.designation || 'Teacher'}</div></td>
          <td className="mono">{t.employeeId || '—'}</td>
          <td><span className="badge">{t.staffType || 'Teaching'}</span></td>
          <td>
           <select aria-label={'Attendance for ' + t.name} value={statusOf(t.id)}
            onChange={e => setDraft(d => ({ ...d, [t.id]: { status: e.target.value, notes: notesOf(t.id) } }))}>
            <option value="">Select status</option>
            {STAFF_ATTENDANCE_STATUSES.map(s => <option key={s}>{s}</option>)}
           </select>
          </td>
          <td>
           <input placeholder="Optional note" value={notesOf(t.id)}
            onChange={e => setDraft(d => ({ ...d, [t.id]: { status: statusOf(t.id), notes: e.target.value } }))} />
          </td>
         </tr>
        ))}
       </tbody>
      </table>
      {!staff.length && <div className="empty">No active staff members found in this category.</div>}
     </div>
     <div className="attendance-footer">
      <span className="muted"><UserCheck size={14} style={{ verticalAlign: 'text-bottom', marginRight: 4 }} />{marked} of {staff.length} marked</span>
      <button className="primary" disabled={busy || !marked}>{busy ? 'Saving…' : 'Save Staff Attendance'}</button>
     </div>
    </form>
   </section>
  </>
 );
}
