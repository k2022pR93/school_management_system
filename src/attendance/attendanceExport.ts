import type { Database } from '../../shared/model';
import type { AttendanceStats, MonthlyStaffReportRow, MonthlyStudentReportRow } from '../../shared/attendance';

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

export function exportMonthlyStudentsCsv(rows: MonthlyStudentReportRow[], month: string, db: Database) {
 downloadCsv(
  `student-attendance-${month}.csv`,
  ['Student', 'Admission No', 'Class', 'Present', 'Absent', 'Late', 'Half Day', 'Total Days', 'Attendance %', 'Contact'],
  rows.map(r => {
   const c = db.classes.find(x => x.id === r.classId);
   return [r.studentName, r.admissionNo || '—', c ? `${c.name} · ${c.section}` : '—', r.stats.present, r.stats.absent, r.stats.late, r.stats.halfDay, r.stats.total, `${r.stats.percentage}%`, r.contact || '—'];
  })
 );
}

export function exportMonthlyStaffCsv(rows: MonthlyStaffReportRow[], month: string) {
 downloadCsv(
  `staff-attendance-${month}.csv`,
  ['Name', 'Employee ID', 'Type', 'Designation', 'Present', 'Absent', 'Late', 'Half Day', 'On Leave', 'Total Days', 'Attendance %'],
  rows.map(r => [r.teacherName, r.employeeId || '—', r.staffType, r.designation, r.stats.present, r.stats.absent, r.stats.late, r.stats.halfDay, r.stats.onLeave, r.stats.total, `${r.stats.percentage}%`])
 );
}

export function exportLowAlertsCsv(
 alerts: { studentName: string; admissionNo: string; classId: string; parentName: string; phone: string; stats: AttendanceStats }[],
 threshold: number,
 db: Database
) {
 downloadCsv(
  `low-attendance-alerts-${new Date().toISOString().slice(0, 10)}.csv`,
  ['Student', 'Admission No', 'Class', 'Threshold %', 'Attendance %', 'Present', 'Absent', 'Late', 'Half Day', 'Total Days', 'Parent', 'Phone'],
  alerts.map(a => {
   const c = db.classes.find(x => x.id === a.classId);
   return [a.studentName, a.admissionNo || '—', c ? `${c.name} · ${c.section}` : '—', `${threshold}%`, `${a.stats.percentage}%`, a.stats.present, a.stats.absent, a.stats.late, a.stats.halfDay, a.stats.total, a.parentName, a.phone || '—'];
  })
 );
}

export async function downloadMonthlyStudentsPdf(rows: MonthlyStudentReportRow[], month: string, db: Database, threshold: number) {
 const { jsPDF } = await import('jspdf');
 const pdf = new jsPDF({ unit: 'mm', format: 'a4' });
 const left = 14, right = 196, w = 210;

 pdf.setFillColor(23, 62, 53); pdf.rect(0, 0, w, 26, 'F');
 pdf.setTextColor(255, 255, 255); pdf.setFont('helvetica', 'bold'); pdf.setFontSize(15);
 pdf.text('Oakridge Academy — Monthly Attendance Report', left, 12);
 pdf.setFont('helvetica', 'normal'); pdf.setFontSize(9.5);
 pdf.text(`Month: ${month}   |   Low Attendance Threshold: ${threshold}%   |   Students: ${rows.length}`, left, 19);

 let y = 36;
 pdf.setTextColor(32, 52, 45); pdf.setFont('helvetica', 'bold'); pdf.setFontSize(8.5);
 pdf.text('Student', left, y); pdf.text('Class', 72, y); pdf.text('P', 112, y); pdf.text('A', 124, y);
 pdf.text('L', 136, y); pdf.text('HD', 148, y); pdf.text('Total', 162, y); pdf.text('Rate', right, y, { align: 'right' });
 y += 6; pdf.setFont('helvetica', 'normal');
 for (const r of rows) {
  if (y > 276) { pdf.addPage(); y = 20; }
  const c = db.classes.find(x => x.id === r.classId);
  pdf.text(r.studentName.slice(0, 30), left, y);
  pdf.text((c ? `${c.name} ${c.section}` : '—').slice(0, 20), 72, y);
  pdf.text(String(r.stats.present), 112, y);
  pdf.text(String(r.stats.absent), 124, y);
  pdf.text(String(r.stats.late), 136, y);
  pdf.text(String(r.stats.halfDay), 148, y);
  pdf.text(String(r.stats.total), 162, y);
  pdf.setTextColor(r.stats.total > 0 && r.stats.percentage < threshold ? 180 : 32, r.stats.total > 0 && r.stats.percentage < threshold ? 35 : 52, r.stats.total > 0 && r.stats.percentage < threshold ? 24 : 45);
  pdf.text(r.stats.total ? `${r.stats.percentage}%` : '—', right, y, { align: 'right' });
  pdf.setTextColor(32, 52, 45);
  y += 6;
 }
 pdf.save(`attendance-report-${month}.pdf`);
}
