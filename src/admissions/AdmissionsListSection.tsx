import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, ClipboardCheck, PhoneCall, Plus, Trash2, UserPlus, Wallet } from 'lucide-react';
import { academicYear, dateKey, type Database } from '../../shared/model';
import { api } from '../api';
import { className, displayDate } from '../Dashboard';
import '../academic/academic.css';

const SOURCES = ['Website', 'Walk-in', 'Referral', 'Social Media', 'Newspaper', 'Phone', 'Other'] as const;
const PRIORITIES = ['High', 'Medium', 'Low'] as const;
const STATUSES = ['New', 'Contacted', 'Campus Visit', 'Applied', 'Waitlisted', 'Approved', 'Rejected', 'Converted'] as const;
const DOC_ITEMS = ['Birth Certificate', 'Passport Photo', 'Previous Report Card', 'Address Proof', 'Transfer Certificate'];
const FU_METHODS = ['Call', 'Email', 'WhatsApp', 'Campus Visit', 'Other'] as const;

interface EnquiryRow {
 id: string; enquiryNo: string; academicYear: string; studentName: string; dateOfBirth: string;
 gender: string; classId: string | null; previousSchool: string; parentName: string; parentPhone: string;
 parentEmail: string; address: string; source: string; priority: string; status: string;
 waitlistNo: number | null; docStatus: string; docChecklist: string[];
 admissionFeeAmount: number; admissionFeeStatus: string; admissionFeeMode: string;
 admissionFeeReceipt: string; admissionFeePaidDate: string; convertedStudentId: string | null; notes: string; createdAt: string;
}
interface FollowUpRow { id: string; followUpDate: string; method: string; outcome: string; notes: string; nextFollowUpDate: string; createdBy: string; }

export function AdmissionsListSection({ db, onDataChanged }: { db: Database; onDataChanged: () => Promise<void> }) {
 const [tab, setTab] = useState<'all' | 'waitlist'>('all');
 const [enquiries, setEnquiries] = useState<EnquiryRow[]>([]);
 const [statusFilter, setStatusFilter] = useState('');
 const [active, setActive] = useState<EnquiryRow | null>(null);
 const [followups, setFollowups] = useState<FollowUpRow[]>([]);
 const [error, setError] = useState('');
 const [msg, setMsg] = useState('');

 const [form, setForm] = useState({
  studentName: '', classId: db.classes[0]?.id || '', parentName: '', parentPhone: '',
  parentEmail: '', source: 'Walk-in', priority: 'Medium', admissionFeeAmount: '500', notes: ''
 });
 const [fuForm, setFuForm] = useState({ method: 'Call', outcome: 'Interested', notes: '', nextFollowUpDate: '' });

 const load = useCallback(async () => {
  setError('');
  try {
   const st = tab === 'waitlist' ? 'Waitlisted' : statusFilter;
   const qs = st ? `?status=${encodeURIComponent(st)}` : '';
   const res = await api<{ enquiries: EnquiryRow[] }>(`/admissions/enquiries${qs}`);
   setEnquiries(Array.isArray(res?.enquiries) ? res.enquiries : []);
  } catch (e) { setError((e as Error).message); }
 }, [tab, statusFilter]);

 useEffect(() => { void load(); }, [load]);

 async function openDetail(e: EnquiryRow) {
  setActive(e);
  try {
   const r = await api<{ followups: FollowUpRow[] }>(`/admissions/enquiries/${e.id}/followups`);
   setFollowups(Array.isArray(r?.followups) ? r.followups : []);
  } catch { setFollowups([]); }
 }

 async function createEnquiry(ev: FormEvent) {
  ev.preventDefault(); setError(''); setMsg('');
  try {
   await api('/admissions/enquiries', 'POST', { ...form, academicYear: academicYear(), admissionFeeAmount: Number(form.admissionFeeAmount || 0) });
   setMsg('Enquiry / lead created.');
   setForm(f => ({ ...f, studentName: '', parentName: '', parentPhone: '', parentEmail: '', notes: '' }));
   await load();
  } catch (e) { setError((e as Error).message); }
 }

 async function patch(id: string, body: Record<string, unknown>, notice = 'Updated.') {
  setError(''); setMsg('');
  try {
   const res = await api<{ enquiry: EnquiryRow }>(`/admissions/enquiries/${id}`, 'PATCH', body);
   setMsg(notice);
   if (active?.id === id) setActive(res.enquiry);
   await load();
  } catch (e) { setError((e as Error).message); }
 }

 async function addFollowUp(ev: FormEvent) {
  ev.preventDefault(); if (!active) return;
  try {
   await api(`/admissions/enquiries/${active.id}/followups`, 'POST', { ...fuForm, followUpDate: dateKey() });
   setFuForm(f => ({ ...f, notes: '', nextFollowUpDate: '' }));
   await openDetail(active); await load();
  } catch (e) { setError((e as Error).message); }
 }

 async function convertToStudent(e: EnquiryRow) {
  if (!window.confirm(`Convert ${e.studentName} (${e.enquiryNo}) into an enrolled Student record?`)) return;
  setError(''); setMsg('');
  try {
   const res = await api<{ admissionNo: string }>(`/admissions/enquiries/${e.id}/convert`, 'POST', {});
   setMsg(`Converted ${e.studentName} to Student! Admission No: ${res.admissionNo}`);
   setActive(null);
   await load(); await onDataChanged();
  } catch (err) { setError((err as Error).message); }
 }

 return (
  <>
   <div className="page-heading">
    <div><h1>Admission Enquiries &amp; Leads</h1><p>Manage enquiries, follow-ups, document verification, admission fees, waiting list, and conversion to students.</p></div>
   </div>
   <div className="acad-tabs" role="tablist">
    <button className={tab === 'all' ? 'active' : ''} onClick={() => setTab('all')}>All Enquiries &amp; Leads</button>
    <button className={tab === 'waitlist' ? 'active' : ''} onClick={() => setTab('waitlist')}>Waiting List</button>
    <a href="/apply" className="secondary" style={{ display: 'inline-flex', alignItems: 'center', padding: '8px 12px', borderRadius: 10, border: '1px solid var(--line)', textDecoration: 'none', fontSize: 13 }}>Open Public Form (/apply)</a>
   </div>
   {error && <div className="error" style={{ marginBottom: 14 }}>{error}</div>}
   {msg && <div className="stu-notice">{msg}</div>}

   {tab === 'all' && (
    <section className="panel" style={{ marginBottom: 16 }}>
     <div className="acad-card-head"><h2>Add Enquiry / Lead</h2></div>
     <form className="acad-form" onSubmit={e => void createEnquiry(e)}>
      <div className="acad-grid cols-3">
       <label>Student Name *<input required value={form.studentName} onChange={e => setForm(f => ({ ...f, studentName: e.target.value }))} /></label>
       <label>Class Applied<select value={form.classId} onChange={e => setForm(f => ({ ...f, classId: e.target.value }))}><option value="">Unassigned</option>{db.classes.map(c => <option key={c.id} value={c.id}>{className(db, c.id)}</option>)}</select></label>
       <label>Parent Name *<input required value={form.parentName} onChange={e => setForm(f => ({ ...f, parentName: e.target.value }))} /></label>
       <label>Parent Phone *<input required value={form.parentPhone} onChange={e => setForm(f => ({ ...f, parentPhone: e.target.value }))} /></label>
       <label>Parent Email<input type="email" value={form.parentEmail} onChange={e => setForm(f => ({ ...f, parentEmail: e.target.value }))} /></label>
       <label>Source<select value={form.source} onChange={e => setForm(f => ({ ...f, source: e.target.value }))}>{SOURCES.map(s => <option key={s}>{s}</option>)}</select></label>
       <label>Priority<select value={form.priority} onChange={e => setForm(f => ({ ...f, priority: e.target.value }))}>{PRIORITIES.map(p => <option key={p}>{p}</option>)}</select></label>
       <label>Admission Fee<input type="number" min="0" value={form.admissionFeeAmount} onChange={e => setForm(f => ({ ...f, admissionFeeAmount: e.target.value }))} /></label>
       <label>Notes<input value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} /></label>
      </div>
      <button className="primary" style={{ alignSelf: 'flex-start' }}><Plus size={14} /> Add Enquiry</button>
     </form>
    </section>
   )}

   {active && (
    <section className="panel" style={{ marginBottom: 16 }}>
     <div className="acad-card-head">
      <div><h2>{active.studentName} — <span className="mono">{active.enquiryNo}</span></h2><div className="acad-sub-note">Parent: {active.parentName} · {active.parentPhone} · Source: {active.source}</div></div>
      <button className="secondary" onClick={() => setActive(null)}>Close Panel</button>
     </div>
     <div className="acad-grid cols-2" style={{ gap: 16 }}>
      <div>
       <h3><ClipboardCheck size={15} style={{ verticalAlign: 'text-bottom' }} /> Document Verification</h3>
       <div style={{ display: 'flex', flexDirection: 'column', gap: 6, margin: '10px 0' }}>
        {DOC_ITEMS.map(doc => {
         const checked = active.docChecklist.includes(doc);
         return (
          <label key={doc} className="acad-check" style={{ minHeight: 'auto' }}>
           <input type="checkbox" checked={checked} onChange={e => {
            const next = e.target.checked ? [...active.docChecklist, doc] : active.docChecklist.filter(x => x !== doc);
            void patch(active.id, { docChecklist: next, docStatus: next.length === DOC_ITEMS.length ? 'Verified' : next.length ? 'Incomplete' : 'Pending' }, 'Checklist updated.');
           }} /> {doc}
          </label>
         );
        })}
       </div>
       <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
        {active.admissionFeeStatus !== 'Paid' && (
         <button className="secondary" onClick={() => void patch(active.id, { admissionFeeStatus: 'Paid', admissionFeeMode: 'Cash' }, 'Admission fee marked Paid.')}><Wallet size={13} /> Collect Fee ({active.admissionFeeAmount})</button>
        )}
        {active.status !== 'Approved' && active.status !== 'Converted' && (
         <button className="primary" onClick={() => void patch(active.id, { status: 'Approved' }, 'Admission approved.')}><CheckCircle2 size={13} /> Approve</button>
        )}
        {active.status === 'Approved' && !active.convertedStudentId && (
         <button className="primary" onClick={() => void convertToStudent(active)}><UserPlus size={13} /> Convert to Student</button>
        )}
       </div>
      </div>

      <div>
       <h3><PhoneCall size={15} style={{ verticalAlign: 'text-bottom' }} /> Follow-up Log ({followups.length})</h3>
       <form className="acad-form" style={{ marginTop: 8 }} onSubmit={e => void addFollowUp(e)}>
        <div className="acad-grid cols-2">
         <label>Method<select value={fuForm.method} onChange={e => setFuForm(f => ({ ...f, method: e.target.value }))}>{FU_METHODS.map(m => <option key={m}>{m}</option>)}</select></label>
         <label>Next Follow-up<input type="date" value={fuForm.nextFollowUpDate} onChange={e => setFuForm(f => ({ ...f, nextFollowUpDate: e.target.value }))} /></label>
         <label className="span-all">Notes *<input required placeholder="Call summary or outcome" value={fuForm.notes} onChange={e => setFuForm(f => ({ ...f, notes: e.target.value }))} /></label>
        </div>
        <button className="secondary" style={{ alignSelf: 'flex-start' }}><Plus size={13} /> Add Follow-up</button>
       </form>
       <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 160, overflow: 'auto' }}>
        {followups.map(fu => (
         <div key={fu.id} style={{ padding: '6px 10px', background: '#f7faf5', borderRadius: 8, fontSize: 12.5 }}>
          <b>{fu.method}</b> ({displayDate(fu.followUpDate)}): {fu.notes}
         </div>
        ))}
       </div>
      </div>
     </div>
    </section>
   )}

   <section className="panel table-panel">
    <div className="acad-card-head">
     <h2>{tab === 'waitlist' ? 'Waiting List' : 'Enquiries'} ({enquiries.length})</h2>
     {tab === 'all' && (
      <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} style={{ maxWidth: 180 }}>
       <option value="">All Statuses</option>
       {STATUSES.map(s => <option key={s}>{s}</option>)}
      </select>
     )}
    </div>
    <div className="table-scroll">
     <table>
      <thead><tr><th>Enquiry No</th><th>Student / Parent</th><th>Class</th><th>Source / Priority</th><th>Docs</th><th>Fee</th><th>Status</th><th>Actions</th></tr></thead>
      <tbody>{enquiries.map(e => (
       <tr key={e.id}>
        <td className="mono"><b>{e.enquiryNo}</b>{e.waitlistNo ? <div className="acad-sub-note">WL #{e.waitlistNo}</div> : null}</td>
        <td><b>{e.studentName}</b><div className="acad-sub-note">{e.parentName} · {e.parentPhone}</div></td>
        <td>{e.classId ? className(db, e.classId) : '—'}</td>
        <td>{e.source}<div className="acad-sub-note">{e.priority}</div></td>
        <td><span className={'badge ' + (e.docStatus === 'Verified' ? 'paid' : 'pending')}>{e.docStatus}</span></td>
        <td>{e.admissionFeeAmount} <span className={'badge ' + (e.admissionFeeStatus === 'Paid' ? 'paid' : 'pending')}>{e.admissionFeeStatus}</span></td>
        <td>
         <select value={e.status} disabled={e.status === 'Converted'} onChange={ev => void patch(e.id, { status: ev.target.value })}>
          {STATUSES.map(s => <option key={s}>{s}</option>)}
         </select>
        </td>
        <td>
         <div className="actions">
          <button className="secondary" onClick={() => void openDetail(e)}>Manage</button>
          <button className="icon-button danger" aria-label="Delete enquiry" onClick={() => void api(`/admissions/enquiries/${e.id}`, 'DELETE').then(load)}><Trash2 size={14} /></button>
         </div>
        </td>
       </tr>
      ))}</tbody>
     </table>
     {!enquiries.length && <div className="empty">No admission enquiries found.</div>}
    </div>
   </section>
  </>
 );
}
