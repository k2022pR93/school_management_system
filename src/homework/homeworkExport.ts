import type { Database } from '../../shared/model';
import type { PendingHomeworkReportRow } from '../../shared/homework';

function csvCell(value: unknown): string {
 let text = String(value ?? '');
 if (/^[=+\-@\t\r]/.test(text)) text = "'" + text;
 return `"${text.replace(/"/g, '""')}"`;
}

export function exportPendingHomeworkCsv(rows: PendingHomeworkReportRow[], db: Database) {
 const headers = ['Homework', 'Class', 'Subject', 'Due Date', 'Overdue', 'Student', 'Admission No', 'Status', 'Parent', 'Phone'];
 const data = rows.map(r => {
  const c = db.classes.find(x => x.id === r.classId);
  return [r.title, c ? `${c.name} · ${c.section}` : '—', r.subject, r.dueDate, r.isOverdue ? 'Yes' : 'No', r.studentName, r.admissionNo || '—', r.status, r.parentName, r.phone || '—'];
 });
 const lines = [headers.map(csvCell).join(','), ...data.map(row => row.map(csvCell).join(','))];
 const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
 const url = URL.createObjectURL(blob);
 const a = document.createElement('a');
 a.href = url; a.download = `pending-homework-${new Date().toISOString().slice(0, 10)}.csv`;
 document.body.appendChild(a); a.click(); a.remove();
 URL.revokeObjectURL(url);
}
