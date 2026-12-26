export const STUDENT_LEAVE_TYPES = ['Sick Leave', 'Family Event', 'Emergency', 'Personal', 'Other'] as const;
export const STUDENT_LEAVE_STATUSES = ['Pending', 'Approved', 'Rejected'] as const;

export interface StudentLeaveRow {
 id: string;
 studentId: string;
 studentName?: string;
 classId?: string;
 leaveType: (typeof STUDENT_LEAVE_TYPES)[number];
 startDate: string;
 endDate: string;
 days: number;
 reason: string;
 status: (typeof STUDENT_LEAVE_STATUSES)[number];
 appliedBy: string;
 reviewedBy: string;
 reviewNote: string;
 createdAt: string;
 reviewedAt: string;
}

export interface ParentMessageRow {
 id: string;
 studentId: string;
 studentName?: string;
 teacherId: string;
 teacherName?: string;
 senderRole: 'parent' | 'student' | 'teacher' | 'admin';
 senderId: string;
 senderName: string;
 subject: string;
 body: string;
 createdAt: string;
}

export interface UnifiedNotificationItem {
 id: string;
 source: 'Announcement' | 'Attendance' | 'Homework' | 'Exam Result' | 'Transport';
 title: string;
 message: string;
 studentName: string;
 status: string;
 createdAt: string;
}

export function computeInclusiveDays(startDate: string, endDate: string): number {
 const a = new Date(startDate + 'T12:00:00');
 const b = new Date(endDate + 'T12:00:00');
 if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime()) || b < a) return 1;
 return Math.floor((b.getTime() - a.getTime()) / (24 * 60 * 60 * 1000)) + 1;
}
