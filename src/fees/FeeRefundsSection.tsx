import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Check, Plus, RotateCcw, X } from 'lucide-react';
import { dateKey, type Database } from '../../shared/model';
import { FEE_PAYMENT_MODES, formatCurrency, type FeePaymentRow, type FeeRefundRow } from '../../shared/fees';
import { api } from '../api';
import { displayDate } from '../Dashboard';
import '../academic/academic.css';

export function FeeRefundsSection({ db, onDataChanged }: { db: Database; onDataChanged: () => Promise<void> }) {
 const [refunds, setRefunds] = useState<FeeRefundRow[]>([]);
 const [payments, setPayments] = useState<FeePaymentRow[]>([]);
 const [error, setError] = useState('');
 const [msg, setMsg] = useState('');
 const [busy, setBusy] = useState(false);

 const [form, setForm] = useState({
  paymentId: '',
  amount: '',
  refundDate: dateKey(),
  refundMode: 'Cash',
  referenceNo: '',
  reason: ''
 });

 const load = useCallback(async () => {
  try {
   const [rfRes, payRes] = await Promise.all([
    api<{ refunds: FeeRefundRow[] }>('/fees-mgmt/refunds'),
    api<{ payments: FeePaymentRow[] }>('/fees-mgmt/payments')
   ]);
   setRefunds(rfRes.refunds);
   setPayments(payRes.payments.filter(p => p.status === 'Completed'));
  } catch (e) { setError((e as Error).message); }
 }, []);

 useEffect(() => { void load(); }, [load]);

 const studentName = (id: string) => db.students.find(s => s.id === id)?.name || 'Student';
 const selectedPayment = payments.find(p => p.id === form.paymentId);

 async function submitRefund(e: FormEvent) {
  e.preventDefault();
  setBusy(true); setError(''); setMsg('');
  try {
   await api('/fees-mgmt/refunds', 'POST', {
    ...form,
    amount: Number(form.amount)
   });
   setMsg('Refund request created. Review and click Process to finalize the refund.');
   setForm({ paymentId: '', amount: '', refundDate: dateKey(), refundMode: 'Cash', referenceNo: '', reason: '' });
   await load();
  } catch (err) { setError((err as Error).message); }
  finally { setBusy(false); }
 }

 async function decide(id: string, decision: 'Process' | 'Reject') {
  setBusy(true); setError(''); setMsg('');
  try {
   await api(`/fees-mgmt/refunds/${id}/decision`, 'POST', { decision });
   setMsg(decision === 'Process'
    ? 'Refund processed. Receipt marked Refunded and linked fee item reset to Pending.'
    : 'Refund request rejected.');
   await load();
   if (decision === 'Process') await onDataChanged();
  } catch (err) { setError((err as Error).message); }
  finally { setBusy(false); }
 }

 return (
  <>
   <div className="page-heading">
    <div><h1>Fee Refunds</h1><p>Create refund requests against completed receipts and process or reject them.</p></div>
   </div>
   {error && <div className="error" style={{ marginBottom: 14 }} role="alert">{error}</div>}
   {msg && <div className="stu-notice">{msg}</div>}

   <section className="panel" style={{ marginBottom: 18 }}>
    <div className="acad-card-head">
     <h2><RotateCcw size={17} style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />New Refund Request</h2>
     {selectedPayment && <span className="badge active">Max: {formatCurrency(selectedPayment.netAmount)}</span>}
    </div>
    <form className="acad-form" onSubmit={e => void submitRefund(e)}>
     <div className="acad-grid cols-3">
      <label className="span-2">Payment Receipt *
       <select required value={form.paymentId} onChange={e => {
        const pay = payments.find(p => p.id === e.target.value);
        setForm(f => ({
         ...f,
         paymentId: e.target.value,
         amount: pay ? String(pay.netAmount) : '',
         refundMode: pay ? pay.paymentMode : f.refundMode
        }));
       }}>
        <option value="">Select completed receipt</option>
        {payments.map(p => (
         <option key={p.id} value={p.id}>
          {p.receiptNo} — {studentName(p.studentId)} — {formatCurrency(p.netAmount)} ({p.paidDate})
         </option>
        ))}
       </select>
      </label>
      <label>Refund Date *
       <input type="date" required value={form.refundDate} onChange={e => setForm(f => ({ ...f, refundDate: e.target.value }))} />
      </label>
      <label>Refund Amount *
       <input type="number" min="0.01" step="0.01" max={selectedPayment ? selectedPayment.netAmount : undefined} required value={form.amount} onChange={e => setForm(f => ({ ...f, amount: e.target.value }))} />
      </label>
      <label>Refund Mode *
       <select value={form.refundMode} onChange={e => setForm(f => ({ ...f, refundMode: e.target.value }))}>
        {FEE_PAYMENT_MODES.map(m => <option key={m}>{m}</option>)}
       </select>
      </label>
      <label>Reference / Txn No
       <input placeholder="Optional bank/cheque ref" value={form.referenceNo} onChange={e => setForm(f => ({ ...f, referenceNo: e.target.value }))} />
      </label>
      <label className="span-all">Reason
       <input placeholder="e.g. Overpayment, student withdrawal, fee revision" value={form.reason} onChange={e => setForm(f => ({ ...f, reason: e.target.value }))} />
      </label>
     </div>
     <div className="acad-warning" style={{ marginBottom: 0 }}>
      Processing a refund marks the linked payment receipt as <b>Refunded</b> and resets any linked fee, installment, or fine back to <b>Pending</b>.
     </div>
     <button className="primary" style={{ alignSelf: 'flex-start' }} disabled={busy || !payments.length}>
      <Plus size={15} /> {busy ? 'Submitting…' : 'Create Refund Request'}
     </button>
    </form>
   </section>

   <section className="panel table-panel">
    <div className="acad-card-head">
     <h2>Refund History</h2>
     <span className="muted">{refunds.length} records</span>
    </div>
    <div className="table-scroll">
     <table>
      <thead>
       <tr><th>Receipt No</th><th>Student</th><th>Date</th><th>Mode</th><th>Amount</th><th>Reason</th><th>Status</th><th>Processed By</th><th>Actions</th></tr>
      </thead>
      <tbody>
       {refunds.map(rf => (
        <tr key={rf.id}>
         <td className="mono"><b>{rf.receiptNo}</b></td>
         <td>{studentName(rf.studentId)}</td>
         <td>{displayDate(rf.refundDate)}</td>
         <td>{rf.refundMode}{rf.referenceNo ? <div className="acad-sub-note">{rf.referenceNo}</div> : null}</td>
         <td><b>{formatCurrency(rf.amount)}</b></td>
         <td>{rf.reason || '—'}</td>
         <td><span className={'badge ' + rf.status.toLowerCase()}>{rf.status}</span></td>
         <td>{rf.processedBy || '—'}</td>
         <td>
          {rf.status === 'Pending' ? (
           <div className="actions">
            <button className="secondary" disabled={busy} onClick={() => void decide(rf.id, 'Process')} title="Process refund">
             <Check size={14} /> Process
            </button>
            <button className="icon-button danger" disabled={busy} onClick={() => void decide(rf.id, 'Reject')} aria-label="Reject refund" title="Reject refund">
             <X size={15} />
            </button>
           </div>
          ) : <span className="muted">—</span>}
         </td>
        </tr>
       ))}
      </tbody>
     </table>
     {!refunds.length && <div className="empty">No refund requests found.</div>}
    </div>
   </section>
  </>
 );
}
