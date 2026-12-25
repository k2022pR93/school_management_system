import type { Database, Row } from '../../shared/model';

function classLabel(db: Database, student: Row): string {
 const cls = db.classes.find(c => c.id === student.classId);
 if (!cls) return student.section || '—';
 return `${cls.name} · ${student.section || cls.section}`;
}

function csvCell(value: unknown): string {
 let text = String(value ?? '');
 if (/^[=+\-@\t\r]/.test(text)) text = "'" + text;
 return `"${text.replace(/"/g, '""')}"`;
}

export function exportStudentsExcel(rows: Row[], db: Database) {
 const headers = [
  'Admission No', 'Name', 'Email', 'Class & Section', 'Academic Year', 'Joined Date', 'Status',
  'Registration Status', 'Registration Type', 'Date of Birth', 'Gender', 'Blood Group',
  'Category', 'Caste', 'Religion', 'Phone', 'Aadhaar / ID', 'Nationality', 'Mother Tongue',
  'Father Name', 'Father Phone', 'Father Occupation', 'Mother Name', 'Mother Phone', 'Mother Occupation',
  'Guardian Name', 'Guardian Relation', 'Guardian Phone',
  'Current Address', 'Permanent Address', 'City', 'State', 'Postal Code', 'Country',
  'Previous School', 'Previous Class', 'Board', 'TC Number', 'TC Date', 'Previous %',
  'Emergency Contact', 'Emergency Relation', 'Emergency Phone',
  'Allergies', 'Medical Conditions', 'Medications', 'Doctor Name', 'Doctor Phone',
  'Fee Amount', 'Fee Status', 'Receipt No', 'Paid Date', 'Payment Mode',
  'Transfer School', 'Transfer Date', 'Transfer Reason', 'Review Note'
 ];
 const lines = [
  headers.map(csvCell).join(','),
  ...rows.map(r => [
   r.admissionNo, r.name, r.email, classLabel(db, r), r.academicYear, r.joined, r.status,
   r.registrationStatus || 'Approved', r.registrationType || 'New', r.dateOfBirth, r.gender, r.bloodGroup,
   r.category || 'General', r.caste, r.religion, r.phone, r.aadhaarNo, r.nationality, r.motherTongue,
   r.fatherName, r.fatherPhone, r.fatherOccupation, r.motherName, r.motherPhone, r.motherOccupation,
   r.guardianName, r.guardianRelation, r.guardianPhone,
   r.currentAddress, r.permanentAddress, r.city, r.state, r.postalCode, r.country,
   r.previousSchool, r.previousClass, r.previousBoard, r.tcNumber, r.tcDate, r.previousPercentage,
   r.emergencyContactName, r.emergencyContactRelation, r.emergencyContactPhone,
   r.allergies, r.medicalConditions, r.medications, r.doctorName, r.doctorPhone,
   r.regFeeAmount, r.regFeeStatus, r.regFeeReceiptNo, r.regFeePaidDate, r.regFeePaymentMode,
   r.transferSchool, r.transferDate, r.transferReason, r.reviewNote
  ].map(csvCell).join(','))
 ];
 const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
 const url = URL.createObjectURL(blob);
 const link = document.createElement('a');
 link.href = url;
 link.download = `students-${new Date().toISOString().slice(0, 10)}.csv`;
 document.body.appendChild(link);
 link.click();
 link.remove();
 URL.revokeObjectURL(url);
}

export async function exportStudentsPdf(rows: Row[], db: Database) {
 const { jsPDF } = await import('jspdf');
 const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
 const width = 297, left = 12, right = 285;
 let y = 0;

 const header = (continued = false) => {
  pdf.setFillColor(23, 62, 53);
  pdf.rect(0, 0, width, continued ? 14 : 24, 'F');
  pdf.setTextColor(255, 255, 255);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(continued ? 11 : 16);
  pdf.text('Oakridge Academy — Student Records', left, continued ? 9.5 : 12);
  if (!continued) {
   pdf.setFont('helvetica', 'normal');
   pdf.setFontSize(9);
   pdf.text(`Generated: ${new Date().toLocaleString('en-US')}   |   Total students: ${rows.length}`, left, 19);
  }
  pdf.setTextColor(32, 52, 45);
  y = continued ? 22 : 33;
 };

 const cols = [
  { label: 'Adm No', x: 12, w: 30 },
  { label: 'Student Name', x: 43, w: 46 },
  { label: 'Email', x: 90, w: 44 },
  { label: 'Class', x: 135, w: 26 },
  { label: 'Category', x: 162, w: 18 },
  { label: 'Joined', x: 181, w: 22 },
  { label: 'Parent / Phone', x: 204, w: 35 },
  { label: 'Fee', x: 240, w: 20 },
  { label: 'Status', x: 261, w: 24 }
 ];

 const tableHead = () => {
  pdf.setFillColor(237, 243, 235);
  pdf.rect(left, y - 4.5, right - left, 8, 'F');
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8);
  for (const c of cols) pdf.text(c.label, c.x + 1, y + 0.5);
  y += 7;
 };

 header();
 tableHead();
 pdf.setFont('helvetica', 'normal');
 pdf.setFontSize(7.6);

 for (const r of rows) {
  const parent = [r.fatherName || r.motherName || r.guardianName, r.fatherPhone || r.motherPhone || r.guardianPhone || r.phone].filter(Boolean).join(' · ') || '—';
  const values = [
   r.admissionNo || '—',
   r.name || '—',
   r.email || '—',
   classLabel(db, r),
   r.category || 'General',
   r.joined || '—',
   parent,
   r.regFeeStatus ? `${r.regFeeAmount || '0'} (${r.regFeeStatus})` : '—',
   r.registrationStatus || r.status || 'Active'
  ];
  const linesByCol = values.map((v, i) => pdf.splitTextToSize(v, cols[i].w - 2) as string[]);
  const maxLines = Math.max(...linesByCol.map(l => l.length));
  const rowHeight = Math.max(6.5, maxLines * 3.8 + 2.2);
  if (y + rowHeight > 194) {
   pdf.addPage();
   header(true);
   tableHead();
   pdf.setFont('helvetica', 'normal');
   pdf.setFontSize(7.6);
  }
  linesByCol.forEach((lines, i) => pdf.text(lines, cols[i].x + 1, y));
  y += rowHeight;
  pdf.setDrawColor(224, 231, 223);
  pdf.line(left, y - 3.6, right, y - 3.6);
 }

 const totalPages = pdf.getNumberOfPages();
 for (let i = 1; i <= totalPages; i++) {
  pdf.setPage(i);
  pdf.setFontSize(8);
  pdf.setTextColor(104, 119, 110);
  pdf.text(`Campusly Student Records | Page ${i} of ${totalPages}`, left, 203);
 }
 pdf.save(`students-${new Date().toISOString().slice(0, 10)}.pdf`);
}

async function fetchImageDataUrl(url: string): Promise<{ dataUrl: string; format: 'JPEG' | 'PNG' } | null> {
 try {
  const res = await fetch(url, { credentials: 'same-origin' });
  if (!res.ok) return null;
  const blob = await res.blob();
  const dataUrl = await new Promise<string>((resolve, reject) => {
   const reader = new FileReader();
   reader.onload = () => resolve(String(reader.result));
   reader.onerror = () => reject(reader.error);
   reader.readAsDataURL(blob);
  });
  return { dataUrl, format: blob.type === 'image/png' ? 'PNG' : 'JPEG' };
 } catch {
  return null;
 }
}

export async function downloadStudentIdCardPdf(student: Row, db: Database) {
 const { jsPDF } = await import('jspdf');
 const pdf = new jsPDF({ unit: 'mm', format: 'a4' });
 const cardW = 85.6, cardH = 54, fx = 16, bx = 110, cy = 26;

 // Front
 pdf.setDrawColor(190, 205, 193);
 pdf.setFillColor(255, 255, 255);
 pdf.roundedRect(fx, cy, cardW, cardH, 3, 3, 'FD');
 pdf.setFillColor(23, 62, 53);
 pdf.roundedRect(fx, cy, cardW, 13.5, 3, 3, 'F');
 pdf.rect(fx, cy + 7, cardW, 6.5, 'F');
 pdf.setTextColor(255, 255, 255);
 pdf.setFont('helvetica', 'bold');
 pdf.setFontSize(10.5);
 pdf.text('OAKRIDGE ACADEMY', fx + 5, cy + 6.5);
 pdf.setFont('helvetica', 'normal');
 pdf.setFontSize(6.5);
 pdf.text(`STUDENT IDENTITY CARD${student.academicYear ? `  ·  ${student.academicYear}` : ''}`, fx + 5, cy + 11);

 const px = fx + 5, py = cy + 17, pw = 21, ph = 26;
 pdf.setFillColor(237, 243, 235);
 pdf.setDrawColor(195, 210, 197);
 pdf.rect(px, py, pw, ph, 'FD');
 if (student.photoDocId) {
  const img = await fetchImageDataUrl(`/api/students/${student.id}/documents/${student.photoDocId}`);
  if (img) {
   try { pdf.addImage(img.dataUrl, img.format, px + 0.3, py + 0.3, pw - 0.6, ph - 0.6); } catch { /* fallback */ }
  }
 } else {
  const init = (student.name || 'ST').split(' ').map(s => s[0]).slice(0, 2).join('').toUpperCase();
  pdf.setTextColor(40, 93, 73);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(14);
  pdf.text(init, px + pw / 2, py + ph / 2 + 2, { align: 'center' });
 }

 const ix = px + pw + 4.5;
 pdf.setTextColor(23, 62, 53);
 pdf.setFont('helvetica', 'bold');
 pdf.setFontSize(10);
 const nameLines = pdf.splitTextToSize(student.name || 'Student', cardW - (ix - fx) - 4) as string[];
 pdf.text(nameLines.slice(0, 2), ix, py + 4);
 let dy = py + 4 + nameLines.slice(0, 2).length * 4.2 + 0.5;
 pdf.setFontSize(6.8);
 for (const [k, v] of [
  ['Adm No:', student.admissionNo || '—'],
  ['Class:', classLabel(db, student)],
  ['DOB:', student.dateOfBirth || '—'],
  ['Blood:', student.bloodGroup || '—']
 ] as [string, string][]) {
  pdf.setFont('helvetica', 'bold');
  pdf.setTextColor(96, 114, 102);
  pdf.text(k, ix, dy);
  pdf.setFont('helvetica', 'normal');
  pdf.setTextColor(32, 52, 45);
  pdf.text(v, ix + 13, dy);
  dy += 4.3;
 }

 pdf.setFillColor(237, 243, 235);
 pdf.rect(fx + 0.4, cy + cardH - 7, cardW - 0.8, 6.6, 'F');
 pdf.setFontSize(6.2);
 pdf.setTextColor(40, 93, 73);
 pdf.setFont('helvetica', 'bold');
 pdf.text(`STATUS: ${(student.registrationStatus || student.status || 'ACTIVE').toUpperCase()}`, fx + 5, cy + cardH - 2.6);
 pdf.text('VALID STUDENT ID', fx + cardW - 5, cy + cardH - 2.6, { align: 'right' });

 // Back
 pdf.setDrawColor(190, 205, 193);
 pdf.setFillColor(255, 255, 255);
 pdf.roundedRect(bx, cy, cardW, cardH, 3, 3, 'FD');
 pdf.setFillColor(23, 62, 53);
 pdf.roundedRect(bx, cy, cardW, 13.5, 3, 3, 'F');
 pdf.rect(bx, cy + 7, cardW, 6.5, 'F');
 pdf.setTextColor(255, 255, 255);
 pdf.setFont('helvetica', 'bold');
 pdf.setFontSize(10.5);
 pdf.text('OAKRIDGE ACADEMY', bx + 5, cy + 6.5);
 pdf.setFont('helvetica', 'normal');
 pdf.setFontSize(6.5);
 pdf.text('GUARDIAN & EMERGENCY DETAILS', bx + 5, cy + 11);

 let by = cy + 18;
 for (const [k, v] of [
  ['Parent:', student.fatherName || student.motherName || student.guardianName || '—'],
  ['Contact:', student.fatherPhone || student.motherPhone || student.guardianPhone || student.phone || '—'],
  ['Emergency:', `${student.emergencyContactName || '—'}${student.emergencyContactPhone ? ` (${student.emergencyContactPhone})` : ''}`],
  ['Address:', [student.currentAddress, student.city, student.state, student.postalCode].filter(Boolean).join(', ') || '—']
 ] as [string, string][]) {
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(6.8);
  pdf.setTextColor(96, 114, 102);
  pdf.text(k, bx + 5, by);
  pdf.setFont('helvetica', 'normal');
  pdf.setTextColor(32, 52, 45);
  const vLines = pdf.splitTextToSize(v, cardW - 25) as string[];
  const lines=vLines.slice(0,k==='Address:'?2:1);
  pdf.text(lines, bx + 21, by);
  by += lines.length===2?7:4.8;
 }

 if (student.allergies || student.medicalConditions) {
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(6.6);
  pdf.setTextColor(150, 59, 46);
  const med = [student.allergies ? `Allergies: ${student.allergies}` : '', student.medicalConditions ? `Medical: ${student.medicalConditions}` : ''].filter(Boolean).join(' | ');
  pdf.text((pdf.splitTextToSize(med, cardW - 10) as string[]).slice(0, 2), bx + 5, by + 1);
 }

 pdf.setDrawColor(140, 155, 145);
 pdf.line(bx + cardW - 35, cy + cardH - 9, bx + cardW - 6, cy + cardH - 9);
 pdf.setFontSize(6);
 pdf.setTextColor(96, 114, 102);
 pdf.setFont('helvetica', 'normal');
 pdf.text('Authorized Signature', bx + cardW - 20.5, cy + cardH - 5.5, { align: 'center' });
 pdf.text('Return to Oakridge Academy if found.', bx + 5, cy + cardH - 5.5);

 pdf.setTextColor(104, 119, 110);
 pdf.setFontSize(8.5);
 pdf.text('Cut along card outlines (CR80 standard: 85.6 × 54 mm).', fx, cy + cardH + 10);

 const safe = (student.admissionNo || student.name || 'student').replace(/[^a-zA-Z0-9_-]/g, '-');
 pdf.save(`id-card-${safe}.pdf`);
}
