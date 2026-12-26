import { appendFile, mkdir, readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import type { Request, Response, NextFunction } from 'express';
import { dateKey, entities, type User } from '../shared/model';

type LoggedRequest = Request & { user?: User & { studentIds?: string[] } };

export const LOG_FILE_NAME = 'sms_logs.log';
export const LOG_FILE_PATH = resolve('logs', LOG_FILE_NAME);

export const knownApiFiles = [
  'accounts.ts',
  'academic.ts',
  'admissions.ts',
  'announcements.ts',
  'api-logs.ts',
  'attendance.ts',
  'auth.ts',
  'class-subjects.ts',
  'classes.ts',
  'communications.ts',
  'data.ts',
  'fee-categories.ts',
  'fee-structures.ts',
  'fees.ts',
  'grades.ts',
  'homework.ts',
  'inventory.ts',
  'lessons.ts',
  'library.ts',
  'materials.ts',
  'portal.ts',
  'reports.ts',
  'students.ts',
  'system.ts',
  'teacher-portal.ts',
  'teachers.ts',
  'transport.ts',
  'unmatched.ts'
];

const ENTRY_DELIMITER = '================================================================================';
const SENSITIVE_KEY = /password|token|secret|cookie|authorization|set-cookie|api[-_]?key|device[-_]?key/i;
const FILE_DATA_KEY = /contentBase64|dataUrl|fileData/i;
const MAX_JSON_BYTES = 64 * 1024;

let writeQueue: Promise<void> = Promise.resolve();

export function resolveApiFile(path: string): string {
  const clean = path.split('?')[0].replace(/\/+$/, '');
  if (clean === '/api/login' || clean === '/api/logout' || clean === '/api/me') return 'auth.ts';
  if (clean === '/api/data') return 'data.ts';
  if (clean === '/api/attendance/batch') return 'attendance.ts';
  if (clean === '/api/attendance-mgmt' || clean.startsWith('/api/attendance-mgmt/')) return 'attendance.ts';
  if (clean === '/api/exams-mgmt' || clean.startsWith('/api/exams-mgmt/')) return 'grades.ts';
  if (clean === '/api/homework' || clean.startsWith('/api/homework/')) return 'homework.ts';
  if (clean === '/api/library' || clean.startsWith('/api/library/')) return 'library.ts';
  if (clean === '/api/transport' || clean.startsWith('/api/transport/')) return 'transport.ts';
  if (clean === '/api/portal' || clean.startsWith('/api/portal/')) return 'portal.ts';
  if (clean === '/api/materials' || clean.startsWith('/api/materials/')) return 'materials.ts';
  if (clean === '/api/teacher-portal' || clean.startsWith('/api/teacher-portal/')) return 'teacher-portal.ts';
  if (clean === '/api/communications' || clean.startsWith('/api/communications/')) return 'communications.ts';
  if (clean === '/api/admissions' || clean.startsWith('/api/admissions/')) return 'admissions.ts';
  if (clean === '/api/inventory' || clean.startsWith('/api/inventory/')) return 'inventory.ts';
  if (clean === '/api/reports' || clean.startsWith('/api/reports/')) return 'reports.ts';
  if (clean === '/api/system' || clean.startsWith('/api/system/')) return 'system.ts';
  if (clean === '/api/class-subjects' || clean.startsWith('/api/class-subjects/')) return 'class-subjects.ts';
  if (clean === '/api/fee-structures' || clean.startsWith('/api/fee-structures/')) return 'fee-structures.ts';
  if (clean === '/api/fee-categories' || clean.startsWith('/api/fee-categories/')) return 'fee-categories.ts';
  if (clean === '/api/fees-mgmt' || clean.startsWith('/api/fees-mgmt/')) return 'fees.ts';
  if (clean === '/api/accounts' || clean.startsWith('/api/accounts/')) return 'accounts.ts';
  if (clean === '/api/students' || clean.startsWith('/api/students/')) return 'students.ts';
  if (clean === '/api/teachers' || clean.startsWith('/api/teachers/')) return 'teachers.ts';
  if (clean === '/api/academic' || clean.startsWith('/api/academic/')) return 'academic.ts';
  if (clean === '/api/logs' || clean.startsWith('/api/logs/')) return 'api-logs.ts';
  const recordMatch = clean.match(/^\/api\/records\/([^/]+)(?:\/|$)/);
  if (recordMatch) {
    const entity = recordMatch[1];
    return (entities as string[]).includes(entity) ? `${entity}.ts` : 'unmatched.ts';
  }
  return 'unmatched.ts';
}

function resolveApiEvent(method: string, path: string): string {
  const clean = path.split('?')[0].replace(/\/+$/, '');
  const m = method.toUpperCase();
  if (clean === '/api/login') return 'AUTH_LOGIN';
  if (clean === '/api/logout') return 'AUTH_LOGOUT';
  if (clean === '/api/me') return 'AUTH_SESSION_CHECK';
  if (clean === '/api/data') return 'DATA_LOAD';
  if (clean === '/api/attendance/batch') return 'ATTENDANCE_BATCH_SAVE';
  if (clean.startsWith('/api/class-subjects')) return `CLASS_SUBJECT_${m}`;
  if (clean.startsWith('/api/fee-structures')) return `FEE_STRUCTURE_${m}`;
  if (clean.startsWith('/api/fee-categories')) return `FEE_CATEGORY_${m}`;
  if (clean.startsWith('/api/accounts')) return `ACCOUNT_${m}`;
  if (clean.startsWith('/api/logs')) return `API_LOG_${m}`;

  // Students events
  if (clean === '/api/students/next-admission-no') return 'STUDENT_NEXT_ADMISSION_NO';
  if (clean === '/api/students/check-duplicate') return 'STUDENT_DUPLICATE_CHECK';
  if (/^\/api\/students\/[^/]+\/profile$/.test(clean)) return 'STUDENT_PROFILE_VIEW';
  if (/^\/api\/students\/[^/]+\/decision$/.test(clean)) return 'STUDENT_ADMISSION_DECISION';
  if (/^\/api\/students\/[^/]+\/fee$/.test(clean)) return 'STUDENT_FEE_UPDATE';
  if (/^\/api\/students\/[^/]+\/transfer$/.test(clean)) return 'STUDENT_TRANSFER_OR_READMIT';
  if (/^\/api\/students\/[^/]+\/documents/.test(clean)) return `STUDENT_DOCUMENT_${m}`;
  if (/^\/api\/students\/[^/]+\/id-card-log$/.test(clean)) return 'STUDENT_ID_CARD_GENERATED';
  if (clean === '/api/students' || /^\/api\/students\/[^/]+$/.test(clean)) return `STUDENT_${m}`;

  // Teachers & Staff events
  if (clean === '/api/teachers/next-employee-id') return 'STAFF_NEXT_EMPLOYEE_ID';
  if (clean === '/api/teachers/attendance/batch') return 'STAFF_ATTENDANCE_BATCH_SAVE';
  if (clean === '/api/teachers/attendance') return 'STAFF_ATTENDANCE_VIEW';
  if (/^\/api\/teachers\/leaves\/[^/]+\/decision$/.test(clean)) return 'STAFF_LEAVE_DECISION';
  if (clean.startsWith('/api/teachers/leaves')) return `STAFF_LEAVE_${m}`;
  if (clean === '/api/teachers/salaries') return 'STAFF_SALARIES_VIEW';
  if (/^\/api\/teachers\/[^/]+\/salary$/.test(clean)) return 'STAFF_SALARY_SAVE';
  if (clean === '/api/teachers/payroll/generate') return 'STAFF_PAYROLL_GENERATE';
  if (/^\/api\/teachers\/payroll\/[^/]+\/pay$/.test(clean)) return 'STAFF_PAYROLL_MARK_PAID';
  if (clean.startsWith('/api/teachers/payroll')) return 'STAFF_PAYROLL_VIEW';
  if (clean === '/api/teachers/performance') return 'TEACHER_PERFORMANCE_VIEW';
  if (/^\/api\/teachers\/[^/]+\/evaluations/.test(clean)) return `TEACHER_EVALUATION_${m}`;
  if (/^\/api\/teachers\/[^/]+\/subjects/.test(clean)) return `TEACHER_SUBJECT_ASSIGN_${m}`;
  if (/^\/api\/teachers\/[^/]+\/classes/.test(clean)) return `TEACHER_CLASS_ASSIGN_${m}`;
  if (/^\/api\/teachers\/[^/]+\/documents/.test(clean)) return `STAFF_DOCUMENT_${m}`;
  if (/^\/api\/teachers\/[^/]+\/profile$/.test(clean)) return 'TEACHER_PROFILE_VIEW';
  if (clean === '/api/teachers' || /^\/api\/teachers\/[^/]+$/.test(clean)) return `TEACHER_${m}`;

  // Academic Management events
  if (clean.startsWith('/api/academic/years')) return `ACADEMIC_YEAR_${m}`;
  if (clean.startsWith('/api/academic/sections')) return `ACADEMIC_SECTION_${m}`;
  if (clean.startsWith('/api/academic/subjects')) return `ACADEMIC_SUBJECT_${m}`;
  if (clean.startsWith('/api/academic/class-teachers')) return 'ACADEMIC_CLASS_TEACHERS_VIEW';
  if (clean.startsWith('/api/academic/enrollments')) return `STUDENT_ENROLLMENT_${m}`;
  if (clean.startsWith('/api/academic/syllabi')) return `SYLLABUS_${m}`;
  if (clean.startsWith('/api/academic/lesson-plans')) return `LESSON_PLAN_${m}`;
  if (clean.startsWith('/api/academic/events')) return `ACADEMIC_EVENT_${m}`;
  if (clean.startsWith('/api/academic/holidays')) return `SCHOOL_HOLIDAY_${m}`;
  if (clean.startsWith('/api/academic/periods')) return `BELL_PERIOD_${m}`;
  if (/^\/api\/academic\/substitutes\/[^/]+\/status$/.test(clean)) return 'SUBSTITUTE_STATUS_UPDATE';
  if (clean.startsWith('/api/academic/substitutes')) return `SUBSTITUTE_TEACHER_${m}`;

  // Fees & Accounts Management events
  if (clean === '/api/fees-mgmt/assign') return 'FEE_BULK_ASSIGN';
  if (clean === '/api/fees-mgmt/payments') return `FEE_PAYMENT_${m}`;
  if (clean === '/api/fees-mgmt/installments/generate') return 'FEE_INSTALLMENT_GENERATE';
  if (/^\/api\/fees-mgmt\/installments\/[^/]+\/pay$/.test(clean)) return 'FEE_INSTALLMENT_PAY';
  if (clean.startsWith('/api/fees-mgmt/installments')) return `FEE_INSTALLMENT_${m}`;
  if (/^\/api\/fees-mgmt\/fines\/[^/]+\/pay$/.test(clean)) return 'FEE_FINE_PAY';
  if (clean.startsWith('/api/fees-mgmt/fines')) return `FEE_FINE_${m}`;
  if (clean.startsWith('/api/fees-mgmt/discounts')) return `FEE_DISCOUNT_${m}`;
  if (/^\/api\/fees-mgmt\/refunds\/[^/]+\/decision$/.test(clean)) return 'FEE_REFUND_DECISION';
  if (clean.startsWith('/api/fees-mgmt/refunds')) return `FEE_REFUND_${m}`;
  if (clean === '/api/fees-mgmt/reports/pending') return 'FEE_PENDING_REPORT';
  if (clean === '/api/fees-mgmt/reports/defaulters') return 'FEE_DEFAULTER_REPORT';
  if (clean === '/api/fees-mgmt/reports/daily-collection') return 'FEE_DAILY_COLLECTION_REPORT';

  // Attendance Management events
  if (clean === '/api/attendance-mgmt/settings') return `ATTENDANCE_SETTINGS_${m}`;
  if (clean === '/api/attendance-mgmt/bulk') return 'ATTENDANCE_BULK_SAVE';
  if (/^\/api\/attendance-mgmt\/corrections\/[^/]+\/decision$/.test(clean)) return 'ATTENDANCE_CORRECTION_DECISION';
  if (clean.startsWith('/api/attendance-mgmt/corrections')) return `ATTENDANCE_CORRECTION_${m}`;
  if (clean === '/api/attendance-mgmt/reports/monthly-students') return 'ATTENDANCE_MONTHLY_STUDENTS_REPORT';
  if (clean === '/api/attendance-mgmt/reports/monthly-staff') return 'ATTENDANCE_MONTHLY_STAFF_REPORT';
  if (clean === '/api/attendance-mgmt/alerts') return 'ATTENDANCE_LOW_ALERTS_VIEW';
  if (clean === '/api/attendance-mgmt/sms/send') return 'ATTENDANCE_PARENT_SMS_SEND';
  if (clean.startsWith('/api/attendance-mgmt/sms')) return `ATTENDANCE_SMS_${m}`;
  if (clean === '/api/attendance-mgmt/biometric/punch') return 'BIOMETRIC_ATTENDANCE_PUNCH';
  if (clean.startsWith('/api/attendance-mgmt/biometric/devices')) return `BIOMETRIC_DEVICE_${m}`;
  if (clean.startsWith('/api/attendance-mgmt/biometric/logs')) return 'BIOMETRIC_LOGS_VIEW';
  if (clean === '/api/attendance-mgmt/qr/scan') return 'QR_ATTENDANCE_SCAN';
  if (clean.startsWith('/api/attendance-mgmt/qr/sessions')) return `QR_SESSION_${m}`;
  if (clean.startsWith('/api/attendance-mgmt/qr/logs')) return 'QR_LOGS_VIEW';

  // Examination & Results events
  if (clean.startsWith('/api/exams-mgmt/grade-scales')) return `GRADE_SCALE_${m}`;
  if (clean.startsWith('/api/exams-mgmt/exams')) return `EXAM_${m}`;
  if (clean.startsWith('/api/exams-mgmt/schedules')) return `EXAM_SCHEDULE_${m}`;
  if (clean === '/api/exams-mgmt/marks/bulk') return 'EXAM_MARKS_BULK_SAVE';
  if (clean.startsWith('/api/exams-mgmt/marks')) return `EXAM_MARKS_${m}`;
  if (clean === '/api/exams-mgmt/results/publish') return 'EXAM_RESULTS_PUBLISH';
  if (clean === '/api/exams-mgmt/results') return 'EXAM_RESULTS_CALCULATE';
  if (clean === '/api/exams-mgmt/notifications/send') return 'EXAM_PARENT_NOTIFY_SEND';
  if (clean.startsWith('/api/exams-mgmt/notifications')) return `EXAM_NOTIFICATION_${m}`;

  // Homework & Assignments events
  if (/^\/api\/homework\/[^/]+\/attachments\/[^/]+\/download$/.test(clean)) return 'HOMEWORK_ATTACHMENT_DOWNLOAD';
  if (/^\/api\/homework\/[^/]+\/attachments/.test(clean)) return `HOMEWORK_ATTACHMENT_${m}`;
  if (/^\/api\/homework\/[^/]+\/submit$/.test(clean)) return 'HOMEWORK_SUBMIT';
  if (/^\/api\/homework\/submissions\/[^/]+\/download$/.test(clean)) return 'HOMEWORK_SUBMISSION_DOWNLOAD';
  if (/^\/api\/homework\/submissions\/[^/]+\/evaluate$/.test(clean)) return 'HOMEWORK_EVALUATE';
  if (clean.startsWith('/api/homework/submissions')) return 'HOMEWORK_SUBMISSIONS_VIEW';
  if (clean === '/api/homework/reports/pending') return 'HOMEWORK_PENDING_REPORT';
  if (clean === '/api/homework/notifications/send') return 'HOMEWORK_PARENT_NOTIFY_SEND';
  if (clean.startsWith('/api/homework/notifications')) return `HOMEWORK_NOTIFICATION_${m}`;
  if (clean === '/api/homework' || /^\/api\/homework\/[^/]+$/.test(clean)) return `HOMEWORK_${m}`;

  // Library Management events
  if (clean === '/api/library/settings') return `LIBRARY_SETTINGS_${m}`;
  if (clean.startsWith('/api/library/categories')) return `LIBRARY_CATEGORY_${m}`;
  if (clean.startsWith('/api/library/books')) return `LIBRARY_BOOK_${m}`;
  if (clean.startsWith('/api/library/cards')) return `LIBRARY_CARD_${m}`;
  if (/^\/api\/library\/issues\/[^/]+\/return$/.test(clean)) return 'LIBRARY_BOOK_RETURN';
  if (/^\/api\/library\/issues\/[^/]+\/renew$/.test(clean)) return 'LIBRARY_BOOK_RENEW';
  if (/^\/api\/library\/issues\/[^/]+\/mark-condition$/.test(clean)) return 'LIBRARY_BOOK_LOST_OR_DAMAGED';
  if (/^\/api\/library\/issues\/[^/]+\/fine-paid$/.test(clean)) return 'LIBRARY_FINE_PAID_UPDATE';
  if (clean.startsWith('/api/library/issues')) return `LIBRARY_ISSUE_${m}`;

  // Transport Management events
  if (clean === '/api/transport/my') return 'TRANSPORT_MY_VIEW';
  if (clean.startsWith('/api/transport/drivers')) return `TRANSPORT_DRIVER_${m}`;
  if (clean.startsWith('/api/transport/vehicles')) return `TRANSPORT_VEHICLE_${m}`;
  if (/^\/api\/transport\/documents\/[^/]+\/download$/.test(clean)) return 'TRANSPORT_DOC_DOWNLOAD';
  if (clean.startsWith('/api/transport/documents')) return `TRANSPORT_DOC_${m}`;
  if (clean.startsWith('/api/transport/maintenance')) return `TRANSPORT_MAINTENANCE_${m}`;
  if (clean.startsWith('/api/transport/routes')) return `TRANSPORT_ROUTE_${m}`;
  if (clean.startsWith('/api/transport/stops')) return `TRANSPORT_STOP_${m}`;
  if (clean.startsWith('/api/transport/assignments')) return `TRANSPORT_ASSIGNMENT_${m}`;
  if (clean === '/api/transport/fees/generate') return 'TRANSPORT_FEES_GENERATE';
  if (/^\/api\/transport\/fees\/[^/]+\/pay$/.test(clean)) return 'TRANSPORT_FEE_PAY';
  if (clean.startsWith('/api/transport/fees')) return `TRANSPORT_FEE_${m}`;
  if (clean === '/api/transport/gps/update') return 'TRANSPORT_GPS_UPDATE';
  if (clean.startsWith('/api/transport/gps/logs')) return 'TRANSPORT_GPS_LOGS_VIEW';
  if (clean === '/api/transport/notifications/send') return 'TRANSPORT_PARENT_NOTIFY_SEND';
  if (clean.startsWith('/api/transport/notifications')) return `TRANSPORT_NOTIFICATION_${m}`;

  // Parent Portal & Communication events
  if (clean === '/api/portal/fee-receipts') return 'PORTAL_FEE_RECEIPTS_VIEW';
  if (clean === '/api/portal/results') return 'PORTAL_RESULTS_VIEW';
  if (clean === '/api/portal/notifications') return 'PORTAL_NOTIFICATIONS_VIEW';
  if (/^\/api\/portal\/leaves\/[^/]+\/decision$/.test(clean)) return 'STUDENT_LEAVE_DECISION';
  if (clean.startsWith('/api/portal/leaves')) return `STUDENT_LEAVE_${m}`;
  if (clean.startsWith('/api/portal/messages')) return `PARENT_TEACHER_MESSAGE_${m}`;

  // Study Materials events
  if (/^\/api\/materials\/[^/]+\/download$/.test(clean)) return 'STUDY_MATERIAL_DOWNLOAD';
  if (clean === '/api/materials' || /^\/api\/materials\/[^/]+$/.test(clean)) return `STUDY_MATERIAL_${m}`;

  // Teacher Portal self-service events
  if (clean === '/api/teacher-portal/my') return 'TEACHER_PORTAL_MY_VIEW';
  if (clean === '/api/teacher-portal/leaves') return `TEACHER_SELF_LEAVE_${m}`;

  // Communication & Notifications events
  if (clean === '/api/communications/send') return 'COMM_SINGLE_SEND';
  if (clean === '/api/communications/bulk') return 'COMM_BULK_CAMPAIGN_SEND';
  if (clean === '/api/communications/birthdays') return 'COMM_BIRTHDAYS_VIEW';
  if (clean === '/api/communications/fee-reminders') return 'COMM_FEE_REMINDERS_VIEW';
  if (clean === '/api/communications/holidays') return 'COMM_HOLIDAYS_VIEW';
  if (clean === '/api/communications/logs') return 'COMM_LOGS_VIEW';

  // Admission & Enquiry events
  if (clean === '/api/admissions/public/apply') return 'ADMISSION_PUBLIC_APPLY';
  if (clean === '/api/admissions/public/status') return 'ADMISSION_PUBLIC_STATUS_CHECK';
  if (/^\/api\/admissions\/enquiries\/[^/]+\/convert$/.test(clean)) return 'ADMISSION_CONVERT_TO_STUDENT';
  if (/^\/api\/admissions\/enquiries\/[^/]+\/followups/.test(clean)) return `ADMISSION_FOLLOWUP_${m}`;
  if (clean.startsWith('/api/admissions/enquiries')) return `ADMISSION_ENQUIRY_${m}`;
  if (clean === '/api/admissions/reports') return 'ADMISSION_REPORTS_VIEW';

  // Inventory & Asset events
  if (clean.startsWith('/api/inventory/suppliers')) return `INVENTORY_SUPPLIER_${m}`;
  if (clean.startsWith('/api/inventory/items')) return `INVENTORY_ITEM_${m}`;
  if (clean.startsWith('/api/inventory/transactions')) return `INVENTORY_STOCK_${m}`;
  if (/^\/api\/inventory\/purchase-orders\/[^/]+\/receive$/.test(clean)) return 'INVENTORY_PO_RECEIVE';
  if (clean.startsWith('/api/inventory/purchase-orders')) return `INVENTORY_PO_${m}`;
  if (clean === '/api/inventory/reports') return 'INVENTORY_REPORTS_VIEW';

  // Reports & Analytics events
  if (clean === '/api/reports/summary') return 'ANALYTICS_REPORTS_SUMMARY_VIEW';

  // Admin & System Management events
  if (clean === '/api/system/settings') return `SYSTEM_SETTINGS_${m}`;
  if (clean === '/api/system/permissions') return `SYSTEM_PERMISSIONS_${m}`;
  if (clean === '/api/system/change-password') return 'USER_CHANGE_PASSWORD';
  if (/^\/api\/system\/users\/[^/]+\/reset-password$/.test(clean)) return 'ADMIN_RESET_PASSWORD';
  if (clean === '/api/system/login-history') return 'LOGIN_HISTORY_VIEW';
  if (clean === '/api/system/audit-logs') return 'AUDIT_LOGS_VIEW';
  if (clean === '/api/system/logs/errors') return 'ERROR_LOGS_VIEW';
  if (clean === '/api/system/logs/messages') return 'MSG_LOGS_VIEW';
  if (clean.startsWith('/api/system/api-keys')) return `API_KEY_${m}`;
  if (clean === '/api/system/backup') return 'SYSTEM_BACKUP_EXPORT';
  if (clean === '/api/system/restore') return 'SYSTEM_BACKUP_RESTORE';

  const recordMatch = clean.match(/^\/api\/records\/([^/]+)(?:\/|$)/);
  if (recordMatch) {
    return `${recordMatch[1].toUpperCase()}_RECORD_${m}`;
  }
  return `UNMATCHED_${m}`;
}

function redactValue(value: unknown, seen = new WeakSet<object>()): unknown {
  if (value === null || value === undefined) return value;
  if (typeof value !== 'object') return value;
  if (value instanceof Date) return value.toISOString();
  if (seen.has(value)) return '[Circular]';
  seen.add(value);
  if (Array.isArray(value)) return value.map(item => redactValue(item, seen));
  const out: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
    out[key] = SENSITIVE_KEY.test(key) ? '[REDACTED]' : FILE_DATA_KEY.test(key) ? '[FILE_DATA_OMITTED]' : redactValue(val, seen);
  }
  return out;
}

function normalizePayload(value: unknown, contentType?: string): unknown {
  if (value === undefined) return null;
  if (Buffer.isBuffer(value)) {
    return {
      _binary: true,
      bytes: value.length,
      contentType: contentType || 'application/octet-stream'
    };
  }
  let parsed: unknown = value;
  if (typeof value === 'string') {
    try {
      parsed = JSON.parse(value);
    } catch {
      parsed = { raw: value.slice(0, 4000) };
    }
  }
  const redacted = redactValue(parsed);
  try {
    const serialized = JSON.stringify(redacted);
    if (serialized && Buffer.byteLength(serialized, 'utf8') > MAX_JSON_BYTES) {
      return {
        _truncated: true,
        originalBytes: Buffer.byteLength(serialized, 'utf8'),
        preview: serialized.slice(0, 2000)
      };
    }
    return redacted;
  } catch {
    return { _unserializable: true };
  }
}

function buildRequestPayload(req: Request): unknown {
  const query = req.query && Object.keys(req.query).length ? req.query : undefined;
  const hasBody = req.body && typeof req.body === 'object' && Object.keys(req.body).length > 0;
  if (!query && !hasBody) {
    return req.method === 'GET' || req.method === 'DELETE' ? {} : (req.body ? normalizePayload(req.body) : {});
  }
  const payload: Record<string, unknown> = {};
  if (query) payload.query = query;
  if (hasBody) payload.body = req.body;
  return normalizePayload(payload);
}

function extractErrorDetails(res: Response, responsePayload: unknown): string | null {
  const apiError = res.locals.apiError as { name?: string; message?: string; code?: string; stack?: string } | undefined;
  if (apiError) {
    const parts = [
      apiError.code ? `Code: ${apiError.code}` : '',
      apiError.name ? `${apiError.name}: ${apiError.message || 'Unknown error'}` : (apiError.message || ''),
      apiError.stack || ''
    ].filter(Boolean);
    return parts.join('\n').slice(0, 8000);
  }
  if (res.statusCode >= 400 && responsePayload && typeof responsePayload === 'object' && !Array.isArray(responsePayload)) {
    const errField = (responsePayload as Record<string, unknown>).error;
    if (typeof errField === 'string' && errField.trim()) return errField;
  }
  return null;
}

function formatJsonBlock(value: unknown): string {
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

function formatLogEntry(entry: {
  timestamp: string;
  logDate: string;
  apiFile: string;
  event: string;
  method: string;
  path: string;
  statusCode: number;
  outcome: 'success' | 'failed' | 'error';
  durationMs: number;
  userEmail: string | null;
  userRole: string | null;
  requestJson: unknown;
  responseJson: unknown;
  errorDetails: string | null;
}): string {
  const userLabel = entry.userEmail ? `${entry.userEmail} (${entry.userRole || 'unknown'})` : 'Anonymous';
  const header = `[${entry.timestamp}] | DATE: ${entry.logDate} | API_FILE: ${entry.apiFile} | EVENT: ${entry.event} | METHOD: ${entry.method} | PATH: ${entry.path} | STATUS: ${entry.statusCode} | OUTCOME: ${entry.outcome.toUpperCase()} | DURATION: ${entry.durationMs}ms | USER: ${userLabel}`;
  return [
    ENTRY_DELIMITER,
    header,
    'Request JSON:',
    formatJsonBlock(entry.requestJson),
    'Response JSON:',
    formatJsonBlock(entry.responseJson),
    `Error Details: ${entry.errorDetails ? `\n${entry.errorDetails}` : 'None'}`,
    ''
  ].join('\n') + '\n';
}

function appendToLogFile(text: string): Promise<void> {
  writeQueue = writeQueue
    .then(async () => {
      await mkdir(dirname(LOG_FILE_PATH), { recursive: true });
      await appendFile(LOG_FILE_PATH, text, 'utf8');
    })
    .catch(err => {
      console.error('Failed to write API activity log to sms_logs.log:', err);
    });
  return writeQueue;
}

function splitRawLogEntries(rawContent: string): string[] {
  const marker = `${ENTRY_DELIMITER}\n`;
  if (!rawContent.includes(marker)) {
    const normalizedMarker = `${ENTRY_DELIMITER}\r\n`;
    if (!rawContent.includes(normalizedMarker)) {
      return rawContent.trim() ? rawContent.split(/\r?\n/).filter(Boolean) : [];
    }
    const parts = rawContent.split(normalizedMarker);
    return parts
      .slice(parts[0].trim() ? 0 : 1)
      .map((part, idx) => (idx === 0 && parts[0].trim() ? part : normalizedMarker + part));
  }
  const parts = rawContent.split(marker);
  return parts
    .slice(parts[0].trim() ? 0 : 1)
    .map((part, idx) => (idx === 0 && parts[0].trim() ? part : marker + part));
}

export async function readSmsLogFileNames(): Promise<string[]> {
  const found = new Set<string>(knownApiFiles);
  try {
    const raw = await readFile(LOG_FILE_PATH, 'utf8');
    const pattern = /API_FILE:\s*([^\s|]+)/g;
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(raw)) !== null) {
      if (match[1]) found.add(match[1]);
    }
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
  }
  return Array.from(found).sort((a, b) => a.localeCompare(b));
}

export async function readSmsLogContent(apiFile: string, date: string): Promise<{ fileName: string; content: string; exists: boolean }> {
  let raw = '';
  try {
    raw = await readFile(LOG_FILE_PATH, 'utf8');
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
      return { fileName: LOG_FILE_NAME, content: '', exists: false };
    }
    throw err;
  }

  const entries = splitRawLogEntries(raw);
  const dateToken = `DATE: ${date}`;
  const fileToken = `API_FILE: ${apiFile}`;
  const matched = entries.filter(block => {
    const headerLine = block.startsWith(ENTRY_DELIMITER) ? (block.split(/\r?\n/, 2)[1] || '') : '';
    if (headerLine.includes('DATE:') && headerLine.includes('API_FILE:')) {
      return headerLine.includes(`${dateToken} `) || headerLine.endsWith(dateToken)
        ? (headerLine.includes(`${fileToken} `) || headerLine.endsWith(fileToken))
        : false;
    }
    // Fallback for manually appended raw lines that contain both the date and API file name.
    return block.includes(date) && block.includes(apiFile);
  });

  return {
    fileName: LOG_FILE_NAME,
    content: matched.join(''),
    exists: true
  };
}

export function apiActivityLogger(req: LoggedRequest, res: Response, next: NextFunction) {
  if (!req.originalUrl.startsWith('/api/') && req.originalUrl !== '/api') {
    next();
    return;
  }

  const startedAt = performance.now();
  const path = req.originalUrl.split('?')[0];
  const apiFile = resolveApiFile(path);
  let capturedResponse: unknown = undefined;

  const originalJson = res.json.bind(res);
  res.json = ((body: unknown) => {
    capturedResponse = body;
    return originalJson(body);
  }) as typeof res.json;

  const originalSend = res.send.bind(res);
  res.send = ((body?: unknown) => {
    if (capturedResponse === undefined && body !== undefined) {
      capturedResponse = body;
    }
    return originalSend(body);
  }) as typeof res.send;

  res.on('finish', () => {
    // Skip noisy successful reads of the log viewer endpoints themselves; still log failures/errors.
    if (apiFile === 'api-logs.ts' && req.method === 'GET' && res.statusCode < 400) {
      return;
    }

    const now = new Date();
    const durationMs = Math.max(0, Math.round(performance.now() - startedAt));
    const statusCode = res.statusCode;
    const outcome = statusCode >= 500 ? 'error' : statusCode >= 400 ? 'failed' : 'success';
    const requestJson = buildRequestPayload(req);
    const contentTypeHeader = res.getHeader('Content-Type');
    const contentType = Array.isArray(contentTypeHeader) ? contentTypeHeader.join(', ') : (contentTypeHeader ? String(contentTypeHeader) : undefined);
    const responseJson = normalizePayload(capturedResponse, contentType);
    const errorDetails = extractErrorDetails(res, responseJson);
    const user = req.user;

    const entryText = formatLogEntry({
      timestamp: now.toISOString(),
      logDate: dateKey(now),
      apiFile,
      event: resolveApiEvent(req.method, path),
      method: req.method,
      path,
      statusCode,
      outcome,
      durationMs,
      userEmail: user?.email ?? null,
      userRole: user?.role ?? null,
      requestJson,
      responseJson,
      errorDetails
    });

    void appendToLogFile(entryText);
  });

  next();
}
