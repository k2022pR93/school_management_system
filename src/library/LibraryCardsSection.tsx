import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { CreditCard, Plus, QrCode, Trash2 } from 'lucide-react';
import { dateKey, type Database } from '../../shared/model';
import type { LibraryCardRow } from '../../shared/library';
import { qrToSvgMarkup } from '../../shared/qr';
import { api } from '../api';
import { displayDate } from '../Dashboard';
import '../academic/academic.css';

export function LibraryCardsSection({ db }: { db: Database }) {
 const [cards, setCards] = useState<LibraryCardRow[]>([]);
 const [filterType, setFilterType] = useState('');
 const [previewCard, setPreviewCard] = useState<LibraryCardRow | null>(null);
 const [error, setError] = useState('');
 const [msg, setMsg] = useState('');
 const [busy, setBusy] = useState(false);

 const [form, setForm] = useState({
  memberType: 'student' as 'student' | 'teacher',
  memberId: '', maxBooks: '3', issuedDate: dateKey(), expiryDate: ''
 });

 const load = useCallback(async () => {
  setError('');
  try {
   const qs = filterType ? `?memberType=${encodeURIComponent(filterType)}` : '';
   const res = await api<{ cards: LibraryCardRow[] }>(`/library/cards${qs}`);
   setCards(res.cards);
  } catch (e) { setError((e as Error).message); }
 }, [filterType]);

 useEffect(() => { void load(); }, [load]);

 async function createCard(e: FormEvent) {
  e.preventDefault(); setBusy(true); setError(''); setMsg('');
  try {
   await api('/library/cards', 'POST', {
    ...form,
    maxBooks: Number(form.maxBooks || (form.memberType === 'teacher' ? 5 : 3)),
    expiryDate: form.expiryDate || undefined
   });
   setMsg('Library card issued.');
   setForm(f => ({ ...f, memberId: '' }));
   await load();
  } catch (err) { setError((err as Error).message); }
  finally { setBusy(false); }
 }

 return (
  <>
   <div className="page-heading">
    <div><h1>Student &amp; Teacher Library Cards</h1><p>Issue library membership cards with QR codes, borrowing limits, and validity dates.</p></div>
   </div>
   {error && <div className="error" style={{ marginBottom: 14 }} role="alert">{error}</div>}
   {msg && <div className="stu-notice">{msg}</div>}

   <section className="panel" style={{ marginBottom: 16 }}>
    <div className="acad-card-head"><h2><CreditCard size={16} style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />Issue Library Card</h2></div>
    <form className="acad-form" onSubmit={e => void createCard(e)}>
     <div className="acad-grid cols-3">
      <label>Member Type
       <select value={form.memberType} onChange={e => {
        const mt = e.target.value as 'student' | 'teacher';
        setForm(f => ({ ...f, memberType: mt, memberId: '', maxBooks: mt === 'teacher' ? '5' : '3' }));
       }}>
        <option value="student">Student Library Card</option>
        <option value="teacher">Teacher Library Card</option>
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
      <label>Max Books Allowed<input type="number" min="1" max="20" value={form.maxBooks} onChange={e => setForm(f => ({ ...f, maxBooks: e.target.value }))} /></label>
      <label>Issue Date<input type="date" value={form.issuedDate} onChange={e => setForm(f => ({ ...f, issuedDate: e.target.value }))} /></label>
      <label>Expiry Date (blank = +1 year)<input type="date" value={form.expiryDate} onChange={e => setForm(f => ({ ...f, expiryDate: e.target.value }))} /></label>
      <div style={{ display: 'flex', alignItems: 'flex-end' }}>
       <button className="primary" disabled={busy}><Plus size={14} /> Issue Card</button>
      </div>
     </div>
    </form>
   </section>

   {previewCard && (
    <section className="panel" style={{ marginBottom: 16, display: 'flex', alignItems: 'center', gap: 20, flexWrap: 'wrap' }}>
     <div dangerouslySetInnerHTML={{ __html: qrToSvgMarkup(previewCard.cardNo, 4, 2) }} />
     <div>
      <div className="eyebrow"><span /> OAKRIDGE ACADEMY LIBRARY CARD</div>
      <h2>{previewCard.memberName}</h2>
      <div className="mono" style={{ margin: '4px 0' }}><b>{previewCard.cardNo}</b></div>
      <div className="acad-sub-note">Type: {previewCard.memberType.toUpperCase()} · Limit: {previewCard.maxBooks} books · Valid until {displayDate(previewCard.expiryDate)}</div>
      <button type="button" className="secondary" style={{ marginTop: 10 }} onClick={() => setPreviewCard(null)}>Close Preview</button>
     </div>
    </section>
   )}

   <section className="panel table-panel">
    <div className="acad-card-head">
     <h2>Issued Cards ({cards.length})</h2>
     <select value={filterType} onChange={e => setFilterType(e.target.value)} style={{ maxWidth: 180 }}>
      <option value="">All Members</option>
      <option value="student">Students Only</option>
      <option value="teacher">Teachers Only</option>
     </select>
    </div>
    <div className="table-scroll">
     <table>
      <thead><tr><th>Card No</th><th>Member</th><th>Type</th><th>Active Loans</th><th>Limit</th><th>Issued</th><th>Expires</th><th>Status</th><th>Actions</th></tr></thead>
      <tbody>
       {cards.map(c => (
        <tr key={c.id}>
         <td className="mono"><b>{c.cardNo}</b></td>
         <td><b>{c.memberName}</b><div className="acad-sub-note">{c.memberMeta}</div></td>
         <td><span className="badge">{c.memberType}</span></td>
         <td>{c.activeLoans || 0}</td>
         <td>{c.maxBooks}</td>
         <td>{displayDate(c.issuedDate)}</td>
         <td>{displayDate(c.expiryDate)}</td>
         <td><span className={'badge ' + (c.status === 'Active' ? 'paid' : 'absent')}>{c.status}</span></td>
         <td>
          <div className="actions">
           <button className="icon-button" onClick={() => setPreviewCard(c)} aria-label="View QR card" title="View QR Card"><QrCode size={15} /></button>
           <button className="secondary" onClick={() => void api(`/library/cards/${c.id}`, 'PATCH', { status: c.status === 'Active' ? 'Suspended' : 'Active' }).then(load)}>
            {c.status === 'Active' ? 'Suspend' : 'Activate'}
           </button>
           <button className="icon-button danger" onClick={() => void api(`/library/cards/${c.id}`, 'DELETE').then(load)} aria-label="Delete card"><Trash2 size={14} /></button>
          </div>
         </td>
        </tr>
       ))}
      </tbody>
     </table>
     {!cards.length && <div className="empty">No library cards issued yet.</div>}
    </div>
   </section>
  </>
 );
}
