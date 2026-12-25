import { useEffect, useState, type FormEvent } from 'react';
import { Check, Upload, X } from 'lucide-react';
import { dateKey, type Row } from '../../shared/model';
import { BLOOD_GROUPS, EMPLOYMENT_TYPES, GENDERS, STAFF_STATUSES, STAFF_TYPES, type StaffDocType } from '../../shared/staff';
import { api } from '../api';

type Tab = 'employment' | 'personal' | 'qualification' | 'bank' | 'docs';
type PendingDoc = { docType: StaffDocType; label: string; file: File };

function readFileAsBase64(file: File): Promise<string> {
 return new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result));
  reader.onerror = () => reject(reader.error);
  reader.readAsDataURL(file);
 });
}

export function TeacherFormModal({
 row,
 close,
 onSaved,
 page = false
}: {
 row?: Row;
 close: () => void;
 onSaved: () => Promise<void>;
 page?: boolean;
}) {
 const [tab, setTab] = useState<Tab>('employment');
 const [previewId, setPreviewId] = useState(row?.employeeId || 'Auto-generated');
 const [pendingDocs, setPendingDocs] = useState<PendingDoc[]>([]);
 const [error, setError] = useState('');
 const [busy, setBusy] = useState(false);

 const [form, setForm] = useState({
  name: row?.name || '',
  email: row?.email || '',
  subject: row?.subject || '',
  staffType: row?.staffType || 'Teaching',
  designation: row?.designation || 'Teacher',
  department: row?.department || '',
  employmentType: row?.employmentType || 'Full-Time',
  status: row?.status || 'Active',
  joiningDate: row?.joiningDate || dateKey(),
  phone: row?.phone || '',
  gender: row?.gender || '',
  dateOfBirth: row?.dateOfBirth || '',
  bloodGroup: row?.bloodGroup || '',
  aadhaarNo: row?.aadhaarNo || '',
  panNo: row?.panNo || '',
  address: row?.address || '',
  city: row?.city || '',
  state: row?.state || '',
  postalCode: row?.postalCode || '',
  emergencyContactName: row?.emergencyContactName || '',
  emergencyContactPhone: row?.emergencyContactPhone || '',
  qualification: row?.qualification || '',
  experienceYears: row?.experienceYears || '',
  specialization: row?.specialization || '',
  bankName: row?.bankName || '',
  accountNo: row?.accountNo || '',
  ifscCode: row?.ifscCode || ''
 });

 useEffect(() => {
  if (page) return;
  const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
  window.addEventListener('keydown', onKey);
  return () => window.removeEventListener('keydown', onKey);
 }, [close, page]);

 useEffect(() => {
  if (row?.employeeId) return;
  api<{ employeeId: string }>(`/teachers/next-employee-id?joiningDate=${encodeURIComponent(form.joiningDate)}`)
   .then(res => setPreviewId(res.employeeId))
   .catch(() => setPreviewId('Auto-generated on save'));
 }, [row?.employeeId, form.joiningDate]);

 function set<K extends keyof typeof form>(key: K, value: string) {
  setForm(prev => ({ ...prev, [key]: value }));
 }

 function queueDoc(docType: StaffDocType, label: string, file: File | undefined) {
  if (!file) return;
  if (file.size > 5 * 1024 * 1024) { setError(`${file.name} exceeds 5 MB.`); return; }
  setError('');
  setPendingDocs(prev => docType === 'photo'
   ? [...prev.filter(d => d.docType !== 'photo'), { docType, label, file }]
   : [...prev, { docType, label, file }]);
 }

 async function submit(e: FormEvent) {
  e.preventDefault();
  setError('');
  if (!form.name.trim() || !form.email.trim()) { setTab('employment'); setError('Full name and email are required.'); return; }
  setBusy(true);
  try {
   const savedRes = await api<{ teacher: Row }>(row ? `/teachers/${row.id}` : '/teachers', row ? 'PUT' : 'POST', form);
   const saved = savedRes.teacher;
   const failed: string[] = [];
   for (const doc of pendingDocs) {
    try {
     const contentBase64 = await readFileAsBase64(doc.file);
     await api(`/teachers/${saved.id}/documents`, 'POST', {
      docType: doc.docType, label: doc.label, fileName: doc.file.name,
      mimeType: doc.file.type || (doc.file.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/jpeg'),
      contentBase64
     });
    } catch { failed.push(doc.file.name); }
   }
   if (failed.length) alert(`Saved, but failed to upload: ${failed.join(', ')}.`);
   await onSaved();
   close();
  } catch (err) { setError((err as Error).message); }
  finally { setBusy(false); }
 }

 const tabs: { id: Tab; label: string }[] = [
  { id: 'employment', label: 'Employment' },
  { id: 'personal', label: 'Personal & Contact' },
  { id: 'qualification', label: 'Qualification' },
  { id: 'bank', label: 'Bank & IDs' },
  ...(!row ? [{ id: 'docs' as Tab, label: 'Documents' }] : [])
 ];

 const body = (
  <section className={page ? 'modal stu-form-modal stu-page-card' : 'modal stu-form-modal'} role={page ? undefined : 'dialog'} aria-modal={page ? undefined : true} aria-label={row ? 'Edit staff profile' : 'Register teacher / staff'} onMouseDown={e => e.stopPropagation()}>
   <div className="modal-heading">
    <div>
     <h2>{row ? 'Edit Teacher / Staff Profile' : 'Teacher / Staff Registration'}</h2>
     <small className="muted">Employee ID: <strong className="mono">{previewId}</strong></small>
    </div>
    {!page && <button type="button" className="icon-button" aria-label="Close" onClick={close}><X size={20} /></button>}
   </div>

   <div className="stu-tabs" role="tablist">
    {tabs.map(t => (
     <button key={t.id} type="button" className={tab === t.id ? 'active' : ''} onClick={() => setTab(t.id)}>{t.label}</button>
    ))}
   </div>

   <form className="stu-form" onSubmit={e => void submit(e)}>
    {tab === 'employment' && (
     <div className="stu-grid">
      <label>Employee ID (Auto-generated)<input readOnly className="stu-readonly mono" value={previewId} /></label>
      <label>Staff Type
       <select value={form.staffType} onChange={e => set('staffType', e.target.value)}>
        {STAFF_TYPES.map(t => <option key={t}>{t}</option>)}
       </select>
      </label>
      <label>Full Name *<input required value={form.name} onChange={e => set('name', e.target.value)} /></label>
      <label>Email *<input type="email" required value={form.email} onChange={e => set('email', e.target.value)} /></label>
      <label>Primary Subject<input value={form.subject} placeholder="e.g. Mathematics" onChange={e => set('subject', e.target.value)} /></label>
      <label>Designation<input value={form.designation} placeholder="e.g. Senior Teacher, Accountant" onChange={e => set('designation', e.target.value)} /></label>
      <label>Department<input value={form.department} placeholder="e.g. Science, Administration" onChange={e => set('department', e.target.value)} /></label>
      <label>Employment Type
       <select value={form.employmentType} onChange={e => set('employmentType', e.target.value)}>
        {EMPLOYMENT_TYPES.map(t => <option key={t}>{t}</option>)}
       </select>
      </label>
      <label>Joining Date<input type="date" value={form.joiningDate} onChange={e => set('joiningDate', e.target.value)} /></label>
      <label>Status
       <select value={form.status} onChange={e => set('status', e.target.value)}>
        {STAFF_STATUSES.map(s => <option key={s}>{s}</option>)}
       </select>
      </label>
     </div>
    )}

    {tab === 'personal' && (
     <div className="stu-grid">
      <label>Phone<input value={form.phone} onChange={e => set('phone', e.target.value)} /></label>
      <label>Gender
       <select value={form.gender} onChange={e => set('gender', e.target.value)}>
        <option value="">Select gender</option>
        {GENDERS.map(g => <option key={g}>{g}</option>)}
       </select>
      </label>
      <label>Date of Birth<input type="date" value={form.dateOfBirth} onChange={e => set('dateOfBirth', e.target.value)} /></label>
      <label>Blood Group
       <select value={form.bloodGroup} onChange={e => set('bloodGroup', e.target.value)}>
        <option value="">Select blood group</option>
        {BLOOD_GROUPS.map(b => <option key={b}>{b}</option>)}
       </select>
      </label>
      <label className="span-2">Address<textarea rows={2} value={form.address} onChange={e => set('address', e.target.value)} /></label>
      <label>City<input value={form.city} onChange={e => set('city', e.target.value)} /></label>
      <label>State<input value={form.state} onChange={e => set('state', e.target.value)} /></label>
      <label>Postal Code<input value={form.postalCode} onChange={e => set('postalCode', e.target.value)} /></label>
      <label>Emergency Contact Name<input value={form.emergencyContactName} onChange={e => set('emergencyContactName', e.target.value)} /></label>
      <label>Emergency Contact Phone<input value={form.emergencyContactPhone} onChange={e => set('emergencyContactPhone', e.target.value)} /></label>
     </div>
    )}

    {tab === 'qualification' && (
     <div className="stu-grid">
      <label className="span-2">Highest Qualification<input value={form.qualification} placeholder="e.g. M.Sc., B.Ed." onChange={e => set('qualification', e.target.value)} /></label>
      <label>Experience (Years)<input value={form.experienceYears} placeholder="e.g. 6" onChange={e => set('experienceYears', e.target.value)} /></label>
      <label>Specialization<input value={form.specialization} placeholder="e.g. Algebra & Calculus" onChange={e => set('specialization', e.target.value)} /></label>
     </div>
    )}

    {tab === 'bank' && (
     <div className="stu-grid">
      <label>Aadhaar / Gov ID<input value={form.aadhaarNo} onChange={e => set('aadhaarNo', e.target.value)} /></label>
      <label>PAN Number<input value={form.panNo} onChange={e => set('panNo', e.target.value)} /></label>
      <label>Bank Name<input value={form.bankName} onChange={e => set('bankName', e.target.value)} /></label>
      <label>Account Number<input value={form.accountNo} onChange={e => set('accountNo', e.target.value)} /></label>
      <label>IFSC Code<input value={form.ifscCode} onChange={e => set('ifscCode', e.target.value)} /></label>
     </div>
    )}

    {tab === 'docs' && !row && (
     <div className="stu-sections">
      <p className="muted">Attached files upload automatically after saving (max 5 MB each; JPEG, PNG, WebP, or PDF).</p>
      <div className="stu-grid">
       <label className="stu-upload-box"><span><Upload size={15} /> Employee Photo</span><input type="file" accept="image/jpeg,image/png,image/webp" onChange={e => queueDoc('photo', 'Employee Photo', e.target.files?.[0])} /></label>
       <label className="stu-upload-box"><span><Upload size={15} /> Aadhaar / ID Proof</span><input type="file" accept="application/pdf,image/jpeg,image/png,image/webp" onChange={e => queueDoc('id_proof', 'Aadhaar / ID Proof', e.target.files?.[0])} /></label>
       <label className="stu-upload-box"><span><Upload size={15} /> Resume / CV</span><input type="file" accept="application/pdf,image/jpeg,image/png,image/webp" onChange={e => queueDoc('resume', 'Resume / CV', e.target.files?.[0])} /></label>
       <label className="stu-upload-box"><span><Upload size={15} /> Degree Certificate</span><input type="file" accept="application/pdf,image/jpeg,image/png,image/webp" onChange={e => queueDoc('degree_certificate', 'Degree / Qualification Certificate', e.target.files?.[0])} /></label>
      </div>
      {pendingDocs.map((d, i) => (
       <div key={d.docType + i} className="stu-queued-row">
        <span><b>{d.label}</b> — {d.file.name}</span>
        <button type="button" className="icon-button danger" onClick={() => setPendingDocs(p => p.filter((_, idx) => idx !== i))}><X size={15} /></button>
       </div>
      ))}
     </div>
    )}

    {error && <div className="error" role="alert">{error}</div>}
    <div className="modal-actions">
     <button type="button" className="secondary" onClick={close}>Cancel</button>
     <button type="submit" className="primary" disabled={busy}><Check size={17} /> {busy ? 'Saving…' : row ? 'Save Profile' : 'Register Staff'}</button>
    </div>
   </form>
  </section>
 );

 return page ? body : <div className="modal-overlay" onMouseDown={close}>{body}</div>;
}
