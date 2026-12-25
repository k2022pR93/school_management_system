import { useEffect, useState } from 'react';
import { Download, Printer, X } from 'lucide-react';
import type { Database, Row } from '../../shared/model';
import { api } from '../api';
import { initials } from '../Dashboard';
import { downloadStudentIdCardPdf } from './studentExport';

export function StudentIdCard({ student, db, close, onGenerated }: { student: Row; db: Database; close: () => void; onGenerated?: () => void }) {
 const [busy, setBusy] = useState(false);
 const [error, setError] = useState('');
 const cls = db.classes.find(c => c.id === student.classId);
 const classText = cls ? `${cls.name} · ${student.section || cls.section}` : student.section || '—';
 const photoUrl = student.photoDocId ? `/api/students/${student.id}/documents/${student.photoDocId}` : '';

 useEffect(() => {
  const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
  window.addEventListener('keydown', onKey);
  return () => window.removeEventListener('keydown', onKey);
 }, [close]);

 async function handleDownload() {
  setBusy(true); setError('');
  try {
   await downloadStudentIdCardPdf(student, db);
   await api(`/students/${student.id}/id-card-log`, 'POST').catch(() => {});
   onGenerated?.();
  } catch (e) {
   setError((e as Error).message || 'Could not generate ID card PDF.');
  } finally { setBusy(false); }
 }

 async function handlePrint() {
  await api(`/students/${student.id}/id-card-log`, 'POST').catch(() => {});
  onGenerated?.();
  window.print();
 }

 return (
  <div className="modal-overlay id-card-overlay" onMouseDown={close}>
   <section className="modal id-card-modal" role="dialog" aria-modal="true" aria-label="Student ID Card" onMouseDown={e => e.stopPropagation()}>
    <div className="modal-heading no-print">
     <h2>Student ID Card</h2>
     <button className="icon-button" aria-label="Close" onClick={close}><X size={20} /></button>
    </div>

    <div className="id-card-sheet">
     <div className="id-card id-card-front">
      <div className="id-card-top">
       <strong>OAKRIDGE ACADEMY</strong>
       <span>STUDENT IDENTITY CARD{student.academicYear ? ` · ${student.academicYear}` : ''}</span>
      </div>
      <div className="id-card-body">
       <div className="id-card-photo">
        {photoUrl ? <img src={photoUrl} alt={student.name} /> : <span>{initials(student.name || 'ST')}</span>}
       </div>
       <div className="id-card-fields">
        <h3>{student.name}</h3>
        <div><b>Adm No:</b><span>{student.admissionNo || '—'}</span></div>
        <div><b>Class:</b><span>{classText}</span></div>
        <div><b>DOB:</b><span>{student.dateOfBirth || '—'}</span></div>
        <div><b>Blood:</b><span>{student.bloodGroup || '—'}</span></div>
       </div>
      </div>
      <div className="id-card-bottom">
       <span>STATUS: {(student.registrationStatus || student.status || 'ACTIVE').toUpperCase()}</span>
       <span>VALID ID</span>
      </div>
     </div>

     <div className="id-card id-card-back">
      <div className="id-card-top secondary"><strong>GUARDIAN &amp; EMERGENCY DETAILS</strong></div>
      <div className="id-card-back-body">
       <div><b>Parent:</b><span>{student.fatherName || student.motherName || student.guardianName || '—'}</span></div>
       <div><b>Phone:</b><span>{student.fatherPhone || student.motherPhone || student.guardianPhone || student.phone || '—'}</span></div>
       <div><b>Emergency:</b><span>{student.emergencyContactName || '—'}{student.emergencyContactPhone ? ` (${student.emergencyContactPhone})` : ''}</span></div>
       <div><b>Address:</b><span>{[student.currentAddress, student.city, student.state, student.postalCode].filter(Boolean).join(', ') || '—'}</span></div>
       {(student.allergies || student.medicalConditions) && (
        <div className="id-card-medical">
         <b>Medical:</b>
         <span>{[student.allergies, student.medicalConditions].filter(Boolean).join(' · ')}</span>
        </div>
       )}
      </div>
      <div className="id-card-sign">
       <span>Return to Oakridge Academy if found</span>
       <div className="sign-line">Authorized Signature</div>
      </div>
     </div>
    </div>

    {error && <div className="error no-print" role="alert">{error}</div>}
    <div className="modal-actions no-print">
     <button type="button" className="secondary" onClick={close}>Close</button>
     <button type="button" className="secondary" onClick={() => void handlePrint()}><Printer size={16} /> Print</button>
     <button type="button" className="primary" disabled={busy} onClick={() => void handleDownload()}>
      <Download size={16} /> {busy ? 'Generating…' : 'Download PDF'}
     </button>
    </div>
   </section>
  </div>
 );
}
