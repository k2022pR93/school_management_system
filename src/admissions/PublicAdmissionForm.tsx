import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, CheckCircle2, Search, Send } from 'lucide-react';
import { academicYear } from '../../shared/model';
import { BrandMark } from '../SchoolArt';
import '../academic/academic.css';

interface PublicClass { id: string; name: string; section: string; }
interface StatusResult {
 enquiryNo: string; studentName: string; academicYear: string; status: string;
 docStatus: string; admissionFeeStatus: string; waitlistNo: number | null; createdAt: string;
}

export function PublicAdmissionForm({ onBack }: { onBack: () => void }) {
 const [tab, setTab] = useState<'apply' | 'track'>('apply');
 const [classes, setClasses] = useState<PublicClass[]>([]);
 const [error, setError] = useState('');
 const [submittedNo, setSubmittedNo] = useState('');
 const [statusResult, setStatusResult] = useState<StatusResult | null>(null);
 const [busy, setBusy] = useState(false);

 const [form, setForm] = useState({
  studentName: '', dateOfBirth: '', gender: 'Male', classId: '', previousSchool: '',
  academicYear: academicYear(), parentName: '', parentPhone: '', parentEmail: '', address: '', notes: ''
 });
 const [track, setTrack] = useState({ enquiryNo: '', phone: '' });

 useEffect(() => {
  fetch('/api/admissions/public/classes')
   .then(r => r.json())
   .then(d => setClasses(Array.isArray(d?.classes) ? d.classes : []))
   .catch(() => {});
 }, []);

 async function submit(e: FormEvent) {
  e.preventDefault(); setBusy(true); setError(''); setSubmittedNo('');
  try {
   const r = await fetch('/api/admissions/public/apply', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form)
   });
   const data = await r.json();
   if (!r.ok) throw new Error(data.error || 'Failed to submit application.');
   setSubmittedNo(data.application.enquiryNo);
  } catch (err) { setError((err as Error).message); }
  finally { setBusy(false); }
 }

 async function checkStatus(e: FormEvent) {
  e.preventDefault(); setBusy(true); setError(''); setStatusResult(null);
  try {
   const r = await fetch(`/api/admissions/public/status?enquiryNo=${encodeURIComponent(track.enquiryNo)}&phone=${encodeURIComponent(track.phone)}`);
   const data = await r.json();
   if (!r.ok) throw new Error(data.error || 'Application not found.');
   setStatusResult(data.application);
  } catch (err) { setError((err as Error).message); }
  finally { setBusy(false); }
 }

 return (
  <div style={{ minHeight: '100vh', background: '#f4f7f3', padding: '32px 16px' }}>
   <div style={{ maxWidth: 820, margin: '0 auto' }}>
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20, flexWrap: 'wrap', gap: 12 }}>
     <div className="brand"><BrandMark /><span>Oakridge Academy · Online Admissions</span></div>
     <button className="secondary" onClick={onBack}><ArrowLeft size={15} /> Back to Login</button>
    </div>

    <div className="acad-tabs" role="tablist">
     <button className={tab === 'apply' ? 'active' : ''} onClick={() => { setTab('apply'); setError(''); }}>Online Admission Form</button>
     <button className={tab === 'track' ? 'active' : ''} onClick={() => { setTab('track'); setError(''); }}>Track Application Status</button>
    </div>
    {error && <div className="error" style={{ marginBottom: 14 }}>{error}</div>}

    {tab === 'apply' && (
     <section className="panel">
      {submittedNo ? (
       <div style={{ textAlign: 'center', padding: 28 }}>
        <CheckCircle2 size={44} color="#173e35" />
        <h2 style={{ marginTop: 12 }}>Application Submitted!</h2>
        <p className="muted">Save your Application Number to track your admission status:</p>
        <div className="badge paid mono" style={{ fontSize: 18, padding: '10px 18px', margin: '12px 0' }}>{submittedNo}</div>
        <div><button className="primary" onClick={() => { setTrack({ enquiryNo: submittedNo, phone: form.parentPhone.slice(-4) }); setTab('track'); setSubmittedNo(''); }}>Track Status</button></div>
       </div>
      ) : (
       <form className="acad-form" onSubmit={e => void submit(e)}>
        <h2>Student Admission Application ({form.academicYear})</h2>
        <div className="acad-grid cols-2">
         <label>Student Full Name *<input required value={form.studentName} onChange={e => setForm(f => ({ ...f, studentName: e.target.value }))} /></label>
         <label>Class Applying For<select value={form.classId} onChange={e => setForm(f => ({ ...f, classId: e.target.value }))}><option value="">Select class</option>{classes.map(c => <option key={c.id} value={c.id}>{c.name} · {c.section}</option>)}</select></label>
         <label>Date of Birth<input type="date" value={form.dateOfBirth} onChange={e => setForm(f => ({ ...f, dateOfBirth: e.target.value }))} /></label>
         <label>Gender<select value={form.gender} onChange={e => setForm(f => ({ ...f, gender: e.target.value }))}><option>Male</option><option>Female</option><option>Other</option></select></label>
         <label>Parent / Guardian Name *<input required value={form.parentName} onChange={e => setForm(f => ({ ...f, parentName: e.target.value }))} /></label>
         <label>Parent Phone *<input required placeholder="+91-9876543210" value={form.parentPhone} onChange={e => setForm(f => ({ ...f, parentPhone: e.target.value }))} /></label>
         <label>Parent Email<input type="email" value={form.parentEmail} onChange={e => setForm(f => ({ ...f, parentEmail: e.target.value }))} /></label>
         <label>Previous School<input value={form.previousSchool} onChange={e => setForm(f => ({ ...f, previousSchool: e.target.value }))} /></label>
         <label className="span-all">Address<input value={form.address} onChange={e => setForm(f => ({ ...f, address: e.target.value }))} /></label>
         <label className="span-all">Additional Notes<textarea value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} /></label>
        </div>
        <button className="primary" style={{ alignSelf: 'flex-start' }} disabled={busy}><Send size={15} /> {busy ? 'Submitting…' : 'Submit Admission Application'}</button>
       </form>
      )}
     </section>
    )}

    {tab === 'track' && (
     <section className="panel">
      <form className="acad-form" onSubmit={e => void checkStatus(e)}>
       <h2>Track Application Status</h2>
       <div className="acad-grid cols-2">
        <label>Application No *<input required placeholder="e.g. ENQ-2026-9001" value={track.enquiryNo} onChange={e => setTrack(t => ({ ...t, enquiryNo: e.target.value }))} /></label>
        <label>Last 4 Digits of Phone *<input required maxLength={4} placeholder="e.g. 0001" value={track.phone} onChange={e => setTrack(t => ({ ...t, phone: e.target.value }))} /></label>
       </div>
       <button className="primary" style={{ alignSelf: 'flex-start' }} disabled={busy}><Search size={14} /> Check Status</button>
      </form>
      {statusResult && (
       <div style={{ padding: 16, background: '#f7faf5', borderRadius: 10, border: '1px solid var(--line)' }}>
        <h3>{statusResult.studentName} ({statusResult.enquiryNo})</h3>
        <div className="acad-grid cols-3" style={{ marginTop: 10 }}>
         <div><small className="muted">Admission Status</small><div><span className="badge active">{statusResult.status}{statusResult.waitlistNo ? ` (#${statusResult.waitlistNo})` : ''}</span></div></div>
         <div><small className="muted">Document Verification</small><div><span className="badge">{statusResult.docStatus}</span></div></div>
         <div><small className="muted">Admission Fee</small><div><span className="badge">{statusResult.admissionFeeStatus}</span></div></div>
        </div>
       </div>
      )}
     </section>
    )}
   </div>
  </div>
 );
}
