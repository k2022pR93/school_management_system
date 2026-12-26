export const EXAM_TYPES = ['Unit Test', 'Mid-Term', 'Final', 'Semester', 'Practical', 'Internal Assessment'] as const;
export const EXAM_STATUSES = ['Draft', 'Scheduled', 'Ongoing', 'Completed', 'Published'] as const;

export interface GradeScaleRow {
 id: string;
 label: string;
 minPercent: number;
 maxPercent: number;
 gradePoint: number;
 isPass: boolean;
 remarks: string;
 sortOrder: number;
}

export interface ExamRow {
 id: string;
 name: string;
 examType: (typeof EXAM_TYPES)[number];
 academicYear: string;
 classId: string | null;
 startDate: string;
 endDate: string;
 passPercentage: number;
 status: (typeof EXAM_STATUSES)[number];
 notes: string;
 createdBy: string;
 createdAt: string;
}

export interface ExamScheduleRow {
 id: string;
 examId: string;
 classId: string;
 subject: string;
 examDate: string;
 startTime: string;
 endTime: string;
 room: string;
 theoryMax: number;
 practicalMax: number;
 internalMax: number;
 passMarks: number;
 invigilatorId: string | null;
 createdAt: string;
}

export interface ExamMarkRow {
 id: string;
 examId: string;
 scheduleId: string | null;
 studentId: string;
 studentName?: string;
 admissionNo?: string;
 classId: string;
 subject: string;
 theoryMarks: number;
 theoryMax: number;
 practicalMarks: number;
 practicalMax: number;
 internalMarks: number;
 internalMax: number;
 totalObtained: number;
 totalMax: number;
 passMarks: number;
 percentage: number;
 grade: string;
 gradePoint: number;
 passed: boolean;
 isAbsent: boolean;
 remarks: string;
 enteredBy: string;
 updatedAt: string;
}

export interface StudentResultRow {
 studentId: string;
 studentName: string;
 admissionNo: string;
 classId: string;
 parentName: string;
 phone: string;
 subjects: ExamMarkRow[];
 totalObtained: number;
 totalMax: number;
 percentage: number;
 grade: string;
 gpa: number;
 passed: boolean;
 resultStatus: 'PASS' | 'FAIL' | 'ABSENT';
 failedSubjects: string[];
 absentSubjects: string[];
 rank: number;
 remarks: string;
}

export interface SubjectAnalysisRow {
 subject: string;
 count: number;
 avgPercent: number;
 highest: number;
 lowest: number;
 totalMax: number;
 passCount: number;
 failCount: number;
 absentCount: number;
 passRate: number;
}

export interface ResultNotificationRow {
 id: string;
 examId: string;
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

export const DEFAULT_GRADE_SCALES: GradeScaleRow[] = [
 { id: 'gs-ap', label: 'A+', minPercent: 90, maxPercent: 100, gradePoint: 10, isPass: true, remarks: 'Outstanding', sortOrder: 1 },
 { id: 'gs-a', label: 'A', minPercent: 80, maxPercent: 89.99, gradePoint: 9, isPass: true, remarks: 'Excellent', sortOrder: 2 },
 { id: 'gs-bp', label: 'B+', minPercent: 70, maxPercent: 79.99, gradePoint: 8, isPass: true, remarks: 'Very Good', sortOrder: 3 },
 { id: 'gs-b', label: 'B', minPercent: 60, maxPercent: 69.99, gradePoint: 7, isPass: true, remarks: 'Good', sortOrder: 4 },
 { id: 'gs-c', label: 'C', minPercent: 50, maxPercent: 59.99, gradePoint: 6, isPass: true, remarks: 'Satisfactory', sortOrder: 5 },
 { id: 'gs-d', label: 'D', minPercent: 40, maxPercent: 49.99, gradePoint: 5, isPass: true, remarks: 'Pass', sortOrder: 6 },
 { id: 'gs-f', label: 'F', minPercent: 0, maxPercent: 39.99, gradePoint: 0, isPass: false, remarks: 'Needs Improvement', sortOrder: 7 }
];

export function resolveGrade(percentage: number, scales: GradeScaleRow[] = DEFAULT_GRADE_SCALES): GradeScaleRow {
 const sorted = [...(scales.length ? scales : DEFAULT_GRADE_SCALES)].sort((a, b) => b.minPercent - a.minPercent);
 const pct = Math.max(0, Math.min(100, Number.isFinite(percentage) ? percentage : 0));
 return sorted.find(s => pct >= s.minPercent && pct <= s.maxPercent + 0.01)
  || sorted.find(s => pct >= s.minPercent)
  || sorted[sorted.length - 1];
}

export function round2(n: number): number {
 return Math.round((Number.isFinite(n) ? n : 0) * 100) / 100;
}

export function computeMarkTotals(input: {
 theoryMarks: number;
 theoryMax: number;
 practicalMarks: number;
 practicalMax: number;
 internalMarks: number;
 internalMax: number;
 passMarks: number;
 isAbsent: boolean;
}, scales: GradeScaleRow[] = DEFAULT_GRADE_SCALES) {
 const totalMax = round2(Math.max(0, input.theoryMax) + Math.max(0, input.practicalMax) + Math.max(0, input.internalMax));
 const totalObtained = input.isAbsent ? 0 : round2(Math.max(0, input.theoryMarks) + Math.max(0, input.practicalMarks) + Math.max(0, input.internalMarks));
 const percentage = totalMax > 0 ? round2((totalObtained / totalMax) * 100) : 0;
 const band = resolveGrade(percentage, scales);
 const passed = !input.isAbsent && totalObtained >= input.passMarks && band.isPass;
 return {
  totalObtained,
  totalMax,
  percentage,
  grade: input.isAbsent ? 'AB' : band.label,
  gradePoint: input.isAbsent ? 0 : band.gradePoint,
  passed,
  remarks: input.isAbsent ? 'Absent' : band.remarks
 };
}

// Assigns competition ranking (1, 2, 2, 4) by percentage descending (then totalObtained descending)
export function assignRanks<T extends { percentage: number; totalObtained: number; rank: number }>(rows: T[]): T[] {
 const sorted = [...rows].sort((a, b) => b.percentage - a.percentage || b.totalObtained - a.totalObtained);
 let prevKey = '';
 let currentRank = 0;
 sorted.forEach((row, idx) => {
  const key = `${row.percentage}|${row.totalObtained}`;
  if (key !== prevKey) {
   currentRank = idx + 1;
   prevKey = key;
  }
  row.rank = currentRank;
 });
 return sorted;
}
