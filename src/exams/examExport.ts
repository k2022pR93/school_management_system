import type { Database } from '../../shared/model';
import type { ExamRow, GradeScaleRow, StudentResultRow } from '../../shared/exams';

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

export function exportExamResultsCsv(exam: ExamRow, results: StudentResultRow[], db: Database, mode: 'all' | 'passfail' = 'all') {
 const rows = mode === 'passfail' ? results : results;
 downloadCsv(
  `${exam.name.replace(/[^a-zA-Z0-9]+/g, '-').toLowerCase()}-${mode === 'passfail' ? 'pass-fail' : 'results'}.csv`,
  ['Rank', 'Student', 'Admission No', 'Class', 'Total Obtained', 'Total Max', 'Percentage', 'Grade', 'GPA', 'Result', 'Failed Subjects', 'Absent Subjects'],
  rows.map(r => {
   const c = db.classes.find(x => x.id === r.classId);
   return [r.rank, r.studentName, r.admissionNo || '—', c ? `${c.name} · ${c.section}` : '—', r.totalObtained, r.totalMax, `${r.percentage}%`, r.grade, r.gpa, r.resultStatus, r.failedSubjects.join('; ') || '—', r.absentSubjects.join('; ') || '—'];
  })
 );
}

export async function downloadExamMarksheetPdf(
 exam: ExamRow,
 result: StudentResultRow,
 scales: GradeScaleRow[],
 db: Database
) {
 const { jsPDF } = await import('jspdf');
 const pdf = new jsPDF({ unit: 'mm', format: 'a4' });
 const left = 14, right = 196, w = 210;
 const cls = db.classes.find(c => c.id === result.classId);

 // Header
 pdf.setFillColor(23, 62, 53); pdf.rect(0, 0, w, 30, 'F');
 pdf.setTextColor(255, 255, 255); pdf.setFont('helvetica', 'bold'); pdf.setFontSize(17);
 pdf.text('Oakridge Academy', left, 13);
 pdf.setFont('helvetica', 'normal'); pdf.setFontSize(10);
 pdf.text(`OFFICIAL MARKSHEET & REPORT CARD — ${exam.name.toUpperCase()} (${exam.academicYear})`, left, 22);
 pdf.text(`Result: ${result.resultStatus}`, right, 13, { align: 'right' });
 pdf.text(`Rank: #${result.rank}`, right, 22, { align: 'right' });

 // Student Info
 let y = 42;
 pdf.setTextColor(32, 52, 45); pdf.setFontSize(10);
 const info: [string, string, string, string][] = [
  ['Student Name', result.studentName, 'Admission No', result.admissionNo || '—'],
  ['Class', cls ? `${cls.name} · ${cls.section}` : '—', 'Exam Type', exam.examType],
  ['Parent / Guardian', result.parentName, 'Pass Threshold', `${exam.passPercentage}%`]
 ];
 for (const [k1, v1, k2, v2] of info) {
  pdf.setFont('helvetica', 'bold'); pdf.text(`${k1}:`, left, y);
  pdf.setFont('helvetica', 'normal'); pdf.text(v1, left + 34, y);
  pdf.setFont('helvetica', 'bold'); pdf.text(`${k2}:`, 116, y);
  pdf.setFont('helvetica', 'normal'); pdf.text(v2, 150, y);
  y += 7;
 }

 // Summary band
 y += 3;
 pdf.setFillColor(result.passed ? 226 : 253, result.passed ? 239 : 235, result.passed ? 223 : 235);
 pdf.roundedRect(left, y - 4, right - left, 16, 2, 2, 'F');
 pdf.setFont('helvetica', 'bold'); pdf.setFontSize(10.5);
 pdf.text(`Total: ${result.totalObtained} / ${result.totalMax}`, left + 4, y + 6);
 pdf.text(`Percentage: ${result.percentage}%`, 68, y + 6);
 pdf.text(`Grade: ${result.grade} (GPA ${result.gpa})`, 118, y + 6);
 pdf.text(`Rank: #${result.rank}`, right - 4, y + 6, { align: 'right' });
 y += 22;

 // Table Header
 pdf.setFillColor(237, 243, 235); pdf.rect(left, y - 5, right - left, 9, 'F');
 pdf.setFont('helvetica', 'bold'); pdf.setFontSize(8.5);
 pdf.text('Subject', left + 2, y + 1);
 pdf.text('Theory', 68, y + 1);
 pdf.text('Practical', 88, y + 1);
 pdf.text('Internal', 109, y + 1);
 pdf.text('Total', 129, y + 1);
 pdf.text('%', 150, y + 1);
 pdf.text('Grade', 164, y + 1);
 pdf.text('Result', right - 2, y + 1, { align: 'right' });
 y += 10;

 pdf.setFont('helvetica', 'normal'); pdf.setFontSize(8.5);
 for (const m of result.subjects) {
  if (y > 258) { pdf.addPage(); y = 20; }
  pdf.text(m.subject.slice(0, 26), left + 2, y);
  pdf.text(m.isAbsent ? 'AB' : `${m.theoryMarks}/${m.theoryMax}`, 68, y);
  pdf.text(m.isAbsent ? 'AB' : `${m.practicalMarks}/${m.practicalMax}`, 88, y);
  pdf.text(m.isAbsent ? 'AB' : `${m.internalMarks}/${m.internalMax}`, 109, y);
  pdf.text(m.isAbsent ? 'AB' : `${m.totalObtained}/${m.totalMax}`, 129, y);
  pdf.text(m.isAbsent ? '—' : `${m.percentage}%`, 150, y);
  pdf.text(m.grade, 164, y);
  pdf.text(m.isAbsent ? 'AB' : m.passed ? 'PASS' : 'FAIL', right - 2, y, { align: 'right' });
  y += 7;
  pdf.setDrawColor(225, 231, 222); pdf.line(left, y - 4, right, y - 4);
 }

 y += 6;
 pdf.setFont('helvetica', 'bold'); pdf.setFontSize(9.5);
 pdf.text(`Remarks: ${result.remarks}`, left, y);
 y += 10;

 pdf.setFont('helvetica', 'normal'); pdf.setFontSize(8); pdf.setTextColor(95, 110, 100);
 pdf.text('Grading Scale: ' + scales.map(s => `${s.label} (${s.minPercent}-${s.maxPercent}%)`).join('  |  '), left, y);
 y += 22;
 pdf.setTextColor(32, 52, 45);
 pdf.line(left, y, left + 50, y); pdf.text('Class Teacher', left, y + 5);
 pdf.line(82, y, 132, y); pdf.text('Controller of Exams', 82, y + 5);
 pdf.line(right - 50, y, right, y); pdf.text('Principal', right - 50, y + 5);
 pdf.setTextColor(110, 125, 115); pdf.setFontSize(8);
 pdf.text('Computer-generated marksheet from Campusly.', left, 285);

 const safe = result.studentName.replace(/[^a-zA-Z0-9]+/g, '-').toLowerCase();
 pdf.save(`marksheet-${safe}-${exam.name.replace(/[^a-zA-Z0-9]+/g, '-').toLowerCase()}.pdf`);
}

export async function downloadClassResultsPdf(exam: ExamRow, results: StudentResultRow[], db: Database) {
 const { jsPDF } = await import('jspdf');
 const pdf = new jsPDF({ unit: 'mm', format: 'a4' });
 const left = 14, right = 196, w = 210;
 pdf.setFillColor(23, 62, 53); pdf.rect(0, 0, w, 25, 'F');
 pdf.setTextColor(255, 255, 255); pdf.setFont('helvetica', 'bold'); pdf.setFontSize(15);
 pdf.text(`${exam.name} — Result Sheet (${exam.academicYear})`, left, 12);
 pdf.setFont('helvetica', 'normal'); pdf.setFontSize(9.5);
 const passed = results.filter(r => r.resultStatus === 'PASS').length;
 pdf.text(`Students: ${results.length}   |   Passed: ${passed}   |   Failed: ${results.filter(r => r.resultStatus === 'FAIL').length}   |   Pass Rate: ${results.length ? Math.round((passed / results.length) * 1000) / 10 : 0}%`, left, 19);

 let y = 35;
 pdf.setTextColor(32, 52, 45); pdf.setFont('helvetica', 'bold'); pdf.setFontSize(8.5);
 pdf.text('Rank', left, y); pdf.text('Student', 28, y); pdf.text('Class', 86, y); pdf.text('Total', 124, y);
 pdf.text('%', 148, y); pdf.text('Grade', 164, y); pdf.text('Result', right, y, { align: 'right' });
 y += 6; pdf.setFont('helvetica', 'normal');
 for (const r of results) {
  if (y > 276) { pdf.addPage(); y = 20; }
  const c = db.classes.find(x => x.id === r.classId);
  pdf.text(`#${r.rank}`, left, y);
  pdf.text(r.studentName.slice(0, 28), 28, y);
  pdf.text((c ? `${c.name} ${c.section}` : '—').slice(0, 20), 86, y);
  pdf.text(`${r.totalObtained}/${r.totalMax}`, 124, y);
  pdf.text(`${r.percentage}%`, 148, y);
  pdf.text(r.grade, 164, y);
  pdf.text(r.resultStatus, right, y, { align: 'right' });
  y += 6;
 }
 pdf.save(`class-results-${exam.name.replace(/[^a-zA-Z0-9]+/g, '-').toLowerCase()}.pdf`);
}
