import type { Database, Row } from '../../shared/model';
import { formatCurrency, type DefaulterRow, type FeePaymentRow, type PendingFeeReportRow } from '../../shared/fees';

function csvCell(value: unknown): string {
 let text = String(value ?? '');
 if (/^[=+\-@\t\r]/.test(text)) text = "'" + text;
 return `"${text.replace(/"/g, '""')}"`;
}

function downloadCsv(filename: string, headers: string[], rows: unknown[][]) {
 const lines = [headers.map(csvCell).join(','), ...rows.map(r => r.map(csvCell).join(','))];
 const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
 const url = URL.createObjectURL(blob);
 const a = document.createElement('a');
 a.href = url; a.download = filename;
 document.body.appendChild(a); a.click(); a.remove();
 URL.revokeObjectURL(url);
}

export function exportPendingFeesCsv(rows: PendingFeeReportRow[], db: Database) {
 downloadCsv(
  `pending-fees-${new Date().toISOString().slice(0, 10)}.csv`,
  ['Student', 'Class', 'Academic Year', 'Total Fees', 'Paid', 'Discounts', 'Pending Fines', 'Pending Balance', 'Pending Items'],
  rows.map(r => {
   const c = db.classes.find(x => x.id === r.classId);
   return [r.studentName, c ? `${c.name} · ${c.section}` : '—', r.academicYear, r.totalFeeAmount, r.paidAmount, r.discountTotal, r.finePending, r.pendingAmount, r.pendingItems];
  })
 );
}

export function exportDefaultersCsv(rows: DefaulterRow[], db: Database) {
 downloadCsv(
  `fee-defaulters-${new Date().toISOString().slice(0, 10)}.csv`,
  ['Student', 'Class', 'Contact', 'Type', 'Description', 'Due Date', 'Days Overdue', 'Amount Due'],
  rows.map(r => {
   const c = db.classes.find(x => x.id === r.classId);
   return [r.studentName, c ? `${c.name} · ${c.section}` : '—', r.contact, r.itemType, r.description, r.dueDate, r.daysOverdue, r.amount];
  })
 );
}

export async function downloadFeeReceiptPdf(payment: FeePaymentRow, student: Row | undefined, db: Database) {
 const { jsPDF } = await import('jspdf');
 const pdf = new jsPDF({ unit: 'mm', format: 'a4' });
 const left = 16, right = 194, w = 210;

 pdf.setFillColor(23, 62, 53); pdf.rect(0, 0, w, 29, 'F');
 pdf.setTextColor(255, 255, 255); pdf.setFont('helvetica', 'bold'); pdf.setFontSize(18);
 pdf.text('Oakridge Academy', left, 13);
 pdf.setFont('helvetica', 'normal'); pdf.setFontSize(10.5);
 pdf.text('OFFICIAL FEE PAYMENT RECEIPT', left, 21);
 pdf.text(`Receipt No: ${payment.receiptNo}`, right, 13, { align: 'right' });
 pdf.text(`Status: ${payment.status.toUpperCase()}`, right, 21, { align: 'right' });

 const cls = student ? db.classes.find(c => c.id === student.classId) : undefined;
 let y = 42;
 pdf.setTextColor(32, 52, 45); pdf.setFontSize(10);
 const pairs: [string, string, string, string][] = [
  ['Student', student?.name || 'Student', 'Paid Date', payment.paidDate],
  ['Class', cls ? `${cls.name} · ${cls.section}` : '—', 'Academic Year', payment.academicYear],
  ['Payment Mode', payment.paymentMode, 'Ref / Txn No', payment.referenceNo || payment.chequeNo || '—']
 ];
 for (const [k1, v1, k2, v2] of pairs) {
  pdf.setFont('helvetica', 'bold'); pdf.text(`${k1}:`, left, y);
  pdf.setFont('helvetica', 'normal'); pdf.text(v1, left + 30, y);
  pdf.setFont('helvetica', 'bold'); pdf.text(`${k2}:`, 116, y);
  pdf.setFont('helvetica', 'normal'); pdf.text(v2, 148, y);
  y += 7;
 }
 if (payment.paymentMode === 'Cheque' && payment.bankName) {
  pdf.setFont('helvetica', 'bold'); pdf.text('Bank:', left, y);
  pdf.setFont('helvetica', 'normal'); pdf.text(payment.bankName, left + 30, y);
  y += 7;
 }

 y += 5;
 pdf.setFillColor(237, 243, 235); pdf.rect(left, y - 5, right - left, 9, 'F');
 pdf.setFont('helvetica', 'bold');
 pdf.text('Description', left + 3, y + 1);
 pdf.text('Amount (INR)', right - 3, y + 1, { align: 'right' });
 y += 11;

 pdf.setFont('helvetica', 'normal');
 pdf.text(payment.description, left + 3, y);
 pdf.text(formatCurrency(payment.amount), right - 3, y, { align: 'right' }); y += 7;
 if (payment.discountAmount > 0) {
  pdf.text('Less: Discount / Scholarship', left + 3, y);
  pdf.text(`-${formatCurrency(payment.discountAmount)}`, right - 3, y, { align: 'right' }); y += 7;
 }
 if (payment.fineAmount > 0) {
  pdf.text('Add: Late Fee / Fine', left + 3, y);
  pdf.text(formatCurrency(payment.fineAmount), right - 3, y, { align: 'right' }); y += 7;
 }

 y += 4;
 pdf.setFillColor(226, 239, 223); pdf.roundedRect(left, y - 6, right - left, 14, 2, 2, 'F');
 pdf.setFont('helvetica', 'bold'); pdf.setFontSize(12); pdf.setTextColor(23, 62, 53);
 pdf.text('Net Amount Paid', left + 4, y + 3);
 pdf.text(`INR ${formatCurrency(payment.netAmount)}`, right - 4, y + 3, { align: 'right' });

 y += 18;
 pdf.setFont('helvetica', 'normal'); pdf.setFontSize(9); pdf.setTextColor(100, 115, 105);
 if (payment.notes) { pdf.text(`Notes: ${payment.notes}`, left, y); y += 7; }
 pdf.text(`Received by: ${payment.receivedBy || 'School Accounts'}`, left, y);
 pdf.text('Computer-generated receipt from Campusly.', left, 282);
 pdf.save(`receipt-${payment.receiptNo}.pdf`);
}

export async function downloadDailyCollectionPdf(report: {
 startDate: string; endDate: string; grossCollected: number; totalRefunds: number;
 netCollection: number; byMode: Record<string, number>; payments: FeePaymentRow[];
}, db: Database) {
 const { jsPDF } = await import('jspdf');
 const pdf = new jsPDF({ unit: 'mm', format: 'a4' });
 const left = 14, right = 196, w = 210;

 pdf.setFillColor(23, 62, 53); pdf.rect(0, 0, w, 27, 'F');
 pdf.setTextColor(255, 255, 255); pdf.setFont('helvetica', 'bold'); pdf.setFontSize(16);
 pdf.text('Oakridge Academy — Daily Collection Report', left, 12);
 pdf.setFont('helvetica', 'normal'); pdf.setFontSize(9.5);
 pdf.text(`Period: ${report.startDate}${report.endDate !== report.startDate ? ` to ${report.endDate}` : ''}`, left, 20);

 let y = 37;
 pdf.setFillColor(237, 243, 235); pdf.roundedRect(left, y - 5, right - left, 19, 2, 2, 'F');
 pdf.setTextColor(32, 52, 45); pdf.setFont('helvetica', 'bold'); pdf.setFontSize(9.5);
 pdf.text(`Gross Collected: INR ${formatCurrency(report.grossCollected)}`, left + 4, y + 3);
 pdf.text(`Refunds: INR ${formatCurrency(report.totalRefunds)}`, 82, y + 3);
 pdf.text(`Net Collection: INR ${formatCurrency(report.netCollection)}`, right - 4, y + 3, { align: 'right' });
 pdf.setFont('helvetica', 'normal'); pdf.setFontSize(8.5);
 pdf.text(Object.entries(report.byMode).map(([k, v]) => `${k}: ${formatCurrency(v)}`).join('   |   '), left + 4, y + 10);
 y += 22;

 pdf.setFont('helvetica', 'bold'); pdf.setFontSize(8.5);
 pdf.text('Receipt', left, y); pdf.text('Student', 46, y); pdf.text('Mode', 110, y); pdf.text('Date', 135, y); pdf.text('Status', 160, y); pdf.text('Net', right, y, { align: 'right' });
 y += 6; pdf.setFont('helvetica', 'normal');
 for (const p of report.payments) {
  if (y > 276) { pdf.addPage(); y = 20; }
  const sName = db.students.find(s => s.id === p.studentId)?.name || 'Student';
  pdf.text(p.receiptNo, left, y);
  pdf.text(sName.slice(0, 28), 46, y);
  pdf.text(p.paymentMode, 110, y);
  pdf.text(p.paidDate, 135, y);
  pdf.text(p.status, 160, y);
  pdf.text(formatCurrency(p.netAmount), right, y, { align: 'right' });
  y += 6;
 }
 pdf.save(`daily-collection-${report.startDate}.pdf`);
}
