import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { AlertTriangle, BookUp2, Check, RefreshCw, RotateCcw } from 'lucide-react';
import { dateKey, type Database } from '../../shared/model';
import type { LibraryBookRow, LibraryIssueRow, LibrarySettings } from '../../shared/library';
import { api } from '../api';
import { displayDate } from '../Dashboard';
import '../academic/academic.css';

export function LibraryCirculationSection({ db }: { db: Database }) {
 const [books, setBooks] = useState<LibraryBookRow[]>([]);
 const [issues, setIssues] = useState<LibraryIssueRow[]>([]);
 const [settings, setSettings] = useState<LibrarySettings>({ id: 'default', finePerDay: 5, studentLoanDays: 14, teacherLoanDays: 30, studentMaxBooks: 3, teacherMaxBooks: 5 });
 const [statusFilter, setStatusFilter] = useState('');
 const [error, setError] = useState('');
 const [msg, setMsg] = useState('');
 const [busy, setBusy] = useState(false);

 const [form, setForm] = useState({
  bookId: '', memberType: 'student' as 'student' | 'teacher', memberId: '',
  issueDate: dateKey(), dueDate: '', notes: ''
 });

 const load = useCallback(async () => {
  setError('');
  try {
   const qs = statusFilter ? `?status=${encodeURIComponent(statusFilter)}` : '';
   const [bRes, iRes] = await Promise.all([
    api<{ books: LibraryBookRow[] }>('/library/books?available=true'),
    api<{ issues: LibraryIssueRow[]; settings: LibrarySettings }>(`/library/issues${qs}`)
   ]);
   setBooks(bRes.books); setIssues(iRes.issues); setSettings(iRes.settings);
  } catch (e) { setError((e as Error).message); }
 }, [statusFilter]);

 useEffect(() => { void load(); }, [load]);

 async function issueBook(e: FormEvent) {
  e.preventDefault(); setBusy(true); setError(''); setMsg('');
  try {
   await api('/library/issues', 'POST', { ...form, dueDate: form.dueDate || undefined });
   setMsg('Book issued successfully.');
   setForm(f => ({ ...f, bookId: '', memberId: '', dueDate: '', notes: '' }));
   await load();
  } catch (err) { setError((err as Error).message); }
  finally { setBusy(false); }
 }

 async function returnBook(iss: LibraryIssueRow) {
  setBusy(true); setError(''); setMsg('');
  try {
   const res = await api<{ calculatedFine: number }>(`/library/issues/${iss.id}/return`, 'POST', {
    returnDate: dateKey(), finePaid: (iss.computedFine || 0) === 0
   });
   setMsg(res.calculatedFine > 0 ? `Book returned. Overdue fine calculated: ${res.calculatedFine}.` : 'Book returned on time.');
   await load();
  } catch (err) { setError((err as Error).message); }
  finally { setBusy(false); }
 }

 async function renewBook(iss: LibraryIssueRow) {
  const d = new Date(iss.dueDate + 'T12:00:00');
  d.setDate(d.getDate() + 7);
  const nextDue = dateKey(d);
  setBusy(true); setError(''); setMsg('');
  try {
   await api(`/library/issues/${iss.id}/renew`, 'POST', { dueDate: nextDue });
   setMsg(`Renewed "${iss.bookTitle}" until ${displayDate(nextDue)}.`);
   await load();
  } catch (err) { setError((err as Error).message); }
  finally { setBusy(false); }
 }

 async function markLostOrDamaged(iss: LibraryIssueRow, status: 'Lost' | 'Damaged') {
  const chargeText = window.prompt(`Enter ${status.toLowerCase()} replacement/repair charge:`, '0');
  if (chargeText === null) return;
  const charge = Number(chargeText) || 0;
  setBusy(true); setError(''); setMsg('');
  try {
   await api(`/library/issues/${iss.id}/mark-condition`, 'POST', { status, damageCharge: charge, notes: `Reported ${status}` });
   setMsg(`Marked "${iss.bookTitle}" as ${status}. Copy remains deducted from available stock.`);
   await load();
  } catch (err) { setError((err as Error).message); }
  finally { setBusy(false); }
 }

 return (
  <>
   <div className="page-heading">
    <div><h1>Issue &amp; Return Books</h1><p>Issue available books, manage due dates, renew loans, collect overdue fines, and report lost/damaged copies.</p></div>
   </div>
   {error && <div className="error" style={{ marginBottom: 14 }} role="alert">{error}</div>}
   {msg && <div className="stu-notice">{msg}</div>}

   <section className="panel" style={{ marginBottom: 16 }}>
    <div className="acad-card-head">
     <h2><BookUp2 size={16} style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />Issue Book</h2>
     <span className="badge active">Fine rate: {settings.finePerDay}/day · Default loan: {settings.studentLoanDays}d (Student) / {settings.teacherLoanDays}d (Teacher)</span>
    </div>
    <form className="acad-form" onSubmit={e => void issueBook(e)}>
     <div className="acad-grid cols-3">
      <label className="span-2">Available Book *
       <select required value={form.bookId} onChange={e => setForm(f => ({ ...f, bookId: e.target.value }))}>
        <option value="">Select available book</option>
        {books.map(b => <option key={b.id} value={b.id}>{b.title} — {b.author} ({b.availableCopies} avail{b.isbn ? ` · ${b.isbn}` : ''})</option>)}
       </select>
      </label>
      <label>Member Type
       <select value={form.memberType} onChange={e => setForm(f => ({ ...f, memberType: e.target.value as 'student' | 'teacher', memberId: '' }))}>
        <option value="student">Student</option>
        <option value="teacher">Teacher</option>
       </select>
      </label>
      <label>{form.memberType === 'student' ? 'Student *' : 'Teacher *'}
       <select required value={form.memberId} onChange={e => setForm(f => ({ ...f, memberId: e.target.value }))}>
        <option value="">Select {form.memberType}</option>
        {form.memberType === 'student'
         ? db.students.map(s => <option key={s.id} value={s.id}>{s.name} ({s.admissionNo || s.email})</option>)
         : db.teachers.map(t => <option key={t.id} value={t.id}>{t.name} ({t.employeeId || t.email})</option>)}
       </select>
      </label>
      <label>Issue Date *<input type="date" required value={form.issueDate} onChange={e => setForm(f => ({ ...f, issueDate: e.target.value }))} /></label>
      <label>Due Date (blank = auto)<input type="date" value={form.dueDate} onChange={e => setForm(f => ({ ...f, dueDate: e.target.value }))} /></label>
      <label className="span-all">Notes<input placeholder="Optional remarks" value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} /></label>
     </div>
     <button className="primary" style={{ alignSelf: 'flex-start' }} disabled={busy}><BookUp2 size={14} /> Issue Book</button>
    </form>
   </section>

   <section className="panel table-panel">
    <div className="acad-card-head">
     <h2>Circulation Ledger ({issues.length})</h2>
     <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} style={{ maxWidth: 180 }}>
      <option value="">All Statuses</option>
      <option value="Issued">Issued</option>
      <option value="Returned">Returned</option>
      <option value="Lost">Lost</option>
      <option value="Damaged">Damaged</option>
     </select>
    </div>
    <div className="table-scroll">
     <table>
      <thead><tr><th>Book</th><th>Member</th><th>Issued / Due</th><th>Returned</th><th>Status</th><th>Fine / Charge</th><th>Actions</th></tr></thead>
      <tbody>
       {issues.map(i => (
        <tr key={i.id}>
         <td><b>{i.bookTitle}</b><div className="acad-sub-note mono">{i.bookIsbn}</div></td>
         <td><b>{i.memberName}</b><div className="acad-sub-note">{i.memberType}{i.cardNo ? ` · ${i.cardNo}` : ''}</div></td>
         <td>{displayDate(i.issueDate)}<div className="acad-sub-note">Due: <b style={{ color: (i.daysOverdue || 0) > 0 ? '#b42318' : undefined }}>{displayDate(i.dueDate)}</b></div></td>
         <td>{i.returnDate ? displayDate(i.returnDate) : '—'}</td>
         <td>
          <span className={'badge ' + (i.status === 'Returned' ? 'paid' : i.status === 'Lost' || i.status === 'Damaged' || (i.daysOverdue || 0) > 0 ? 'absent' : 'active')}>
           {(i.daysOverdue || 0) > 0 ? `Overdue (${i.daysOverdue}d)` : i.status}
          </span>
         </td>
         <td>
          {(i.computedFine || 0) > 0 ? (
           <div><b>{i.computedFine}</b> <span className={'badge ' + (i.finePaid ? 'paid' : 'pending')}>{i.finePaid ? 'Paid' : 'Unpaid'}</span></div>
          ) : '—'}
         </td>
         <td>
          <div className="actions">
           {i.status === 'Issued' && (
            <>
             <button className="secondary" disabled={busy} onClick={() => void returnBook(i)} title="Return book"><RotateCcw size={13} /> Return</button>
             <button className="icon-button" disabled={busy} onClick={() => void renewBook(i)} aria-label="Renew +7 days" title="Renew +7 days"><RefreshCw size={14} /></button>
             <button className="icon-button danger" disabled={busy} onClick={() => void markLostOrDamaged(i, 'Lost')} aria-label="Mark Lost" title="Mark Lost"><AlertTriangle size={14} /></button>
             <button className="secondary" disabled={busy} onClick={() => void markLostOrDamaged(i, 'Damaged')} title="Mark Damaged">Damaged</button>
            </>
           )}
           {i.status !== 'Issued' && i.fineAmount > 0 && !i.finePaid && (
            <button className="secondary" disabled={busy} onClick={() => void api(`/library/issues/${i.id}/fine-paid`, 'PATCH', { finePaid: true }).then(load)}><Check size={13} /> Mark Paid</button>
           )}
          </div>
         </td>
        </tr>
       ))}
      </tbody>
     </table>
     {!issues.length && <div className="empty">No book circulation records found.</div>}
    </div>
   </section>
  </>
 );
}
