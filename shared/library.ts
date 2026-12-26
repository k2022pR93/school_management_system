export const BOOK_STATUSES = ['Active', 'Archived'] as const;
export const CARD_MEMBER_TYPES = ['student', 'teacher'] as const;
export const CARD_STATUSES = ['Active', 'Suspended', 'Expired'] as const;
export const ISSUE_STATUSES = ['Issued', 'Returned', 'Lost', 'Damaged'] as const;

export interface LibrarySettings {
 id: string;
 finePerDay: number;
 studentLoanDays: number;
 teacherLoanDays: number;
 studentMaxBooks: number;
 teacherMaxBooks: number;
}

export interface LibraryCategoryRow {
 id: string;
 name: string;
 description: string;
 bookCount?: number;
}

export interface LibraryBookRow {
 id: string;
 title: string;
 author: string;
 isbn: string;
 publisher: string;
 edition: string;
 categoryId: string | null;
 categoryName?: string;
 shelfLocation: string;
 totalCopies: number;
 availableCopies: number;
 price: number;
 status: (typeof BOOK_STATUSES)[number];
 createdAt: string;
}

export interface LibraryCardRow {
 id: string;
 cardNo: string;
 memberType: (typeof CARD_MEMBER_TYPES)[number];
 memberId: string;
 memberName?: string;
 memberMeta?: string;
 maxBooks: number;
 issuedDate: string;
 expiryDate: string;
 status: (typeof CARD_STATUSES)[number];
 activeLoans?: number;
}

export interface LibraryIssueRow {
 id: string;
 bookId: string;
 bookTitle?: string;
 bookIsbn?: string;
 cardId: string | null;
 memberType: (typeof CARD_MEMBER_TYPES)[number];
 memberId: string;
 memberName?: string;
 cardNo?: string;
 issueDate: string;
 dueDate: string;
 returnDate: string;
 status: (typeof ISSUE_STATUSES)[number];
 fineAmount: number;
 finePaid: boolean;
 damageCharge: number;
 notes: string;
 issuedBy: string;
 daysOverdue?: number;
 computedFine?: number;
}

export function normalizeIsbn(raw: string): string {
 return raw.replace(/[\s-]+/g, '').toUpperCase();
}

export function isValidIsbn(raw: string): boolean {
 const s = normalizeIsbn(raw);
 if (!s) return true; // optional ISBN allowed
 return /^(?:\d{9}[\dX]|\d{13})$/.test(s);
}

export function formatLibraryCardNo(memberType: 'student' | 'teacher', year: string, seq: number): string {
 const tag = memberType === 'teacher' ? 'T' : 'S';
 const yr = /^\d{4}/.test(year) ? year.slice(0, 4) : String(new Date().getFullYear());
 return `LIB-${tag}-${yr}-${String(seq).padStart(4, '0')}`;
}

export function daysBetweenDates(fromDate: string, toDate: string): number {
 const a = new Date(fromDate + 'T12:00:00');
 const b = new Date(toDate + 'T12:00:00');
 if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime()) || b <= a) return 0;
 return Math.floor((b.getTime() - a.getTime()) / (24 * 60 * 60 * 1000));
}

export function calculateLibraryFine(dueDate: string, asOfDate: string, finePerDay: number): { daysOverdue: number; fine: number } {
 const daysOverdue = daysBetweenDates(dueDate, asOfDate);
 const fine = Number((daysOverdue * Math.max(0, finePerDay)).toFixed(2));
 return { daysOverdue, fine };
}
