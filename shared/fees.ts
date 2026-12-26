export const FEE_PAYMENT_MODES = ['Cash', 'Online', 'Cheque', 'UPI', 'Card'] as const;
export const FINE_STATUSES = ['Pending', 'Paid', 'Waived'] as const;
export const DISCOUNT_TYPES = ['Percentage', 'Fixed'] as const;
export const REFUND_STATUSES = ['Pending', 'Processed', 'Rejected'] as const;

export interface FeeFineRow {
 id: string;
 studentId: string;
 feeId: string | null;
 academicYear: string;
 reason: string;
 amount: number;
 appliedDate: string;
 status: (typeof FINE_STATUSES)[number];
 paidDate: string;
 paymentMode: string;
 receiptNo: string;
}

export interface FeeDiscountRow {
 id: string;
 studentId: string;
 academicYear: string;
 title: string;
 discountType: (typeof DISCOUNT_TYPES)[number];
 value: number;
 reason: string;
 status: 'Active' | 'Revoked';
 approvedBy: string;
}

export interface FeeInstallmentRow {
 id: string;
 studentId: string;
 academicYear: string;
 structureId: string | null;
 title: string;
 installmentNo: number;
 amount: number;
 dueDate: string;
 status: 'Pending' | 'Paid';
 paidDate: string;
 paymentMode: string;
 receiptNo: string;
}

export interface FeePaymentRow {
 id: string;
 receiptNo: string;
 studentId: string;
 feeId: string | null;
 installmentId: string | null;
 fineId: string | null;
 academicYear: string;
 description: string;
 amount: number;
 discountAmount: number;
 fineAmount: number;
 netAmount: number;
 paymentMode: (typeof FEE_PAYMENT_MODES)[number];
 referenceNo: string;
 chequeNo: string;
 bankName: string;
 paidDate: string;
 receivedBy: string;
 notes: string;
 status: 'Completed' | 'Refunded';
 createdAt: string;
}

export interface FeeRefundRow {
 id: string;
 paymentId: string;
 studentId: string;
 receiptNo: string;
 amount: number;
 refundDate: string;
 refundMode: (typeof FEE_PAYMENT_MODES)[number];
 referenceNo: string;
 reason: string;
 status: (typeof REFUND_STATUSES)[number];
 processedBy: string;
 createdAt: string;
}

export interface PendingFeeReportRow {
 studentId: string;
 studentName: string;
 classId: string;
 academicYear: string;
 totalFeeAmount: number;
 paidAmount: number;
 finePending: number;
 discountTotal: number;
 pendingAmount: number;
 pendingItems: number;
}

export interface DefaulterRow {
 id: string;
 studentId: string;
 studentName: string;
 classId: string;
 contact: string;
 itemType: 'Fee' | 'Installment' | 'Fine';
 description: string;
 dueDate: string;
 daysOverdue: number;
 amount: number;
}

export function formatReceiptNo(year: string, seq: number): string {
 const prefix = /^\d{4}/.test(year) ? year.slice(0, 4) : String(new Date().getFullYear());
 return `FEE-${prefix}-${String(seq).padStart(4, '0')}`;
}

export function computeNetPayment(amount: number, discount: number, fine: number): number {
 return Number(Math.max(0, amount - discount + fine).toFixed(2));
}

export function daysOverdueFrom(dueDate: string, today: string): number {
 const d = new Date(dueDate + 'T12:00:00');
 const t = new Date(today + 'T12:00:00');
 if (Number.isNaN(d.getTime()) || Number.isNaN(t.getTime()) || t <= d) return 0;
 return Math.floor((t.getTime() - d.getTime()) / (24 * 60 * 60 * 1000));
}

export function formatCurrency(n: number | string): string {
 const v = Number(n || 0);
 return Number.isFinite(v) ? v.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '0.00';
}
