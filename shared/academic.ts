export const ACADEMIC_YEAR_STATUSES = ['Active', 'Upcoming', 'Closed'] as const;
export const SUBJECT_TYPES = ['Core', 'Elective', 'Lab', 'Activity'] as const;
export const ENROLLMENT_STATUSES = ['Active', 'Promoted', 'Transferred', 'Completed'] as const;
export const SYLLABUS_STATUSES = ['Planned', 'In Progress', 'Completed'] as const;
export const LESSON_PLAN_STATUSES = ['Planned', 'Delivered', 'Postponed'] as const;
export const EVENT_TYPES = ['Exam', 'Event', 'Meeting', 'Deadline', 'Activity', 'Other'] as const;
export const HOLIDAY_TYPES = ['National', 'Festival', 'Vacation', 'Emergency', 'Other'] as const;
export const SUBSTITUTE_STATUSES = ['Assigned', 'Completed', 'Cancelled'] as const;
export const AUDIENCES = ['Everyone', 'Teachers', 'Students', 'Parents'] as const;

export interface AcademicYearRow {
 id: string;
 name: string;
 startDate: string;
 endDate: string;
 status: (typeof ACADEMIC_YEAR_STATUSES)[number];
 isCurrent: boolean;
}

export interface SectionRow {
 id: string;
 classId: string;
 name: string;
 room: string;
 capacity: number;
 status: 'Active' | 'Inactive';
}

export interface SubjectRow {
 id: string;
 name: string;
 code: string;
 type: (typeof SUBJECT_TYPES)[number];
 description: string;
 status: 'Active' | 'Inactive';
}

export interface EnrollmentRow {
 id: string;
 studentId: string;
 academicYear: string;
 classId: string;
 section: string;
 rollNo: string;
 status: (typeof ENROLLMENT_STATUSES)[number];
 enrolledDate: string;
}

export interface SyllabusRow {
 id: string;
 academicYear: string;
 classId: string;
 subject: string;
 unitTitle: string;
 description: string;
 estimatedPeriods: number;
 completedPeriods: number;
 targetDate: string;
 status: (typeof SYLLABUS_STATUSES)[number];
}

export interface LessonPlanRow {
 id: string;
 academicYear: string;
 classId: string;
 subject: string;
 teacherId: string | null;
 syllabusId: string | null;
 title: string;
 objectives: string;
 plannedDate: string;
 durationMinutes: number;
 status: (typeof LESSON_PLAN_STATUSES)[number];
 notes: string;
}

export interface AcademicEventRow {
 id: string;
 academicYear: string;
 title: string;
 eventType: (typeof EVENT_TYPES)[number];
 startDate: string;
 endDate: string;
 description: string;
 audience: (typeof AUDIENCES)[number];
}

export interface SchoolHolidayRow {
 id: string;
 academicYear: string;
 name: string;
 startDate: string;
 endDate: string;
 holidayType: (typeof HOLIDAY_TYPES)[number];
 description: string;
}

export interface BellPeriodRow {
 id: string;
 name: string;
 startTime: string;
 endTime: string;
 periodOrder: number;
 isBreak: boolean;
}

export interface SubstituteRow {
 id: string;
 date: string;
 classId: string;
 subject: string;
 periodTime: string;
 originalTeacherId: string | null;
 substituteTeacherId: string;
 lessonId: string | null;
 reason: string;
 status: (typeof SUBSTITUTE_STATUSES)[number];
}

export function inclusiveDayCount(startDate: string, endDate: string): number {
 const s = new Date(startDate + 'T12:00:00');
 const e = new Date(endDate + 'T12:00:00');
 if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime()) || e < s) return 0;
 return Math.round((e.getTime() - s.getTime()) / (24 * 60 * 60 * 1000)) + 1;
}

export function syllabusProgress(estimated: number, completed: number): number {
 if (!estimated || estimated <= 0) return 0;
 return Math.min(100, Math.round((Math.max(0, completed) / estimated) * 100));
}
