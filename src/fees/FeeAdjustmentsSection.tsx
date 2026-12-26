import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { AlertCircle, CalendarClock, Percent, Plus, Trash2 } from 'lucide-react';
import { academicYear, academicYearOptions, dateKey, type Database } from '../../shared/model';
import { DISCOUNT_TYPES, FEE_PAYMENT_MODES, formatCurrency, type FeeDiscountRow, type FeeFineRow, type FeeInstallmentRow } from '../../shared/fees';
import { api } from '../api';
import { displayDate } from '../Dashboard';
import '../academic/academic.css';

type Tab = 'installments' | 'fines' | 'discounts';

export function FeeAdjustmentsSection({ db }: { db: Database }) {
 const [tab, setTab] = useState<Tab>('installments');
 const [insts, setInsts] = useState<FeeInstallmentRow[]>([]);
 const [fines, setFines] = useState<FeeFineRow[]>([]);
 const [discounts, setDiscounts] = useState<FeeDiscountRow[]>([]);
 const [error, setError] = useState('');
 const [msg, setMsg] = useState('');
 const [busy, setBusy] = useState(false);

 const [instForm, setInstForm] = useState({ studentId: '', academicYear: academicYear(), title: 'Tuition Installment', totalAmount: '', count: '3', firstDueDate: dateKey() });
 const [fineForm, setFineForm] = useState({ studentId: '', academicYear: academicYear(), reason: 'Late fee', amount: '', appliedDate: dateKey() });
 const [discForm, setDiscForm] = useState({ studentId: '', academicYear: academicYear(), title: 'Merit Scholarship', discountType: 'Percentage', value: '10', reason: '' });

 const load = useCallback(async () => {
  try {
   const [i, f, d] = await Promise.all([
    api<{ installments: FeeInstallmentRow[] }>('/fees-mgmt/installments'),
    api<{ fines: FeeFineRow[] }>('/fees-mgmt/fines'),
    api<{ discounts: FeeDiscountRow[] }>('/fees-mgmt/discounts')
   ]);
   setInsts(i.installments); setFines(f.fines); setDiscounts(d.discounts);
  } catch (e) { setError((e as Error).message); }
 }, []);

 useEffect(() => { void load(); }, [load]);

 async function run(fn: () => Promise<unknown>, ok?: string) {
  setBusy(true); setError(''); setMsg('');
  try { await fn(); if (ok) setMsg(ok); await load(); }
  catch (e) { setError((e as Error).message); }
  finally { setBusy(false); }
 }

 const sName = (id: string) => db.students.find(s => s.id === id)?.name || 'Student';

 return (
  <>
   <div className="page-heading"><div><h1>Installments, Fines &amp; Discounts</h1></div></div>
   <div className="acad-tabs" role="tablist">
    <button className={tab === 'installments' ? 'active' : ''} onClick={() => setTab('installments')}><CalendarClock size={15} /> Installments ({insts.length})</button>
    <button className={tab === 'fines' ? 'active' : ''} onClick={() => setTab('fines')}><AlertCircle size={15} /> Late Fees / Fines ({fines.length})</button>
    <button className={tab === 'discounts' ? 'active' : ''} onClick={() => setTab('discounts')}><Percent size={15} /> Discounts &amp; Scholarships ({discounts.length})</button>
   </div>
   {error && <div className="error" style={{ marginBottom: 14 }} role="alert">{error}</div>}
   {msg && <div className="stu-notice">{msg}</div>}

   {tab === 'installments' && (
    <section className="panel">
     <div className="acad-card-head"><h2>Installment Plan Generator</h2></div>
     <form className="acad-form" onSubmit={(e: FormEvent) => { e.preventDefault(); void run(async () => { await api('/fees-mgmt/installments/generate', 'POST', { ...instForm, totalAmount: Number(instForm.totalAmount), count: Number(instForm.count) }); setInstForm(f => ({ ...f, totalAmount: '' })); }, 'Installments generated.'); }}>
      <div className="acad-grid cols-3">
       <label>Student *<select required value={instForm.studentId} onChange={e => setInstForm(f => ({ ...f, studentId: e.target.value }))}><option value="">Select student</option>{db.students.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
       <label>Title *<input required value={instForm.title} onChange={e => setInstForm(f => ({ ...f, title: e.target.value }))} /></label>
       <label>Academic Year<select value={instForm.academicYear} onChange={e => setInstForm(f => ({ ...f, academicYear: e.target.value }))}>{academicYearOptions().map(y => <option key={y}>{y}</option>)}</select></label>
       <label>Total Amount *<input type="number" min="1" step="0.01" required value={instForm.totalAmount} onChange={e => setInstForm(f => ({ ...f, totalAmount: e.target.value }))} /></label>
       <label>Installments (2–12)<input type="number" min="2" max="12" value={instForm.count} onChange={e => setInstForm(f => ({ ...f, count: e.target.value }))} /></label>
       <label>First Due Date<input type="date" required value={instForm.firstDueDate} onChange={e => setInstForm(f => ({ ...f, firstDueDate: e.target.value }))} /></label>
      </div>
      <button className="primary" style={{ alignSelf: 'flex-start' }} disabled={busy}><Plus size={15} /> Generate Installments</button>
     </form>
     <div className="table-scroll">
      <table>
       <thead><tr><th>Student</th><th>Installment</th><th>Due Date</th><th>Amount</th><th>Status</th><th>Actions</th></tr></thead>
       <tbody>{insts.map(i => (
        <tr key={i.id}>
         <td><b>{sName(i.studentId)}</b></td><td>{i.title}</td><td>{displayDate(i.dueDate)}</td><td className="mono">{formatCurrency(i.amount)}</td>
         <td><span className={'badge ' + i.status.toLowerCase()}>{i.status}</span>{i.receiptNo && <span className="acad-sub-note mono">{i.receiptNo}</span>}</td>
         <td><div className="actions">
          {i.status === 'Pending' && <button className="text-button" onClick={() => { const mode = window.prompt(`Mode (${FEE_PAYMENT_MODES.join('/')}):`, 'Cash'); if (mode) void run(() => api(`/fees-mgmt/installments/${i.id}/pay`, 'POST', { paymentMode: FEE_PAYMENT_MODES.includes(mode as never) ? mode : 'Cash', paidDate: dateKey() }), 'Installment paid & receipt created.'); }}>Pay</button>}
          <button className="icon-button danger" onClick={() => void run(() => api(`/fees-mgmt/installments/${i.id}`, 'DELETE'))}><Trash2 size={15} /></button>
         </div></td>
        </tr>
       ))}</tbody>
      </table>
      {!insts.length && <div className="empty">No installments created yet.</div>}
     </div>
    </section>
   )}

   {tab === 'fines' && (
    <section className="panel">
     <div className="acad-card-head"><h2>Late Fees &amp; Fines</h2></div>
     <form className="acad-form" onSubmit={(e: FormEvent) => { e.preventDefault(); void run(async () => { await api('/fees-mgmt/fines', 'POST', { ...fineForm, amount: Number(fineForm.amount) }); setFineForm(f => ({ ...f, amount: '' })); }, 'Fine added.'); }}>
      <div className="acad-grid cols-4">
       <label>Student *<select required value={fineForm.studentId} onChange={e => setFineForm(f => ({ ...f, studentId: e.target.value }))}><option value="">Select student</option>{db.students.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
       <label>Reason *<input required value={fineForm.reason} onChange={e => setFineForm(f => ({ ...f, reason: e.target.value }))} /></label>
       <label>Amount *<input type="number" min="0.01" step="0.01" required value={fineForm.amount} onChange={e => setFineForm(f => ({ ...f, amount: e.target.value }))} /></label>
       <label>Applied Date<input type="date" required value={fineForm.appliedDate} onChange={e => setFineForm(f => ({ ...f, appliedDate: e.target.value }))} /></label>
      </div>
      <button className="primary" style={{ alignSelf: 'flex-start' }} disabled={busy}><Plus size={15} /> Add Fine</button>
     </form>
     <div className="table-scroll">
      <table>
       <thead><tr><th>Student</th><th>Reason</th><th>Date</th><th>Amount</th><th>Status</th><th>Actions</th></tr></thead>
       <tbody>{fines.map(f => (
        <tr key={f.id}>
         <td><b>{sName(f.studentId)}</b></td><td>{f.reason}</td><td>{displayDate(f.appliedDate)}</td><td className="mono">{formatCurrency(f.amount)}</td>
         <td><span className={'badge ' + f.status.toLowerCase()}>{f.status}</span>{f.receiptNo && <span className="acad-sub-note mono">{f.receiptNo}</span>}</td>
         <td><div className="actions">
          {f.status === 'Pending' && <>
           <button className="text-button" onClick={() => { const mode = window.prompt(`Mode (${FEE_PAYMENT_MODES.join('/')}):`, 'Cash'); if (mode) void run(() => api(`/fees-mgmt/fines/${f.id}/pay`, 'POST', { paymentMode: FEE_PAYMENT_MODES.includes(mode as never) ? mode : 'Cash', paidDate: dateKey() }), 'Fine paid & receipt created.'); }}>Pay</button>
           <button className="text-button" onClick={() => void run(() => api(`/fees-mgmt/fines/${f.id}`, 'PATCH', { status: 'Waived' }), 'Fine waived.')}>Waive</button>
          </>}
          <button className="icon-button danger" onClick={() => void run(() => api(`/fees-mgmt/fines/${f.id}`, 'DELETE'))}><Trash2 size={15} /></button>
         </div></td>
        </tr>
       ))}</tbody>
      </table>
      {!fines.length && <div className="empty">No late fees or fines recorded.</div>}
     </div>
    </section>
   )}

   {tab === 'discounts' && (
    <section className="panel">
     <div className="acad-card-head"><h2>Discounts &amp; Scholarships</h2></div>
     <form className="acad-form" onSubmit={(e: FormEvent) => { e.preventDefault(); void run(async () => { await api('/fees-mgmt/discounts', 'POST', { ...discForm, value: Number(discForm.value) }); setDiscForm(f => ({ ...f, reason: '' })); }, 'Discount / scholarship added.'); }}>
      <div className="acad-grid cols-3">
       <label>Student *<select required value={discForm.studentId} onChange={e => setDiscForm(f => ({ ...f, studentId: e.target.value }))}><option value="">Select student</option>{db.students.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
       <label>Title *<input required value={discForm.title} onChange={e => setDiscForm(f => ({ ...f, title: e.target.value }))} /></label>
       <label>Academic Year<select value={discForm.academicYear} onChange={e => setDiscForm(f => ({ ...f, academicYear: e.target.value }))}>{academicYearOptions().map(y => <option key={y}>{y}</option>)}</select></label>
       <label>Discount Type<select value={discForm.discountType} onChange={e => setDiscForm(f => ({ ...f, discountType: e.target.value }))}>{DISCOUNT_TYPES.map(t => <option key={t}>{t}</option>)}</select></label>
       <label>Value ({discForm.discountType === 'Percentage' ? '%' : 'Amount'}) *<input type="number" min="0.01" step="0.01" required value={discForm.value} onChange={e => setDiscForm(f => ({ ...f, value: e.target.value }))} /></label>
       <label>Reason<input placeholder="e.g. Academic excellence" value={discForm.reason} onChange={e => setDiscForm(f => ({ ...f, reason: e.target.value }))} /></label>
      </div>
      <button className="primary" style={{ alignSelf: 'flex-start' }} disabled={busy}><Plus size={15} /> Add Discount / Scholarship</button>
     </form>
     <div className="table-scroll">
      <table>
       <thead><tr><th>Student</th><th>Title</th><th>Year</th><th>Value</th><th>Status</th><th>Actions</th></tr></thead>
       <tbody>{discounts.map(d => (
        <tr key={d.id}>
         <td><b>{sName(d.studentId)}</b></td><td>{d.title}{d.reason && <span className="acad-sub-note">{d.reason}</span>}</td><td>{d.academicYear}</td>
         <td className="mono">{d.discountType === 'Percentage' ? `${d.value}%` : formatCurrency(d.value)}</td>
         <td><span className={'badge ' + (d.status === 'Active' ? 'active' : 'inactive')}>{d.status}</span></td>
         <td><div className="actions">
          <button className="text-button" onClick={() => void run(() => api(`/fees-mgmt/discounts/${d.id}`, 'PATCH', { status: d.status === 'Active' ? 'Revoked' : 'Active' }))}>{d.status === 'Active' ? 'Revoke' : 'Restore'}</button>
          <button className="icon-button danger" onClick={() => void run(() => api(`/fees-mgmt/discounts/${d.id}`, 'DELETE'))}><Trash2 size={15} /></button>
         </div></td>
        </tr>
       ))}</tbody>
      </table>
      {!discounts.length && <div className="empty">No discounts or scholarships recorded.</div>}
     </div>
    </section>
   )}
  </>
 );
}
