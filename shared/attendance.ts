export const STUDENT_ATTENDANCE_STATUSES = ['Present', 'Absent', 'Late', 'Half Day'] as const;
export const STAFF_ATTENDANCE_STATUSES_LIST = ['Present', 'Absent', 'Late', 'Half Day', 'On Leave'] as const;
export const CORRECTION_STATUSES = ['Pending', 'Approved', 'Rejected'] as const;
export const SMS_CATEGORIES = ['Low Attendance', 'Absent Alert', 'General'] as const;
export const DEVICE_TARGET_TYPES = ['student', 'staff', 'both'] as const;

export type StudentAttendanceStatus = (typeof STUDENT_ATTENDANCE_STATUSES)[number];
export type AttendanceTargetType = 'student' | 'staff';

export interface AttendanceSettings {
 id: string;
 lowAttendanceThreshold: number;
 lateCutoffTime: string;
 halfDayWeight: number;
 lateCountsPresent: boolean;
 updatedAt?: string;
}

export interface AttendanceStats {
 present: number;
 absent: number;
 late: number;
 halfDay: number;
 onLeave: number;
 total: number;
 effectivePresent: number;
 percentage: number;
}

export interface AttendanceCorrectionRow {
 id: string;
 targetType: AttendanceTargetType;
 personId: string;
 personName?: string;
 date: string;
 originalStatus: string;
 requestedStatus: string;
 reason: string;
 status: (typeof CORRECTION_STATUSES)[number];
 requestedBy: string;
 reviewedBy: string;
 reviewNote: string;
 createdAt: string;
 reviewedAt: string;
}

export interface SmsNotificationRow {
 id: string;
 studentId: string | null;
 studentName?: string;
 recipientName: string;
 phone: string;
 category: (typeof SMS_CATEGORIES)[number];
 message: string;
 provider: string;
 status: 'Sent' | 'Queued' | 'Failed';
 sentBy: string;
 createdAt: string;
}

export interface BiometricDeviceRow {
 id: string;
 name: string;
 deviceCode: string;
 location: string;
 targetType: (typeof DEVICE_TARGET_TYPES)[number];
 apiKeyPreview: string;
 status: 'Active' | 'Inactive';
 lastSyncAt: string;
 createdAt: string;
}

export interface BiometricLogRow {
 id: string;
 deviceId: string | null;
 deviceCode: string;
 personCode: string;
 userType: 'student' | 'staff' | 'unknown';
 personId: string | null;
 personName?: string;
 direction: 'IN' | 'OUT';
 punchedAt: string;
 attendanceDate: string;
 markedStatus: string;
 matchStatus: 'Processed' | 'Unmatched';
 note: string;
 createdAt: string;
}

export interface QrSessionRow {
 id: string;
 token: string;
 classId: string;
 date: string;
 expiresAt: string;
 createdBy: string;
 active: boolean;
 createdAt: string;
}

export interface QrAttendanceLogRow {
 id: string;
 sessionId: string | null;
 userType: 'student' | 'staff';
 personId: string;
 personName?: string;
 code: string;
 attendanceDate: string;
 markedStatus: string;
 scannedBy: string;
 source: 'QR Scanner' | 'Camera' | 'Manual';
 createdAt: string;
}

export interface MonthlyStudentReportRow {
 studentId: string;
 studentName: string;
 admissionNo: string;
 classId: string;
 contact: string;
 stats: AttendanceStats;
 daily: Record<string, string>;
}

export interface MonthlyStaffReportRow {
 teacherId: string;
 teacherName: string;
 employeeId: string;
 staffType: string;
 designation: string;
 stats: AttendanceStats;
 daily: Record<string, string>;
}

export function computeAttendanceStats(
 statuses: string[],
 options?: { halfDayWeight?: number; lateCountsPresent?: boolean }
): AttendanceStats {
 const halfDayWeight = options?.halfDayWeight ?? 0.5;
 const lateCountsPresent = options?.lateCountsPresent ?? true;
 let present = 0, absent = 0, late = 0, halfDay = 0, onLeave = 0;
 for (const s of statuses) {
  if (s === 'Present') present++;
  else if (s === 'Absent') absent++;
  else if (s === 'Late') late++;
  else if (s === 'Half Day') halfDay++;
  else if (s === 'On Leave') onLeave++;
 }
 const total = present + absent + late + halfDay;
 const effectivePresent = present + (lateCountsPresent ? late : 0) + halfDay * halfDayWeight;
 const percentage = total > 0 ? Math.round((effectivePresent / total) * 1000) / 10 : 0;
 return { present, absent, late, halfDay, onLeave, total, effectivePresent: Math.round(effectivePresent * 10) / 10, percentage };
}

export function buildQrPayload(type: 'S' | 'T' | 'SES', code: string): string {
 return `CAMP:${type}:${code.trim()}`;
}

export function parseQrPayload(raw: string): { kind: 'student' | 'staff' | 'session' | 'raw'; code: string } {
 const text = raw.trim();
 const match = text.match(/^CAMP:(S|T|SES):(.+)$/i);
 if (match) {
  const tag = match[1].toUpperCase();
  return {
   kind: tag === 'S' ? 'student' : tag === 'T' ? 'staff' : 'session',
   code: match[2].trim()
  };
 }
 return { kind: 'raw', code: text };
}

export function statusFromPunchTime(hhmm: string, lateCutoff = '09:15'): 'Present' | 'Late' {
 if (!/^\d{2}:\d{2}/.test(hhmm) || !/^\d{2}:\d{2}/.test(lateCutoff)) return 'Present';
 return hhmm.slice(0, 5) > lateCutoff.slice(0, 5) ? 'Late' : 'Present';
}
