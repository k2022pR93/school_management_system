import type { Row } from '../../shared/model';
import { formatMoney, type StaffPayrollRow, type TeacherEvaluationRow, type TeacherPerformanceSummary } from '../../shared/staff';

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

export async function downloadEmployeeIdCardPdf(teacher: Row) {
 const { jsPDF } = await import('jspdf');
 const pdf = new jsPDF({ unit: 'mm', format: 'a4' });
 const cardW = 85.6, cardH = 54, fx = 16, bx = 110, cy = 26;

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
 pdf.text(`EMPLOYEE IDENTITY CARD  ·  ${(teacher.staffType || 'Teaching').toUpperCase()}`, fx + 5, cy + 11);

 const px = fx + 5, py = cy + 17, pw = 21, ph = 26;
 pdf.setFillColor(237, 243, 235);
 pdf.setDrawColor(195, 210, 197);
 pdf.rect(px, py, pw, ph, 'FD');
 if (teacher.photoDocId) {
  const img = await fetchImageDataUrl(`/api/teachers/${teacher.id}/documents/${teacher.photoDocId}`);
  if (img) {
   try { pdf.addImage(img.dataUrl, img.format, px + 0.3, py + 0.3, pw - 0.6, ph - 0.6); } catch { /* fallback */ }
  }
 } else {
  const init = (teacher.name || 'EM').split(' ').map(s => s[0]).slice(0, 2).join('').toUpperCase();
  pdf.setTextColor(40, 93, 73);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(14);
  pdf.text(init, px + pw / 2, py + ph / 2 + 2, { align: 'center' });
 }

 const ix = px + pw + 4.5;
 pdf.setTextColor(23, 62, 53);
 pdf.setFont('helvetica', 'bold');
 pdf.setFontSize(10);
 const nameLines = pdf.splitTextToSize(teacher.name || 'Employee', cardW - (ix - fx) - 4) as string[];
 pdf.text(nameLines.slice(0, 2), ix, py + 4);
 let dy = py + 4 + nameLines.slice(0, 2).length * 4.2 + 0.5;
 pdf.setFontSize(6.7);
 for (const [k, v] of [
  ['Emp ID:', teacher.employeeId || '—'],
  ['Role:', teacher.designation || 'Teacher'],
  ['Dept:', teacher.department || teacher.subject || '—'],
  ['Blood:', teacher.bloodGroup || '—']
 ] as [string, string][]) {
  pdf.setFont('helvetica', 'bold'); pdf.setTextColor(96, 114, 102); pdf.text(k, ix, dy);
  pdf.setFont('helvetica', 'normal'); pdf.setTextColor(32, 52, 45); pdf.text(v, ix + 13, dy);
  dy += 4.3;
 }

 pdf.setFillColor(237, 243, 235);
 pdf.rect(fx + 0.4, cy + cardH - 7, cardW - 0.8, 6.6, 'F');
 pdf.setFontSize(6.2); pdf.setTextColor(40, 93, 73); pdf.setFont('helvetica', 'bold');
 pdf.text(`STATUS: ${(teacher.status || 'Active').toUpperCase()}`, fx + 5, cy + cardH - 2.6);
 pdf.text(teacher.employmentType || 'Full-Time', fx + cardW - 5, cy + cardH - 2.6, { align: 'right' });

 pdf.setDrawColor(190, 205, 193); pdf.setFillColor(255, 255, 255);
 pdf.roundedRect(bx, cy, cardW, cardH, 3, 3, 'FD');
 pdf.setFillColor(23, 62, 53); pdf.roundedRect(bx, cy, cardW, 13.5, 3, 3, 'F');
 pdf.rect(bx, cy + 7, cardW, 6.5, 'F');
 pdf.setTextColor(255, 255, 255); pdf.setFont('helvetica', 'bold'); pdf.setFontSize(10.5);
 pdf.text('OAKRIDGE ACADEMY', bx + 5, cy + 6.5);
 pdf.setFont('helvetica', 'normal'); pdf.setFontSize(6.5);
 pdf.text('CONTACT & EMERGENCY DETAILS', bx + 5, cy + 11);

 let by = cy + 18;
 for (const [k, v] of [
  ['Email:', teacher.email || '—'],
  ['Phone:', teacher.phone || '—'],
  ['Emergency:', `${teacher.emergencyContactName || '—'}${teacher.emergencyContactPhone ? ` (${teacher.emergencyContactPhone})` : ''}`],
  ['Joined:', teacher.joiningDate || '—'],
  ['Address:', [teacher.address, teacher.city, teacher.state, teacher.postalCode].filter(Boolean).join(', ') || '—']
 ] as [string, string][]) {
  pdf.setFont('helvetica', 'bold'); pdf.setFontSize(6.7); pdf.setTextColor(96, 114, 102); pdf.text(k, bx + 5, by);
  pdf.setFont('helvetica', 'normal'); pdf.setTextColor(32, 52, 45);
  const vLines = pdf.splitTextToSize(v, cardW - 25) as string[];
  pdf.text(vLines.slice(0, 1), bx + 21, by);
  by += 4.8;
 }

 pdf.setDrawColor(140, 155, 145); pdf.line(bx + cardW - 35, cy + cardH - 9, bx + cardW - 6, cy + cardH - 9);
 pdf.setFontSize(6); pdf.setTextColor(96, 114, 102); pdf.setFont('helvetica', 'normal');
 pdf.text('Authorized Signature', bx + cardW - 20.5, cy + cardH - 5.5, { align: 'center' });
 pdf.text('Property of Oakridge Academy.', bx + 5, cy + cardH - 5.5);
 pdf.setFontSize(8.5); pdf.text('Cut along card outlines (CR80 standard: 85.6 × 54 mm).', fx, cy + cardH + 10);

 pdf.save(`employee-id-${(teacher.employeeId || teacher.name || 'employee').replace(/[^a-zA-Z0-9_-]/g, '-')}.pdf`);
}

export async function downloadPayslipPdf(teacher: Row, payroll: StaffPayrollRow) {
 const { jsPDF } = await import('jspdf');
 const pdf = new jsPDF({ unit: 'mm', format: 'a4' });
 const left = 16, right = 194, w = 210;

 pdf.setFillColor(23, 62, 53); pdf.rect(0, 0, w, 30, 'F');
 pdf.setTextColor(255, 255, 255); pdf.setFont('helvetica', 'bold'); pdf.setFontSize(18);
 pdf.text('Oakridge Academy', left, 14);
 pdf.setFont('helvetica', 'normal'); pdf.setFontSize(10.5);
 pdf.text(`SALARY PAYSLIP — ${payroll.month}`, left, 22);
 pdf.text(`Status: ${payroll.status.toUpperCase()}`, right, 22, { align: 'right' });

 let y = 42;
 pdf.setTextColor(32, 52, 45); pdf.setFontSize(10);
 const metaLeft: [string, string][] = [['Employee Name', teacher.name || '—'], ['Employee ID', teacher.employeeId || '—'], ['Designation', teacher.designation || 'Teacher'], ['Department', teacher.department || teacher.subject || '—']];
 const metaRight: [string, string][] = [['Working Days', String(payroll.workingDays)], ['Present / Paid Leave', `${payroll.presentDays} / ${payroll.paidLeaveDays}`], ['Unpaid Leave Days', String(payroll.unpaidLeaveDays)], ['Bank / Account', teacher.bankName ? `${teacher.bankName} (${teacher.accountNo || '—'})` : '—']];
 for (let i = 0; i < metaLeft.length; i++) {
  pdf.setFont('helvetica', 'bold'); pdf.text(metaLeft[i][0] + ':', left, y);
  pdf.setFont('helvetica', 'normal'); pdf.text(metaLeft[i][1], left + 38, y);
  pdf.setFont('helvetica', 'bold'); pdf.text(metaRight[i][0] + ':', 112, y);
  pdf.setFont('helvetica', 'normal'); pdf.text(metaRight[i][1], 152, y);
  y += 7;
 }

 y += 6;
 pdf.setFillColor(237, 243, 235); pdf.rect(left, y - 5, right - left, 9, 'F');
 pdf.setFont('helvetica', 'bold'); pdf.setFontSize(9.5);
 pdf.text('Earnings', left + 3, y + 1); pdf.text('Amount', 98, y + 1, { align: 'right' });
 pdf.text('Deductions', 110, y + 1); pdf.text('Amount', right - 3, y + 1, { align: 'right' });
 y += 11;

 const earnings: [string, number][] = [['Basic Salary', payroll.basicSalary], ['HRA', payroll.hra], ['Allowances', payroll.allowances], ['', 0]];
 const deductions: [string, number][] = [['PF Deduction', payroll.pfDeduction], ['Tax (TDS)', payroll.taxDeduction], ['Other Deductions', payroll.otherDeduction], ['Unpaid Leave Deduction', payroll.leaveDeduction]];
 pdf.setFont('helvetica', 'normal');
 for (let i = 0; i < 4; i++) {
  if (earnings[i][0]) { pdf.text(earnings[i][0], left + 3, y); pdf.text(formatMoney(earnings[i][1]), 98, y, { align: 'right' }); }
  pdf.text(deductions[i][0], 110, y); pdf.text(formatMoney(deductions[i][1]), right - 3, y, { align: 'right' });
  y += 7; pdf.setDrawColor(230, 236, 229); pdf.line(left, y - 4, right, y - 4);
 }

 y += 3;
 pdf.setFont('helvetica', 'bold');
 pdf.text('Gross Earnings', left + 3, y); pdf.text(formatMoney(payroll.grossSalary), 98, y, { align: 'right' });
 pdf.text('Total Deductions', 110, y); pdf.text(formatMoney(payroll.totalDeductions), right - 3, y, { align: 'right' });
 y += 14;
 pdf.setFillColor(226, 239, 223); pdf.roundedRect(left, y - 7, right - left, 16, 2, 2, 'F');
 pdf.setFontSize(13); pdf.setTextColor(23, 62, 53);
 pdf.text('Net Payable Salary', left + 5, y + 3); pdf.text(`INR ${formatMoney(payroll.netSalary)}`, right - 5, y + 3, { align: 'right' });
 y += 22;
 pdf.setFontSize(9.5); pdf.setTextColor(65, 84, 71); pdf.setFont('helvetica', 'normal');
 pdf.text(payroll.status === 'Paid' ? `Payment Mode: ${payroll.paymentMode}   |   Paid Date: ${payroll.paidDate}   |   Ref: ${payroll.referenceNo}` : 'Payment Status: Pending disbursement.', left, y);
 pdf.setFontSize(8.5); pdf.setTextColor(104, 119, 110); pdf.text('Computer-generated payslip from Campusly.', left, 282);
 pdf.save(`payslip-${(teacher.employeeId || teacher.name || 'staff').replace(/[^a-zA-Z0-9_-]/g, '-')}-${payroll.month}.pdf`);
}

export async function downloadPerformanceReportPdf(teacher: Row, summary: TeacherPerformanceSummary, evaluations: TeacherEvaluationRow[], year: string) {
 const { jsPDF } = await import('jspdf');
 const pdf = new jsPDF({ unit: 'mm', format: 'a4' });
 const left = 16, right = 194, w = 210;

 pdf.setFillColor(23, 62, 53); pdf.rect(0, 0, w, 30, 'F');
 pdf.setTextColor(255, 255, 255); pdf.setFont('helvetica', 'bold'); pdf.setFontSize(18);
 pdf.text('Oakridge Academy', left, 14);
 pdf.setFont('helvetica', 'normal'); pdf.setFontSize(10.5);
 pdf.text(`Teacher Performance Report${year ? ` · ${year}` : ''}`, left, 22);

 let y = 42;
 pdf.setTextColor(32, 52, 45); pdf.setFont('helvetica', 'bold'); pdf.setFontSize(14);
 pdf.text(teacher.name || 'Teacher', left, y); y += 6;
 pdf.setFont('helvetica', 'normal'); pdf.setFontSize(10);
 pdf.text(`${teacher.employeeId || '—'}  |  ${teacher.designation || 'Teacher'}  |  ${teacher.department || teacher.subject || '—'}`, left, y); y += 11;

 pdf.setFillColor(237, 243, 235); pdf.roundedRect(left, y - 5, right - left, 24, 2, 2, 'F');
 pdf.setFont('helvetica', 'bold'); pdf.setFontSize(9.5);
 pdf.text(`Attendance Rate: ${summary.attendanceRate}% (${summary.totalAttendanceDays} days)`, left + 4, y + 3);
 pdf.text(`Weekly Periods: ${summary.weeklyPeriods}`, 110, y + 3);
 pdf.text(`Assigned Classes: ${summary.assignedClasses}  |  Subjects: ${summary.assignedSubjects}`, left + 4, y + 11);
 pdf.text(`Avg Student Score: ${summary.avgStudentScore !== null ? summary.avgStudentScore + '%' : '—'}`, 110, y + 11);
 y += 30;

 pdf.setFont('helvetica', 'bold'); pdf.setFontSize(12);
 pdf.text(`Evaluations (${evaluations.length})${summary.avgEvaluationRating !== null ? ` — Avg ${summary.avgEvaluationRating} / 5` : ''}`, left, y);
 y += 8; pdf.setFontSize(9.5);
 for (const ev of evaluations) {
  if (y > 250) { pdf.addPage(); y = 22; }
  pdf.setFillColor(246, 249, 244); pdf.roundedRect(left, y - 4, right - left, 28, 2, 2, 'F');
  pdf.setFont('helvetica', 'bold'); pdf.text(`${ev.period} (${ev.academicYear}) — Overall: ${ev.overallRating} / 5`, left + 4, y + 2);
  pdf.setFont('helvetica', 'normal');
  pdf.text(`Punctuality: ${ev.punctuality} | Teaching: ${ev.teachingQuality} | Subject: ${ev.subjectKnowledge} | Engagement: ${ev.studentEngagement} | Professionalism: ${ev.professionalism}`, left + 4, y + 8);
  if (ev.strengths) pdf.text(`Strengths: ${ev.strengths.slice(0, 95)}`, left + 4, y + 14);
  if (ev.improvements) pdf.text(`Improvements: ${ev.improvements.slice(0, 95)}`, left + 4, y + 20);
  y += 34;
 }
 if (!evaluations.length) { pdf.setFont('helvetica', 'normal'); pdf.text('No formal evaluations recorded for this period.', left, y); }
 pdf.setFontSize(8.5); pdf.setTextColor(104, 119, 110); pdf.text('Campusly Teacher Performance Report', left, 282);
 pdf.save(`performance-${(teacher.employeeId || teacher.name || 'teacher').replace(/[^a-zA-Z0-9_-]/g, '-')}${year ? '-' + year : ''}.pdf`);
}
