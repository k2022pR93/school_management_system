import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
 ArrowLeftRight,
 CheckCircle2,
 CreditCard,
 Download,
 FileText,
 History,
 IdCard,
 Pencil,
 Trash2,
 Upload,
 UserRound,
 X,
 XCircle
} from 'lucide-react';
import { academicYearOptions, dateKey, type Database, type Row } from '../../shared/model';
import {
 DOCUMENT_TYPES,
 formatFileSize,
 PAYMENT_MODES,
 REG_FEE_STATUSES,
 type DocType,
 type StudentDocument,
 type StudentHistoryEntry
} from '../../shared/studentProfile';
import { api } from '../api';
import { displayDate, initials } from '../Dashboard';
import { StudentIdCard } from './StudentIdCard';

type ProfileTab = 'overview' | 'documents' | 'fee' | 'actions' | 'history';

function readFileAsBase64(file: File): Promise<string> {
 return new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result));
  reader.onerror = () => reject(reader.error);
  reader.readAsDataURL(file);
 });
}

function Detail({ label, value }: { label: string; value?: string }) {
 return <div><dt>{label}</dt><dd>{value || '—'}</dd></div>;
}

export function StudentProfileModal({
 studentId,
 db,
 close,
 onEdit,
 onChanged,
 page = false
}: {
 studentId: string;
 db: Database;
 close: () => void;
 onEdit: (student: Row) => void;
 onChanged: () => Promise<void>;
 page?: boolean;
}) {
 const [tab, setTab] = useState<ProfileTab>('overview');
 const [student, setStudent] = useState<Row | null>(null);
 const [docs, setDocs] = useState<StudentDocument[]>([]);
 const [history, setHistory] = useState<StudentHistoryEntry[]>([]);
 const [loading, setLoading] = useState(true);
 const [busy, setBusy] = useState(false);
 const [error, setError] = useState('');
 const [notice, setNotice] = useState('');
 const [showIdCard, setShowIdCard] = useState(false);

 const [docType, setDocType] = useState<DocType>('birth_certificate');
 const [docLabel, setDocLabel] = useState('');
 const [docFile, setDocFile] = useState<File | null>(null);

 const [feeForm, setFeeForm] = useState({ regFeeAmount: '0', regFeeStatus: 'Pending', regFeeReceiptNo: '', regFeePaidDate: '', regFeePaymentMode: '' });
 const [reviewNote, setReviewNote] = useState('');
 const [transferMode, setTransferMode] = useState<'Transfer' | 'Re-admission'>('Transfer');
 const [transferSchool, setTransferSchool] = useState('');
 const [transferDate, setTransferDate] = useState(dateKey());
 const [transferReason, setTransferReason] = useState('');
 const [readmitYear, setReadmitYear] = useState(academicYearOptions()[0]);
 const [readmitClassId, setReadmitClassId] = useState('');
 const [readmitSection, setReadmitSection] = useState('');
 const [readmitNote, setReadmitNote] = useState('');

 const load = useCallback(async () => {
  setLoading(true); setError('');
  try {
   const res = await api<{ student: Row; documents: StudentDocument[]; history: StudentHistoryEntry[] }>(`/students/${studentId}/profile`);
   setStudent(res.student);
   setDocs(res.documents);
   setHistory(res.history);
   setFeeForm({
    regFeeAmount: res.student.regFeeAmount || '0',
    regFeeStatus: res.student.regFeeStatus || 'Pending',
    regFeeReceiptNo: res.student.regFeeReceiptNo || '',
    regFeePaidDate: res.student.regFeePaidDate || '',
    regFeePaymentMode: res.student.regFeePaymentMode || ''
   });
   setReadmitClassId(res.student.classId || '');
   setReadmitSection(res.student.section || '');
  } catch (e) { setError((e as Error).message); }
  finally { setLoading(false); }
 }, [studentId]);

 useEffect(() => { void load(); }, [load]);

 useEffect(() => {
  if (page) return;
  const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !showIdCard) close(); };
  window.addEventListener('keydown', onKey);
  return () => window.removeEventListener('keydown', onKey);
 }, [close, showIdCard, page]);

 async function uploadDocument(e: FormEvent) {
  e.preventDefault();
  if (!docFile) { setError('Select a file to upload.'); return; }
  if (docFile.size > 5 * 1024 * 1024) { setError('File must be 5 MB or smaller.'); return; }
  setBusy(true); setError(''); setNotice('');
  try {
   const contentBase64 = await readFileAsBase64(docFile);
   await api(`/students/${studentId}/documents`, 'POST', {
    docType,
    label: docLabel.trim() || DOCUMENT_TYPES.find(d => d.value === docType)?.label || 'Document',
    fileName: docFile.name,
    mimeType: docFile.type || (docFile.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/jpeg'),
    contentBase64
   });
   setDocFile(null); setDocLabel('');
   setNotice('Document uploaded.');
   await load(); await onChanged();
  } catch (err) { setError((err as Error).message); }
  finally { setBusy(false); }
 }

 async function deleteDocument(doc: StudentDocument) {
  if (!window.confirm(`Delete "${doc.label}" (${doc.fileName})?`)) return;
  setBusy(true); setError(''); setNotice('');
  try {
   await api(`/students/${studentId}/documents/${doc.id}`, 'DELETE');
   setNotice('Document deleted.');
   await load(); await onChanged();
  } catch (err) { setError((err as Error).message); }
  finally { setBusy(false); }
 }

 async function saveFee(e: FormEvent) {
  e.preventDefault();
  setBusy(true); setError(''); setNotice('');
  try {
   await api(`/students/${studentId}/fee`, 'PATCH', feeForm);
   setNotice('Registration fee updated.');
   await load(); await onChanged();
  } catch (err) { setError((err as Error).message); }
  finally { setBusy(false); }
 }

 async function decide(decision: 'Approve' | 'Reject') {
  setBusy(true); setError(''); setNotice('');
  try {
   await api(`/students/${studentId}/decision`, 'POST', { decision, reviewNote });
   setReviewNote('');
   setNotice(`Admission ${decision === 'Approve' ? 'approved' : 'rejected'}.`);
   await load(); await onChanged();
  } catch (err) { setError((err as Error).message); }
  finally { setBusy(false); }
 }

 async function submitTransfer(e: FormEvent) {
  e.preventDefault();
  setBusy(true); setError(''); setNotice('');
  try {
   const body = transferMode === 'Transfer'
    ? { mode: 'Transfer', transferSchool, transferDate, transferReason }
    : { mode: 'Re-admission', academicYear: readmitYear, classId: readmitClassId, section: readmitSection, reason: readmitNote };
   await api(`/students/${studentId}/transfer`, 'POST', body);
   setTransferReason(''); setReadmitNote('');
   setNotice(transferMode === 'Transfer' ? 'Student marked as transferred.' : 'Student re-admitted.');
   await load(); await onChanged();
  } catch (err) { setError((err as Error).message); }
  finally { setBusy(false); }
 }

 const cls = student ? db.classes.find(c => c.id === student.classId) : undefined;
 const classText = student ? (cls ? `${cls.name} · ${student.section || cls.section}` : student.section || '—') : '';
 const regStatus = student?.registrationStatus || 'Approved';
 const photoUrl = student?.photoDocId ? `/api/students/${student.id}/documents/${student.photoDocId}` : '';

 return (
  <>
   <div className={page ? 'student-profile-page' : 'modal-overlay'} onMouseDown={page ? undefined : close}>
    <section className={page ? 'panel stu-profile-page' : 'modal stu-profile-modal'} role={page ? undefined : 'dialog'} aria-modal={page ? undefined : true} aria-label="Student profile" onMouseDown={e => e.stopPropagation()}>
     <div className="modal-heading">
      <div className="stu-profile-head">
       {photoUrl ? <img className="stu-profile-photo" src={photoUrl} alt={student?.name || 'Student'} /> : <span className="avatar a0 stu-profile-avatar">{student ? initials(student.name) : 'ST'}</span>}
       <div>
        <h2>{student ? student.name : 'Loading…'}</h2>
        {student && (
         <div className="stu-profile-sub">
          {student.admissionNo && <><span className="mono">{student.admissionNo}</span><span>·</span></>}
          <span>{classText}</span><span>·</span>
          <span className={'badge reg-' + regStatus.toLowerCase().replace(/[^a-z]/g, '')}>{regStatus}</span>
         </div>
        )}
       </div>
      </div>
      <div className="heading-actions">
       {student && (
        <>
         <button type="button" className="secondary" onClick={() => setShowIdCard(true)}><IdCard size={16} /> ID Card</button>
         <button type="button" className="secondary" onClick={() => onEdit(student)}><Pencil size={15} /> Edit</button>
        </>
       )}
       <button type="button" className="icon-button" aria-label="Close" onClick={close}><X size={20} /></button>
      </div>
     </div>

     <div className="stu-tabs" role="tablist">
      <button type="button" className={tab === 'overview' ? 'active' : ''} onClick={() => setTab('overview')}><UserRound size={14} /> Profile</button>
      <button type="button" className={tab === 'documents' ? 'active' : ''} onClick={() => setTab('documents')}><FileText size={14} /> Documents ({docs.length})</button>
      <button type="button" className={tab === 'fee' ? 'active' : ''} onClick={() => setTab('fee')}><CreditCard size={14} /> Fee</button>
      <button type="button" className={tab === 'actions' ? 'active' : ''} onClick={() => setTab('actions')}><ArrowLeftRight size={14} /> Approval &amp; Transfer</button>
      <button type="button" className={tab === 'history' ? 'active' : ''} onClick={() => setTab('history')}><History size={14} /> History ({history.length})</button>
     </div>

     {error && <div className="error" role="alert">{error}</div>}
     {notice && <div className="stu-notice" role="status">{notice}</div>}

     {loading ? <div className="empty">Loading student profile…</div> : !student ? <div className="empty">Student not found.</div> : tab === 'overview' ? (
      <div className="stu-sections">
       <div className="stu-detail-card">
        <h3>Admission &amp; Academic</h3>
        <dl className="stu-detail-grid">
         <Detail label="Admission No" value={student.admissionNo} />
         <Detail label="Registration Status" value={regStatus} />
         <Detail label="Registration Type" value={student.registrationType || 'New'} />
         <Detail label="Academic Year" value={student.academicYear} />
         <Detail label="Class & Section" value={classText} />
         <Detail label="Joined / Reg. Date" value={displayDate(student.joined)} />
        </dl>
       </div>
       <div className="stu-detail-card">
        <h3>Personal &amp; Category Details</h3>
        <dl className="stu-detail-grid">
         <Detail label="Full Name" value={student.name} />
         <Detail label="Email" value={student.email} />
         <Detail label="Phone" value={student.phone} />
         <Detail label="Date of Birth" value={student.dateOfBirth ? displayDate(student.dateOfBirth) : ''} />
         <Detail label="Gender" value={student.gender} />
         <Detail label="Blood Group" value={student.bloodGroup} />
         <Detail label="Category" value={student.category || 'General'} />
         <Detail label="Caste" value={student.caste} />
         <Detail label="Religion" value={student.religion} />
         <Detail label="Nationality" value={student.nationality} />
         <Detail label="Mother Tongue" value={student.motherTongue} />
         <Detail label="Aadhaar / Gov ID" value={student.aadhaarNo} />
        </dl>
       </div>
       <div className="stu-detail-card">
        <h3>Parent / Guardian</h3>
        <dl className="stu-detail-grid">
         <Detail label="Father Name" value={student.fatherName} />
         <Detail label="Father Phone" value={student.fatherPhone} />
         <Detail label="Father Occupation" value={student.fatherOccupation} />
         <Detail label="Mother Name" value={student.motherName} />
         <Detail label="Mother Phone" value={student.motherPhone} />
         <Detail label="Mother Occupation" value={student.motherOccupation} />
         <Detail label="Guardian" value={student.guardianName ? `${student.guardianName}${student.guardianRelation ? ` (${student.guardianRelation})` : ''}` : ''} />
         <Detail label="Guardian Phone" value={student.guardianPhone} />
        </dl>
       </div>
       <div className="stu-detail-card">
        <h3>Address &amp; Previous School</h3>
        <dl className="stu-detail-grid">
         <Detail label="Current Address" value={student.currentAddress} />
         <Detail label="Permanent Address" value={student.permanentAddress} />
         <Detail label="City / State / PIN" value={[student.city, student.state, student.postalCode].filter(Boolean).join(', ')} />
         <Detail label="Previous School" value={student.previousSchool} />
         <Detail label="Previous Class / Board" value={[student.previousClass, student.previousBoard].filter(Boolean).join(' · ')} />
         <Detail label="TC Number / %" value={[student.tcNumber, student.previousPercentage].filter(Boolean).join(' · ')} />
        </dl>
       </div>
       <div className="stu-detail-card">
        <h3>Emergency &amp; Medical</h3>
        <dl className="stu-detail-grid">
         <Detail label="Emergency Contact" value={student.emergencyContactName ? `${student.emergencyContactName}${student.emergencyContactRelation ? ` (${student.emergencyContactRelation})` : ''}` : ''} />
         <Detail label="Emergency Phone" value={student.emergencyContactPhone} />
         <Detail label="Allergies" value={student.allergies} />
         <Detail label="Medical Conditions" value={student.medicalConditions} />
         <Detail label="Medications" value={student.medications} />
         <Detail label="Doctor" value={student.doctorName ? `${student.doctorName}${student.doctorPhone ? ` (${student.doctorPhone})` : ''}` : ''} />
        </dl>
       </div>
      </div>
     ) : tab === 'documents' ? (
      <>
       <form className="stu-upload-form" onSubmit={e => void uploadDocument(e)}>
        <div className="stu-grid">
         <label>Document Type
          <select value={docType} onChange={e => setDocType(e.target.value as DocType)}>
           {DOCUMENT_TYPES.map(d => <option key={d.value} value={d.value}>{d.label}</option>)}
          </select>
         </label>
         <label>Label (optional)<input value={docLabel} placeholder="e.g. Birth Certificate" onChange={e => setDocLabel(e.target.value)} /></label>
         <label className="span-2">File (JPEG, PNG, WebP, or PDF · max 5 MB)
          <input type="file" accept={docType === 'photo' ? 'image/jpeg,image/png,image/webp' : 'application/pdf,image/jpeg,image/png,image/webp'} onChange={e => setDocFile(e.target.files?.[0] || null)} />
         </label>
        </div>
        <button type="submit" className="primary" disabled={busy || !docFile}><Upload size={15} /> {busy ? 'Uploading…' : 'Upload Document'}</button>
       </form>
       <div className="stu-doc-list">
        {docs.map(doc => {
         const url = `/api/students/${student.id}/documents/${doc.id}`;
         return (
          <div className="stu-doc-item" key={doc.id}>
           <div className="stu-doc-preview">{doc.mimeType.startsWith('image/') ? <img src={url} alt={doc.label} /> : <FileText size={24} />}</div>
           <div className="stu-doc-info"><b>{doc.label}</b><small>{doc.fileName} · {formatFileSize(doc.fileSize)}</small><small className="muted">Uploaded {new Date(doc.uploadedAt).toLocaleString('en-US')}</small></div>
           <div className="actions">
            <a className="icon-button" href={url} target="_blank" rel="noreferrer" aria-label="Preview"><FileText size={16} /></a>
            <a className="icon-button" href={url + '?download=1'} aria-label="Download"><Download size={16} /></a>
            <button type="button" className="icon-button danger" disabled={busy} onClick={() => void deleteDocument(doc)} aria-label="Delete"><Trash2 size={16} /></button>
           </div>
          </div>
         );
        })}
        {!docs.length && <div className="empty">No documents uploaded yet.</div>}
       </div>
      </>
     ) : tab === 'fee' ? (
      <form className="stu-form" onSubmit={e => void saveFee(e)}>
       <div className="stu-grid">
        <label>Registration Fee Amount<input type="number" min="0" step="0.01" value={feeForm.regFeeAmount} onChange={e => setFeeForm(f => ({ ...f, regFeeAmount: e.target.value }))} /></label>
        <label>Status
         <select value={feeForm.regFeeStatus} onChange={e => setFeeForm(f => ({ ...f, regFeeStatus: e.target.value }))}>
          {REG_FEE_STATUSES.map(s => <option key={s}>{s}</option>)}
         </select>
        </label>
        <label>Payment Mode
         <select value={feeForm.regFeePaymentMode} onChange={e => setFeeForm(f => ({ ...f, regFeePaymentMode: e.target.value }))}>
          <option value="">Select mode</option>
          {PAYMENT_MODES.map(m => <option key={m}>{m}</option>)}
         </select>
        </label>
        <label>Receipt Number<input value={feeForm.regFeeReceiptNo} onChange={e => setFeeForm(f => ({ ...f, regFeeReceiptNo: e.target.value }))} /></label>
        <label>Paid Date<input type="date" value={feeForm.regFeePaidDate} onChange={e => setFeeForm(f => ({ ...f, regFeePaidDate: e.target.value }))} /></label>
       </div>
       <div className="modal-actions"><button type="submit" className="primary" disabled={busy}>{busy ? 'Updating…' : 'Update Registration Fee'}</button></div>
      </form>
     ) : tab === 'actions' ? (
      <div className="stu-sections">
       <div className="stu-detail-card">
        <h3>Admission Approval / Rejection</h3>
        <label>Review Note<textarea rows={2} value={reviewNote} placeholder="Optional remarks…" onChange={e => setReviewNote(e.target.value)} /></label>
        {student.reviewedBy && <small className="muted">Last reviewed by {student.reviewedBy}{student.reviewNote ? ` — "${student.reviewNote}"` : ''}</small>}
        <div className="decision-actions">
         <button type="button" className="primary" disabled={busy} onClick={() => void decide('Approve')}><CheckCircle2 size={16} /> Approve</button>
         <button type="button" className="delete-button" disabled={busy} onClick={() => void decide('Reject')}><XCircle size={16} /> Reject</button>
        </div>
       </div>
       <div className="stu-detail-card">
        <h3>Student Transfer / Re-admission</h3>
        <div className="transfer-toggle">
         <button type="button" className={transferMode === 'Transfer' ? 'selected' : ''} onClick={() => setTransferMode('Transfer')}>Transfer Out</button>
         <button type="button" className={transferMode === 'Re-admission' ? 'selected' : ''} onClick={() => setTransferMode('Re-admission')}>Re-admission</button>
        </div>
        <form className="stu-form" onSubmit={e => void submitTransfer(e)}>
         {transferMode === 'Transfer' ? (
          <div className="stu-grid">
           <label>Destination School<input value={transferSchool} onChange={e => setTransferSchool(e.target.value)} /></label>
           <label>Transfer Date<input type="date" required value={transferDate} onChange={e => setTransferDate(e.target.value)} /></label>
           <label className="span-2">Reason<textarea rows={2} value={transferReason} onChange={e => setTransferReason(e.target.value)} /></label>
          </div>
         ) : (
          <div className="stu-grid">
           <label>Academic Year
            <select value={readmitYear} onChange={e => setReadmitYear(e.target.value)}>
             {academicYearOptions().map(y => <option key={y}>{y}</option>)}
            </select>
           </label>
           <label>Class
            <select required value={readmitClassId} onChange={e => { setReadmitClassId(e.target.value); setReadmitSection(db.classes.find(c => c.id === e.target.value)?.section || ''); }}>
             {db.classes.map(c => <option key={c.id} value={c.id}>{c.name} · {c.section}</option>)}
            </select>
           </label>
           <label>Section<input value={readmitSection} onChange={e => setReadmitSection(e.target.value)} /></label>
           <label className="span-2">Remarks<textarea rows={2} value={readmitNote} onChange={e => setReadmitNote(e.target.value)} /></label>
          </div>
         )}
         <div className="modal-actions">
          <button type="submit" className={transferMode === 'Transfer' ? 'delete-button' : 'primary'} disabled={busy}>
           {busy ? 'Processing…' : transferMode === 'Transfer' ? 'Confirm Transfer' : 'Confirm Re-admission'}
          </button>
         </div>
        </form>
       </div>
      </div>
     ) : (
      <div className="stu-history">
       {history.map(item => (
        <div className="stu-history-item" key={item.id}>
         <div className="stu-history-dot" />
         <div>
          <div className="stu-history-top">
           <b>{item.action}</b>
           {item.newStatus && item.previousStatus !== item.newStatus && <span className="muted">{item.previousStatus || 'New'} → {item.newStatus}</span>}
           <small className="muted">{new Date(item.createdAt).toLocaleString('en-US')}</small>
          </div>
          <p>{item.details}</p>
          {item.performedBy && <small className="muted">By {item.performedBy}</small>}
         </div>
        </div>
       ))}
       {!history.length && <div className="empty">No history entries yet.</div>}
      </div>
     )}
    </section>
   </div>
   {showIdCard && student && <StudentIdCard student={student} db={db} close={() => setShowIdCard(false)} onGenerated={() => void load()} />}
  </>
 );
}
