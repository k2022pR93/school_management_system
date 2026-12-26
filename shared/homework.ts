export const HOMEWORK_TYPES = ['Homework', 'Assignment', 'Project', 'Worksheet'] as const;
export const HOMEWORK_STATUSES = ['Active', 'Closed', 'Draft'] as const;
export const SUBMISSION_STATUSES = ['Submitted', 'Late', 'Evaluated', 'Resubmit'] as const;

export interface HomeworkAttachmentRow {
 id: string;
 homeworkId: string;
 fileName: string;
 mimeType: string;
 fileSize: number;
 uploadedBy: string;
 uploadedAt: string;
}

export interface HomeworkRow {
 id: string;
 title: string;
 description: string;
 homeworkType: (typeof HOMEWORK_TYPES)[number];
 classId: string;
 subject: string;
 teacherId: string | null;
 assignedDate: string;
 dueDate: string;
 maxMarks: number;
 status: (typeof HOMEWORK_STATUSES)[number];
 createdBy: string;
 createdAt: string;
 attachments: HomeworkAttachmentRow[];
 submissionCount?: number;
 evaluatedCount?: number;
 mySubmission?: HomeworkSubmissionRow | null;
}

export interface HomeworkSubmissionRow {
 id: string;
 homeworkId: string;
 homeworkTitle?: string;
 subject?: string;
 maxMarks?: number;
 dueDate?: string;
 studentId: string;
 studentName?: string;
 classId?: string;
 admissionNo?: string;
 submissionText: string;
 fileName: string;
 mimeType: string;
 fileSize: number;
 submittedAt: string;
 status: (typeof SUBMISSION_STATUSES)[number];
 marksObtained: number | null;
 feedback: string;
 evaluatedBy: string;
 evaluatedAt: string;
}

export interface PendingHomeworkReportRow {
 homeworkId: string;
 title: string;
 classId: string;
 subject: string;
 dueDate: string;
 isOverdue: boolean;
 studentId: string;
 studentName: string;
 admissionNo: string;
 parentName: string;
 phone: string;
 status: 'Missing' | 'Resubmit' | 'Late';
}

export interface HomeworkNotificationRow {
 id: string;
 homeworkId: string | null;
 studentId: string;
 studentName?: string;
 recipientName: string;
 phone: string;
 message: string;
 provider: string;
 status: 'Sent' | 'Queued' | 'Failed';
 sentBy: string;
 createdAt: string;
}

export function isSubmissionLate(dueDate: string, submittedDate: string): boolean {
 if (!/^\d{4}-\d{2}-\d{2}$/.test(dueDate) || !/^\d{4}-\d{2}-\d{2}$/.test(submittedDate)) return false;
 return submittedDate > dueDate;
}

export function formatFileSize(bytes: number): string {
 if (!bytes) return '0 B';
 if (bytes < 1024) return `${bytes} B`;
 if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
 return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
