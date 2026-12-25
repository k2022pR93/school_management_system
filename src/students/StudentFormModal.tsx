import { useEffect, useState, type FormEvent } from 'react';
import { AlertTriangle, Check, Search, Upload, X } from 'lucide-react';
import { academicYear, academicYearOptions, dateKey, type Database, type Row } from '../../shared/model';
import {
 BLOOD_GROUPS,
 GENDERS,
 PAYMENT_MODES,
 REG_FEE_STATUSES,
 REGISTRATION_STATUSES,
 REGISTRATION_TYPES,
 STUDENT_CATEGORIES,
 type DocType,
 type DuplicateStudentMatch
} from '../../shared/studentProfile';
import { api } from '../api';

type FormTab = 'basic' | 'personal' | 'family' | 'address' | 'school' | 'medical' | 'fee' | 'docs';

const TABS: { id: FormTab; label: string }[] = [
 { id: 'basic', label: 'Admission' },
 { id: 'personal', label: 'Personal & Category' },
 { id: 'family', label: 'Parent / Guardian' },
 { id: 'address', label: 'Address' },
 { id: 'school', label: 'Previous School' },
 { id: 'medical', label: 'Emergency & Medical' },
 { id: 'fee', label: 'Registration Fee' },
 { id: 'docs', label: 'Documents' }
];

type PendingDoc = { docType: DocType; label: string; file: File };

function readFileAsBase64(file: File): Promise<string> {
 return new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result));
  reader.onerror = () => reject(reader.error);
  reader.readAsDataURL(file);
 });
}

export function StudentFormModal({
 db,
 row,
 close,
 onSaved,
 page = false
}: {
 db: Database;
 row?: Row;
 close: () => void;
 onSaved: () => Promise<void>;
 page?: boolean;
}) {
 const [tab, setTab] = useState<FormTab>('basic');
 const [sameAddress, setSameAddress] = useState(false);
 const [previewAdmNo, setPreviewAdmNo] = useState(row?.admissionNo || 'Auto-generated');
 const [duplicates, setDuplicates] = useState<DuplicateStudentMatch[]>([]);
 const [allowDuplicate, setAllowDuplicate] = useState(false);
 const [checkingDup, setCheckingDup] = useState(false);
 const [pendingDocs, setPendingDocs] = useState<PendingDoc[]>([]);
 const [error, setError] = useState('');
 const [busy, setBusy] = useState(false);

 const years = academicYearOptions(row?.academicYear ? [row.academicYear] : []);
 const defaultClass = row?.classId || db.classes[0]?.id || '';
 const defaultSection = row?.section || db.classes.find(c => c.id === defaultClass)?.section || '';

 const nameParts = (row?.name || '').trim().split(/\s+/).filter(Boolean);
 const [form, setForm] = useState({
  firstName: row?.firstName || nameParts[0] || '',
  middleName: row?.middleName || '',
  lastName: row?.lastName || (nameParts.length > 1 ? nameParts.slice(1).join(' ') : ''),
  email: row?.email || '',
  classId: defaultClass,
  section: defaultSection,
  joined: row?.joined || dateKey(),
  status: row?.status || 'Active',
  academicYear: row?.academicYear || academicYear(row?.joined || dateKey()),
  registrationType: row?.registrationType || 'New',
  registrationStatus: row?.registrationStatus || (row ? 'Approved' : 'Pending'),
  dateOfBirth: row?.dateOfBirth || '',
  gender: row?.gender || '',
  bloodGroup: row?.bloodGroup || '',
  nationality: row?.nationality || 'Indian',
  motherTongue: row?.motherTongue || '',
  phone: row?.phone || '',
  aadhaarNo: row?.aadhaarNo || '',
  category: row?.category || 'General',
  caste: row?.caste || '',
  religion: row?.religion || '',
  fatherName: row?.fatherName || '',
  fatherPhone: row?.fatherPhone || '',
  fatherOccupation: row?.fatherOccupation || '',
  fatherEmail: row?.fatherEmail || '',
  motherName: row?.motherName || '',
  motherPhone: row?.motherPhone || '',
  motherOccupation: row?.motherOccupation || '',
  motherEmail: row?.motherEmail || '',
  guardianName: row?.guardianName || '',
  guardianRelation: row?.guardianRelation || '',
  guardianPhone: row?.guardianPhone || '',
  currentAddress: row?.currentAddress || '',
  permanentAddress: row?.permanentAddress || '',
  city: row?.city || '',
  state: row?.state || '',
  postalCode: row?.postalCode || '',
  country: row?.country || 'India',
  previousSchool: row?.previousSchool || '',
  previousClass: row?.previousClass || '',
  previousBoard: row?.previousBoard || '',
  tcNumber: row?.tcNumber || '',
  tcDate: row?.tcDate || '',
  previousPercentage: row?.previousPercentage || '',
  emergencyContactName: row?.emergencyContactName || '',
  emergencyContactRelation: row?.emergencyContactRelation || '',
  emergencyContactPhone: row?.emergencyContactPhone || '',
  allergies: row?.allergies || '',
  medicalConditions: row?.medicalConditions || '',
  medications: row?.medications || '',
  doctorName: row?.doctorName || '',
  doctorPhone: row?.doctorPhone || '',
  regFeeAmount: row?.regFeeAmount || '0',
  regFeeStatus: row?.regFeeStatus || 'Pending',
  regFeeReceiptNo: row?.regFeeReceiptNo || '',
  regFeePaidDate: row?.regFeePaidDate || '',
  regFeePaymentMode: row?.regFeePaymentMode || ''
 });

 useEffect(() => {
  if (page) return;
  const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
  window.addEventListener('keydown', onKey);
  return () => window.removeEventListener('keydown', onKey);
 }, [close, page]);

 useEffect(() => {
  if (row?.admissionNo) return;
  api<{ admissionNo: string }>(`/students/next-admission-no?academicYear=${encodeURIComponent(form.academicYear)}`)
   .then(res => setPreviewAdmNo(res.admissionNo))
   .catch(() => setPreviewAdmNo('Auto-generated on save'));
 }, [row?.admissionNo, form.academicYear]);

 function set<K extends keyof typeof form>(key: K, value: (typeof form)[K]) {
  setForm(prev => {
   const next = { ...prev, [key]: value };
   if (key === 'classId') next.section = db.classes.find(c => c.id === value)?.section || '';
   if (key === 'currentAddress' && sameAddress) next.permanentAddress = String(value);
   return next;
  });
  if (['firstName', 'middleName', 'lastName', 'dateOfBirth', 'email', 'phone', 'aadhaarNo'].includes(key)) {
   setAllowDuplicate(false);
  }
 }

 function queueDoc(docType: DocType, label: string, file: File | undefined) {
  if (!file) return;
  if (file.size > 5 * 1024 * 1024) { setError(`${file.name} exceeds the 5 MB limit.`); return; }
  setError('');
  setPendingDocs(prev => (docType === 'photo' || docType === 'birth_certificate')
   ? [...prev.filter(d => d.docType !== docType), { docType, label, file }]
   : [...prev, { docType, label, file }]);
 }

 async function checkDuplicate() {
  setCheckingDup(true); setError('');
  try {
   const res = await api<{ duplicates: DuplicateStudentMatch[] }>('/students/check-duplicate', 'POST', {
    firstName: form.firstName,
    middleName: form.middleName,
    lastName: form.lastName,
    dateOfBirth: form.dateOfBirth,
    email: form.email,
    phone: form.phone,
    aadhaarNo: form.aadhaarNo,
    excludeId: row?.id
   });
   setDuplicates(res.duplicates);
   if (!res.duplicates.length) setAllowDuplicate(false);
  } catch (e) { setError((e as Error).message); }
  finally { setCheckingDup(false); }
 }

 async function submit(e: FormEvent) {
  e.preventDefault();
  setError('');
  if (!form.firstName.trim()) { setTab('basic'); setError('First / full name is required.'); return; }
  if (!form.email.trim()) { setTab('basic'); setError('Email address is required.'); return; }
  if (!form.classId) { setTab('basic'); setError('Select a class.'); return; }

  setBusy(true);
  try {
   const payload = {
    ...form,
    name: [form.firstName, form.middleName, form.lastName].map(s => s.trim()).filter(Boolean).join(' '),
    permanentAddress: sameAddress ? form.currentAddress : form.permanentAddress,
    allowDuplicate
   };
   const url = row ? `/api/students/${row.id}` : '/api/students';
   const res = await fetch(url, {
    method: row ? 'PUT' : 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
   });
   const data = await res.json().catch(() => ({ error: 'Request failed.' }));
   if (res.status === 409 && Array.isArray(data.duplicates)) {
    setDuplicates(data.duplicates);
    setError(data.error || 'Possible duplicate student detected.');
    setBusy(false);
    return;
   }
   if (!res.ok) throw new Error(data.error || 'Could not save student.');

   const saved = data.student as Row;
   const failedDocs: string[] = [];
   for (const doc of pendingDocs) {
    try {
     const contentBase64 = await readFileAsBase64(doc.file);
     await api(`/students/${saved.id}/documents`, 'POST', {
      docType: doc.docType,
      label: doc.label,
      fileName: doc.file.name,
      mimeType: doc.file.type || (doc.file.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/jpeg'),
      contentBase64
     });
    } catch { failedDocs.push(doc.file.name); }
   }
   if (failedDocs.length) {
    alert(`Student saved, but these documents failed to upload: ${failedDocs.join(', ')}. You can re-upload them in the student profile.`);
   }
   await onSaved();
   close();
  } catch (err) {
   setError((err as Error).message);
  } finally { setBusy(false); }
 }

 return (
  <div className={page ? 'student-registration-page' : 'modal-overlay'} onMouseDown={page ? undefined : close}>
   <section className={page ? 'panel stu-form-page' : 'modal stu-form-modal'} role={page ? undefined : 'dialog'} aria-modal={page ? undefined : true} aria-label={row ? 'Edit student' : 'Add student'} onMouseDown={e => e.stopPropagation()}>
    <div className="modal-heading">
     <div>
      <h2>{row ? 'Edit student profile' : 'Add student / Registration'}</h2>
      <small className="muted">Admission No: <strong className="mono">{previewAdmNo}</strong></small>
     </div>
     <button type="button" className="icon-button" aria-label="Close" onClick={close}><X size={20} /></button>
    </div>

    <div className="stu-tabs" role="tablist">
     {TABS.filter(t => !row || t.id !== 'docs').map(t => (
      <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} className={tab === t.id ? 'active' : ''} onClick={() => setTab(t.id)}>{t.label}</button>
     ))}
    </div>

    <form className="stu-form" onSubmit={e => void submit(e)}>
     {tab === 'basic' && (
      <>
       <div className="stu-grid">
        <label>Admission No (Auto-generated)<input readOnly className="stu-readonly mono" value={previewAdmNo} /></label>
        <label>Registration Type
         <select value={form.registrationType} onChange={e => set('registrationType', e.target.value)}>
          {REGISTRATION_TYPES.map(t => <option key={t}>{t}</option>)}
         </select>
        </label>
        <label>First Name *<input required value={form.firstName} onChange={e => set('firstName', e.target.value)} /></label>
        <label>Middle Name<input value={form.middleName} onChange={e => set('middleName', e.target.value)} /></label>
        <label>Last Name<input value={form.lastName} onChange={e => set('lastName', e.target.value)} /></label>
        <label>Email *<input type="email" required value={form.email} onChange={e => set('email', e.target.value)} /></label>
        <label>Academic Year
         <select value={form.academicYear} onChange={e => set('academicYear', e.target.value)}>
          {years.map(y => <option key={y}>{y}</option>)}
         </select>
        </label>
        <label>Joined / Reg. Date *<input type="date" required value={form.joined} onChange={e => set('joined', e.target.value)} /></label>
        <label>Class *
         <select required value={form.classId} onChange={e => set('classId', e.target.value)}>
          <option value="">Select class</option>
          {db.classes.map(c => <option key={c.id} value={c.id}>{c.name} · {c.section}</option>)}
         </select>
        </label>
        <label>Section<input value={form.section} placeholder="e.g. A" onChange={e => set('section', e.target.value)} /></label>
        <label>Registration Status
         <select value={form.registrationStatus} onChange={e => set('registrationStatus', e.target.value)}>
          {REGISTRATION_STATUSES.map(s => <option key={s}>{s}</option>)}
         </select>
        </label>
        <label>Account Status
         <select value={form.status} onChange={e => set('status', e.target.value)}>
          <option value="Active">Active</option>
          <option value="Inactive">Inactive</option>
         </select>
        </label>
       </div>
       <div>
        <button type="button" className="secondary" disabled={checkingDup} onClick={() => void checkDuplicate()}>
         <Search size={15} /> {checkingDup ? 'Checking…' : 'Check duplicate student'}
        </button>
       </div>
      </>
     )}

     {tab === 'personal' && (
      <div className="stu-grid">
       <label>Date of Birth<input type="date" value={form.dateOfBirth} onChange={e => set('dateOfBirth', e.target.value)} /></label>
       <label>Gender
        <select value={form.gender} onChange={e => set('gender', e.target.value)}>
         <option value="">Select gender</option>
         {GENDERS.map(g => <option key={g}>{g}</option>)}
        </select>
       </label>
       <label>Blood Group
        <select value={form.bloodGroup} onChange={e => set('bloodGroup', e.target.value)}>
         <option value="">Select blood group</option>
         {BLOOD_GROUPS.map(b => <option key={b}>{b}</option>)}
        </select>
       </label>
       <label>Student Category
        <select value={form.category} onChange={e => set('category', e.target.value)}>
         {STUDENT_CATEGORIES.map(c => <option key={c}>{c}</option>)}
        </select>
       </label>
       <label>Caste (optional)<input value={form.caste} onChange={e => set('caste', e.target.value)} /></label>
       <label>Religion (optional)<input value={form.religion} onChange={e => set('religion', e.target.value)} /></label>
       <label>Nationality<input value={form.nationality} onChange={e => set('nationality', e.target.value)} /></label>
       <label>Mother Tongue<input value={form.motherTongue} onChange={e => set('motherTongue', e.target.value)} /></label>
       <label>Student Phone<input value={form.phone} onChange={e => set('phone', e.target.value)} /></label>
       <label>Aadhaar / Gov ID<input value={form.aadhaarNo} onChange={e => set('aadhaarNo', e.target.value)} /></label>
      </div>
     )}

     {tab === 'family' && (
      <div className="stu-sections">
       <div className="stu-detail-card">
        <h3>Father Details</h3>
        <div className="stu-grid">
         <label>Father Name<input value={form.fatherName} onChange={e => set('fatherName', e.target.value)} /></label>
         <label>Father Phone<input value={form.fatherPhone} onChange={e => set('fatherPhone', e.target.value)} /></label>
         <label>Occupation<input value={form.fatherOccupation} onChange={e => set('fatherOccupation', e.target.value)} /></label>
         <label>Email<input type="email" value={form.fatherEmail} onChange={e => set('fatherEmail', e.target.value)} /></label>
        </div>
       </div>
       <div className="stu-detail-card">
        <h3>Mother Details</h3>
        <div className="stu-grid">
         <label>Mother Name<input value={form.motherName} onChange={e => set('motherName', e.target.value)} /></label>
         <label>Mother Phone<input value={form.motherPhone} onChange={e => set('motherPhone', e.target.value)} /></label>
         <label>Occupation<input value={form.motherOccupation} onChange={e => set('motherOccupation', e.target.value)} /></label>
         <label>Email<input type="email" value={form.motherEmail} onChange={e => set('motherEmail', e.target.value)} /></label>
        </div>
       </div>
       <div className="stu-detail-card">
        <h3>Guardian Details</h3>
        <div className="stu-grid">
         <label>Guardian Name<input value={form.guardianName} onChange={e => set('guardianName', e.target.value)} /></label>
         <label>Relationship<input value={form.guardianRelation} onChange={e => set('guardianRelation', e.target.value)} /></label>
         <label>Guardian Phone<input value={form.guardianPhone} onChange={e => set('guardianPhone', e.target.value)} /></label>
        </div>
       </div>
      </div>
     )}

     {tab === 'address' && (
      <div className="stu-grid">
       <label className="span-2">Current Address<textarea rows={2} value={form.currentAddress} onChange={e => set('currentAddress', e.target.value)} /></label>
       <label className="stu-checkbox span-2">
        <input type="checkbox" checked={sameAddress} onChange={e => { setSameAddress(e.target.checked); if (e.target.checked) set('permanentAddress', form.currentAddress); }} />
        Permanent address is the same as current address
       </label>
       <label className="span-2">Permanent Address<textarea rows={2} disabled={sameAddress} value={sameAddress ? form.currentAddress : form.permanentAddress} onChange={e => set('permanentAddress', e.target.value)} /></label>
       <label>City<input value={form.city} onChange={e => set('city', e.target.value)} /></label>
       <label>State<input value={form.state} onChange={e => set('state', e.target.value)} /></label>
       <label>Postal Code<input value={form.postalCode} onChange={e => set('postalCode', e.target.value)} /></label>
       <label>Country<input value={form.country} onChange={e => set('country', e.target.value)} /></label>
      </div>
     )}

     {tab === 'school' && (
      <div className="stu-grid">
       <label className="span-2">Previous School Name<input value={form.previousSchool} onChange={e => set('previousSchool', e.target.value)} /></label>
       <label>Previous Class<input value={form.previousClass} onChange={e => set('previousClass', e.target.value)} /></label>
       <label>Board / Affiliation<input value={form.previousBoard} onChange={e => set('previousBoard', e.target.value)} /></label>
       <label>TC Number<input value={form.tcNumber} onChange={e => set('tcNumber', e.target.value)} /></label>
       <label>TC Date<input type="date" value={form.tcDate} onChange={e => set('tcDate', e.target.value)} /></label>
       <label>Previous Percentage / Grade<input value={form.previousPercentage} onChange={e => set('previousPercentage', e.target.value)} /></label>
      </div>
     )}

     {tab === 'medical' && (
      <div className="stu-sections">
       <div className="stu-detail-card">
        <h3>Emergency Contact</h3>
        <div className="stu-grid">
         <label>Contact Name<input value={form.emergencyContactName} onChange={e => set('emergencyContactName', e.target.value)} /></label>
         <label>Relationship<input value={form.emergencyContactRelation} onChange={e => set('emergencyContactRelation', e.target.value)} /></label>
         <label>Phone<input value={form.emergencyContactPhone} onChange={e => set('emergencyContactPhone', e.target.value)} /></label>
        </div>
       </div>
       <div className="stu-detail-card">
        <h3>Medical Information (optional)</h3>
        <div className="stu-grid">
         <label>Allergies<input value={form.allergies} onChange={e => set('allergies', e.target.value)} /></label>
         <label>Medical Conditions<input value={form.medicalConditions} onChange={e => set('medicalConditions', e.target.value)} /></label>
         <label className="span-2">Regular Medications<input value={form.medications} onChange={e => set('medications', e.target.value)} /></label>
         <label>Doctor Name<input value={form.doctorName} onChange={e => set('doctorName', e.target.value)} /></label>
         <label>Doctor Phone<input value={form.doctorPhone} onChange={e => set('doctorPhone', e.target.value)} /></label>
        </div>
       </div>
      </div>
     )}

     {tab === 'fee' && (
      <div className="stu-grid">
       <label>Registration Fee Amount<input type="number" min="0" step="0.01" value={form.regFeeAmount} onChange={e => set('regFeeAmount', e.target.value)} /></label>
       <label>Fee Status
        <select value={form.regFeeStatus} onChange={e => set('regFeeStatus', e.target.value)}>
         {REG_FEE_STATUSES.map(s => <option key={s}>{s}</option>)}
        </select>
       </label>
       <label>Payment Mode
        <select value={form.regFeePaymentMode} onChange={e => set('regFeePaymentMode', e.target.value)}>
         <option value="">Select mode</option>
         {PAYMENT_MODES.map(m => <option key={m}>{m}</option>)}
        </select>
       </label>
       <label>Receipt Number<input value={form.regFeeReceiptNo} onChange={e => set('regFeeReceiptNo', e.target.value)} /></label>
       <label>Paid Date<input type="date" value={form.regFeePaidDate} onChange={e => set('regFeePaidDate', e.target.value)} /></label>
      </div>
     )}

     {tab === 'docs' && !row && (
      <div className="stu-sections">
       <p className="muted">Attached files upload automatically right after creating the student (max 5 MB each; JPEG, PNG, WebP, or PDF).</p>
       <div className="stu-grid">
        <label className="stu-upload-box"><span><Upload size={15} /> Student Photo</span><input type="file" accept="image/jpeg,image/png,image/webp" onChange={e => queueDoc('photo', 'Student Photo', e.target.files?.[0])} /></label>
        <label className="stu-upload-box"><span><Upload size={15} /> Birth Certificate</span><input type="file" accept="application/pdf,image/jpeg,image/png,image/webp" onChange={e => queueDoc('birth_certificate', 'Birth Certificate', e.target.files?.[0])} /></label>
        <label className="stu-upload-box"><span><Upload size={15} /> Transfer Certificate</span><input type="file" accept="application/pdf,image/jpeg,image/png,image/webp" onChange={e => queueDoc('transfer_certificate', 'Transfer Certificate (TC)', e.target.files?.[0])} /></label>
        <label className="stu-upload-box"><span><Upload size={15} /> Aadhaar / ID Document</span><input type="file" accept="application/pdf,image/jpeg,image/png,image/webp" onChange={e => queueDoc('aadhaar_id', 'Aadhaar / Government ID', e.target.files?.[0])} /></label>
       </div>
       {pendingDocs.map((d, i) => (
        <div key={d.docType + i} className="stu-queued-row">
         <span><b>{d.label}</b> — {d.file.name}</span>
         <button type="button" className="icon-button danger" onClick={() => setPendingDocs(p => p.filter((_, idx) => idx !== i))}><X size={15} /></button>
        </div>
       ))}
      </div>
     )}

     {duplicates.length > 0 && (
      <div className="dup-warning" role="alert">
       <div className="dup-warning-title"><AlertTriangle size={17} /> Possible duplicate student(s) detected</div>
       <ul>{duplicates.map(d => <li key={d.id}><b>{d.name}</b> {d.admissionNo ? `(${d.admissionNo})` : ''} — {d.registrationStatus} · {d.reasons.join(', ')}</li>)}</ul>
       {!row && (
        <label className="stu-checkbox">
         <input type="checkbox" checked={allowDuplicate} onChange={e => setAllowDuplicate(e.target.checked)} />
         I reviewed the match(es) and want to save anyway.
        </label>
       )}
      </div>
     )}

     {error && <div className="error" role="alert">{error}</div>}
     <div className="modal-actions">
      <button type="button" className="secondary" onClick={close}>Cancel</button>
      <button type="submit" className="primary" disabled={busy}><Check size={17} /> {busy ? 'Saving…' : 'Save student'}</button>
     </div>
    </form>
   </section>
  </div>
 );
}
