export const STAFF_TYPES = ['Teaching', 'Non-Teaching', 'Administrative', 'Support'] as const;
export const EMPLOYMENT_TYPES = ['Full-Time', 'Part-Time', 'Contract'] as const;
export const STAFF_STATUSES = ['Active', 'On Leave', 'Inactive'] as const;
export const STAFF_ATTENDANCE_STATUSES = ['Present', 'Absent', 'Late', 'Half Day', 'On Leave'] as const;
export const LEAVE_TYPES = ['Casual', 'Sick', 'Earned', 'Unpaid', 'Maternity', 'Other'] as const;
export const LEAVE_STATUSES = ['Pending', 'Approved', 'Rejected'] as const;
export const STAFF_PAYMENT_MODES = ['Bank Transfer', 'Cash', 'Cheque', 'UPI'] as const;
export const GENDERS = ['Male', 'Female', 'Other'] as const;
export const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'] as const;

export type StaffDocType =
 | 'photo'
 | 'id_proof'
 | 'resume'
 | 'degree_certificate'
 | 'experience_letter'
 | 'offer_letter'
 | 'bank_proof'
 | 'other';

export const STAFF_DOCUMENT_TYPES: { value: StaffDocType; label: string; accept: string }[] = [
 { value: 'photo', label: 'Employee Photo', accept: 'image/jpeg,image/png,image/webp' },
 { value: 'id_proof', label: 'Aadhaar / ID Proof', accept: 'application/pdf,image/jpeg,image/png,image/webp' },
 { value: 'resume', label: 'Resume / CV', accept: 'application/pdf,image/jpeg,image/png,image/webp' },
 { value: 'degree_certificate', label: 'Degree / Qualification Certificate', accept: 'application/pdf,image/jpeg,image/png,image/webp' },
 { value: 'experience_letter', label: 'Experience Letter', accept: 'application/pdf,image/jpeg,image/png,image/webp' },
 { value: 'offer_letter', label: 'Offer / Appointment Letter', accept: 'application/pdf,image/jpeg,image/png,image/webp' },
 { value: 'bank_proof', label: 'Bank Passbook / Cancelled Cheque', accept: 'application/pdf,image/jpeg,image/png,image/webp' },
 { value: 'other', label: 'Other Document', accept: 'application/pdf,image/jpeg,image/png,image/webp' }
];

export interface StaffDocument {
 id: string;
 teacherId: string;
 docType: StaffDocType;
 label: string;
 fileName: string;
 mimeType: string;
 fileSize: number;
 uploadedBy: string;
 uploadedAt: string;
}

export interface TeacherSubjectAssignment {
 id: string;
 teacherId: string;
 subject: string;
 classId: string | null;
 academicYear: string;
}

export interface TeacherClassAssignment {
 id: string;
 teacherId: string;
 classId: string;
 academicYear: string;
 isClassTeacher: boolean;
}

export interface StaffAttendanceRow {
 id: string;
 teacherId: string;
 date: string;
 status: (typeof STAFF_ATTENDANCE_STATUSES)[number];
 notes: string;
}

export interface StaffLeaveRow {
 id: string;
 teacherId: string;
 leaveType: (typeof LEAVE_TYPES)[number];
 startDate: string;
 endDate: string;
 days: number;
 reason: string;
 status: (typeof LEAVE_STATUSES)[number];
 reviewNote: string;
 reviewedBy: string;
 reviewedAt: string;
 createdAt: string;
}

export interface StaffSalaryStructure {
 teacherId: string;
 basicSalary: number;
 hra: number;
 allowances: number;
 pfDeduction: number;
 taxDeduction: number;
 otherDeduction: number;
 effectiveFrom: string;
 updatedAt?: string;
}

export interface StaffPayrollRow {
 id: string;
 teacherId: string;
 month: string;
 workingDays: number;
 presentDays: number;
 paidLeaveDays: number;
 unpaidLeaveDays: number;
 basicSalary: number;
 hra: number;
 allowances: number;
 grossSalary: number;
 pfDeduction: number;
 taxDeduction: number;
 otherDeduction: number;
 leaveDeduction: number;
 totalDeductions: number;
 netSalary: number;
 status: 'Pending' | 'Paid';
 paymentMode: string;
 paidDate: string;
 referenceNo: string;
 createdAt: string;
}

export interface TeacherEvaluationRow {
 id: string;
 teacherId: string;
 academicYear: string;
 period: string;
 punctuality: number;
 teachingQuality: number;
 subjectKnowledge: number;
 studentEngagement: number;
 professionalism: number;
 overallRating: number;
 strengths: string;
 improvements: string;
 comments: string;
 evaluatedBy: string;
 evaluatedAt: string;
}

export interface TeacherPerformanceSummary {
 teacherId: string;
 totalAttendanceDays: number;
 presentDays: number;
 absentDays: number;
 lateDays: number;
 halfDays: number;
 onLeaveDays: number;
 attendanceRate: number;
 weeklyPeriods: number;
 assignedClasses: number;
 assignedSubjects: number;
 avgStudentScore: number | null;
 studentRecordsCount: number;
 avgEvaluationRating: number | null;
 evaluationCount: number;
}

export function formatEmployeeId(year: string, seq: number): string {
 const prefix = /^\d{4}/.test(year) ? year.slice(0, 4) : String(new Date().getFullYear());
 return `EMP-${prefix}-${String(seq).padStart(4, '0')}`;
}

export function calculateLeaveDays(startDate: string, endDate: string): number {
 const s = new Date(startDate + 'T12:00:00');
 const e = new Date(endDate + 'T12:00:00');
 if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime()) || e < s) return 0;
 return Math.round((e.getTime() - s.getTime()) / (24 * 60 * 60 * 1000)) + 1;
}

export function staffDocLabel(type: string): string {
 return STAFF_DOCUMENT_TYPES.find(d => d.value === type)?.label || 'Other Document';
}

export function formatMoney(n: number | string): string {
 const v = Number(n || 0);
 return Number.isFinite(v) ? v.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '0.00';
}

export function formatFileSize(bytes: number): string {
 if (!Number.isFinite(bytes) || bytes < 1024) return `${bytes} B`;
 if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
 return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function computeSalaryTotals(s: {
 basicSalary: number;
 hra: number;
 allowances: number;
 pfDeduction: number;
 taxDeduction: number;
 otherDeduction: number;
 leaveDeduction?: number;
}) {
 const grossSalary = Number((s.basicSalary + s.hra + s.allowances).toFixed(2));
 const totalDeductions = Number((s.pfDeduction + s.taxDeduction + s.otherDeduction + (s.leaveDeduction || 0)).toFixed(2));
 const netSalary = Number(Math.max(0, grossSalary - totalDeductions).toFixed(2));
 return { grossSalary, totalDeductions, netSalary };
}

