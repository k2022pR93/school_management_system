import type { LibraryIssueRow } from '../../shared/library';

function csvCell(value: unknown): string {
 let text = String(value ?? '');
 if (/^[=+\-@\t\r]/.test(text)) text = "'" + text;
 return `"${text.replace(/"/g, '""')}"`;
}

export function exportLibraryIssuesCsv(filename: string, rows: LibraryIssueRow[]) {
 const headers = ['Book', 'ISBN', 'Member', 'Type', 'Card No', 'Issue Date', 'Due Date', 'Return Date', 'Status', 'Days Overdue', 'Fine / Charge', 'Fine Paid', 'Notes'];
 const data = rows.map(r => [
  r.bookTitle || '—', r.bookIsbn || '—', r.memberName || '—', r.memberType,
  r.cardNo || '—', r.issueDate, r.dueDate, r.returnDate || '—', r.status,
  r.daysOverdue || 0, r.computedFine ?? r.fineAmount, r.finePaid ? 'Yes' : 'No', r.notes || '—'
 ]);
 const lines = [headers.map(csvCell).join(','), ...data.map(row => row.map(csvCell).join(','))];
 const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
 const url = URL.createObjectURL(blob);
 const a = document.createElement('a');
 a.href = url; a.download = filename;
 document.body.appendChild(a); a.click(); a.remove();
 URL.revokeObjectURL(url);
}
