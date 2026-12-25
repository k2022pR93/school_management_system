import { useEffect, useState } from 'react';
import { Download, Printer, X } from 'lucide-react';
import type { Row } from '../../shared/model';
import { initials } from '../Dashboard';
import { downloadEmployeeIdCardPdf } from './teacherExport';

export function EmployeeIdCard({ teacher, close }: { teacher: Row; close: () => void }) {
 const [busy, setBusy] = useState(false);
 const [error, setError] = useState('');
 const photoUrl = teacher.photoDocId ? `/api/teachers/${teacher.id}/documents/${teacher.photoDocId}` : '';

 useEffect(() => {
  const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
  window.addEventListener('keydown', onKey);
  return () => window.removeEventListener('keydown', onKey);
 }, [close]);

 async function handleDownload() {
  setBusy(true); setError('');
  try { await downloadEmployeeIdCardPdf(teacher); }
  catch (e) { setError((e as Error).message || 'Could not generate ID card PDF.'); }
  finally { setBusy(false); }
 }

 return (
  <div className="modal-overlay id-card-overlay" onMouseDown={close}>
   <section className="modal id-card-modal" role="dialog" aria-modal="true" aria-label="Employee ID Card" onMouseDown={e => e.stopPropagation()}>
    <div className="modal-heading no-print">
     <h2>Employee ID Card</h2>
     <button className="icon-button" aria-label="Close" onClick={close}><X size={20} /></button>
    </div>

    <div className="id-card-sheet">
     <div className="id-card id-card-front">
      <div className="id-card-top">
       <strong>OAKRIDGE ACADEMY</strong>
       <span>EMPLOYEE IDENTITY CARD · {(teacher.staffType || 'Teaching').toUpperCase()}</span>
      </div>
      <div className="id-card-body">
       <div className="id-card-photo">
        {photoUrl ? <img src={photoUrl} alt={teacher.name} /> : <span>{initials(teacher.name || 'EM')}</span>}
       </div>
       <div className="id-card-fields">
        <h3>{teacher.name}</h3>
        <div><b>Emp ID:</b><span>{teacher.employeeId || '—'}</span></div>
        <div><b>Role:</b><span>{teacher.designation || 'Teacher'}</span></div>
        <div><b>Dept:</b><span>{teacher.department || teacher.subject || '—'}</span></div>
        <div><b>Blood:</b><span>{teacher.bloodGroup || '—'}</span></div>
       </div>
      </div>
      <div className="id-card-bottom">
       <span>STATUS: {(teacher.status || 'Active').toUpperCase()}</span>
       <span>{teacher.employmentType || 'Full-Time'}</span>
      </div>
     </div>

     <div className="id-card id-card-back">
      <div className="id-card-top secondary"><strong>CONTACT &amp; EMERGENCY DETAILS</strong></div>
      <div className="id-card-back-body">
       <div><b>Email:</b><span>{teacher.email || '—'}</span></div>
       <div><b>Phone:</b><span>{teacher.phone || '—'}</span></div>
       <div><b>Emergency:</b><span>{teacher.emergencyContactName || '—'}{teacher.emergencyContactPhone ? ` (${teacher.emergencyContactPhone})` : ''}</span></div>
       <div><b>Joined:</b><span>{teacher.joiningDate || '—'}</span></div>
       <div><b>Address:</b><span>{[teacher.address, teacher.city, teacher.state, teacher.postalCode].filter(Boolean).join(', ') || '—'}</span></div>
      </div>
      <div className="id-card-sign">
       <span>Property of Oakridge Academy</span>
       <div className="sign-line">Authorized Signature</div>
      </div>
     </div>
    </div>

    {error && <div className="error no-print" role="alert">{error}</div>}
    <div className="modal-actions no-print">
     <button type="button" className="secondary" onClick={close}>Close</button>
     <button type="button" className="secondary" onClick={() => window.print()}><Printer size={16} /> Print</button>
     <button type="button" className="primary" disabled={busy} onClick={() => void handleDownload()}>
      <Download size={16} /> {busy ? 'Generating…' : 'Download PDF'}
     </button>
    </div>
   </section>
  </div>
 );
}
