import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { AlertTriangle, Clock, Download, Settings } from 'lucide-react';
import type { LibraryIssueRow, LibrarySettings } from '../../shared/library';
import { api } from '../api';
import { displayDate } from '../Dashboard';
import { exportLibraryIssuesCsv } from './libraryExport';
import '../academic/academic.css';

type Tab = 'overdue' | 'lost' | 'settings';

export function LibraryReportsSection() {
 const [tab, setTab] = useState<Tab>('overdue');
 const [issues, setIssues] = useState<LibraryIssueRow[]>([]);
 const [settings, setSettings] = useState<LibrarySettings>({ id: 'default', finePerDay: 5, studentLoanDays: 14, teacherLoanDays: 30, studentMaxBooks: 3, teacherMaxBooks: 5 });
 const [error, setError] = useState('');
 const [msg, setMsg] = useState('');

 const load = useCallback(async () => {
  setError('');
  try {
   const res = await api<{ issues: LibraryIssueRow[]; settings: LibrarySettings }>('/library/issues');
   setIssues(res.issues); setSettings(res.settings);
  } catch (e) { setError((e as Error).message); }
 }, []);

 useEffect(() => { void load(); }, [load]);

 const overdueRows = issues.filter(i => i.status === 'Issued' && (i.daysOverdue || 0) > 0);
 const lostDamagedRows = issues.filter(i => i.status === 'Lost' || i.status === 'Damaged');
 const unpaidFinesTotal = issues.filter(i => !i.finePaid).reduce((n, i) => n + (i.computedFine || i.fineAmount || 0), 0);

 async function saveSettings(e: FormEvent) {
  e.preventDefault(); setError(''); setMsg('');
  try {
   const res = await api<{ settings: LibrarySettings }>('/library/settings', 'PUT', settings);
   setSettings(res.settings);
   setMsg('Library policy settings saved.');
   await load();
  } catch (err) { setError((err as Error).message); }
 }

 return (
  <>
   <div className="page-heading">
    <div><h1>Library Reports &amp; Fines</h1><p>Track overdue books, unpaid fines, lost/damaged inventory reports, and borrowing rules.</p></div>
   </div>
   <div className="acad-tabs" role="tablist">
    <button className={tab === 'overdue' ? 'active' : ''} onClick={() => setTab('overdue')}><Clock size={15} /> Overdue &amp; Fines ({overdueRows.length})</button>
    <button className={tab === 'lost' ? 'active' : ''} onClick={() => setTab('lost')}><AlertTriangle size={15} /> Lost / Damaged ({lostDamagedRows.length})</button>
    <button className={tab === 'settings' ? 'active' : ''} onClick={() => setTab('settings')}><Settings size={15} /> Policy Settings</button>
   </div>
   {error && <div className="error" style={{ marginBottom: 14 }} role="alert">{error}</div>}
   {msg && <div className="stu-notice">{msg}</div>}

   {tab === 'overdue' && (
    <section className="panel table-panel">
     <div className="acad-card-head">
      <div><h2>Overdue Books &amp; Pending Fines</h2><p className="acad-sub-note">Total unpaid fines across ledger: <b>{unpaidFinesTotal.toFixed(2)}</b></p></div>
      <button className="secondary" disabled={!overdueRows.length} onClick={() => exportLibraryIssuesCsv('library-overdue.csv', overdueRows)}><Download size={14} /> Export CSV</button>
     </div>
     <div className="table-scroll">
      <table>
       <thead><tr><th>Book</th><th>Member</th><th>Due Date</th><th>Days Overdue</th><th>Calculated Fine</th></tr></thead>
       <tbody>
        {overdueRows.map(i => (
         <tr key={i.id}>
          <td><b>{i.bookTitle}</b><div className="acad-sub-note mono">{i.bookIsbn}</div></td>
          <td><b>{i.memberName}</b><div className="acad-sub-note">{i.memberType} · {i.cardNo || 'No card'}</div></td>
          <td>{displayDate(i.dueDate)}</td>
          <td><span className="badge absent">{i.daysOverdue}d overdue</span></td>
          <td><b>{i.computedFine}</b></td>
         </tr>
        ))}
       </tbody>
      </table>
      {!overdueRows.length && <div className="empty">No overdue books right now.</div>}
     </div>
    </section>
   )}

   {tab === 'lost' && (
    <section className="panel table-panel">
     <div className="acad-card-head">
      <h2>Lost &amp; Damaged Books Report</h2>
      <button className="secondary" disabled={!lostDamagedRows.length} onClick={() => exportLibraryIssuesCsv('library-lost-damaged.csv', lostDamagedRows)}><Download size={14} /> Export CSV</button>
     </div>
     <div className="table-scroll">
      <table>
       <thead><tr><th>Book</th><th>ISBN</th><th>Member</th><th>Reported Date</th><th>Status</th><th>Charge</th><th>Paid</th><th>Notes</th></tr></thead>
       <tbody>
        {lostDamagedRows.map(i => (
         <tr key={i.id}>
          <td><b>{i.bookTitle}</b></td>
          <td className="mono">{i.bookIsbn || '—'}</td>
          <td>{i.memberName} ({i.memberType})</td>
          <td>{i.returnDate ? displayDate(i.returnDate) : '—'}</td>
          <td><span className="badge absent">{i.status}</span></td>
          <td><b>{i.damageCharge || i.fineAmount}</b></td>
          <td><span className={'badge ' + (i.finePaid ? 'paid' : 'pending')}>{i.finePaid ? 'Paid' : 'Unpaid'}</span></td>
          <td>{i.notes || '—'}</td>
         </tr>
        ))}
       </tbody>
      </table>
      {!lostDamagedRows.length && <div className="empty">No lost or damaged book reports found.</div>}
     </div>
    </section>
   )}

   {tab === 'settings' && (
    <section className="panel">
     <div className="acad-card-head"><h2>Library Policy &amp; Fine Rules</h2></div>
     <form className="acad-form" onSubmit={e => void saveSettings(e)}>
      <div className="acad-grid cols-3">
       <label>Fine Per Overdue Day<input type="number" min="0" step="0.5" value={settings.finePerDay} onChange={e => setSettings(s => ({ ...s, finePerDay: Number(e.target.value) }))} /></label>
       <label>Student Loan Days<input type="number" min="1" value={settings.studentLoanDays} onChange={e => setSettings(s => ({ ...s, studentLoanDays: Number(e.target.value) }))} /></label>
       <label>Teacher Loan Days<input type="number" min="1" value={settings.teacherLoanDays} onChange={e => setSettings(s => ({ ...s, teacherLoanDays: Number(e.target.value) }))} /></label>
       <label>Student Max Books<input type="number" min="1" value={settings.studentMaxBooks} onChange={e => setSettings(s => ({ ...s, studentMaxBooks: Number(e.target.value) }))} /></label>
       <label>Teacher Max Books<input type="number" min="1" value={settings.teacherMaxBooks} onChange={e => setSettings(s => ({ ...s, teacherMaxBooks: Number(e.target.value) }))} /></label>
      </div>
      <button className="primary" style={{ alignSelf: 'flex-start' }}>Save Library Settings</button>
     </form>
    </section>
   )}
  </>
 );
}
