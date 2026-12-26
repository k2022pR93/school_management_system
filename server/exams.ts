import { Router, type Request, type Response, type NextFunction, type RequestHandler } from 'express';
import { randomUUID } from 'node:crypto';
import { pool } from './db';
import { academicYear as currentAcademicYear, type User } from '../shared/model';
import {
  assignRanks, computeMarkTotals, DEFAULT_GRADE_SCALES, EXAM_STATUSES, EXAM_TYPES,
  resolveGrade, round2, type ExamMarkRow, type GradeScaleRow, type StudentResultRow, type SubjectAnalysisRow
} from '../shared/exams';

type AuthRequest = Request & { user?: User & { studentIds?: string[] } };
const wrap = (fn: (req: AuthRequest, res: Response, next: NextFunction) => Promise<unknown>) =>
  (req: Request, res: Response, next: NextFunction) => { Promise.resolve(fn(req, res, next)).catch(next); };

function str(v: unknown, max = 300): string { return typeof v === 'string' ? v.trim().slice(0, max) : ''; }
function num(v: unknown, fallback = 0): number {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}
function validDate(d: string): boolean { return !d || /^\d{4}-\d{2}-\d{2}$/.test(d); }

function mapScale(r: Record<string, unknown>): GradeScaleRow {
  return {
    id: String(r.id),
    label: String(r.label),
    minPercent: Number(r.minPercent),
    maxPercent: Number(r.maxPercent),
    gradePoint: Number(r.gradePoint),
    isPass: Boolean(r.isPass),
    remarks: String(r.remarks || ''),
    sortOrder: Number(r.sortOrder || 1)
  };
}

function mapExam(r: Record<string, unknown>) {
  return {
    id: String(r.id),
    name: String(r.name),
    examType: String(r.examType),
    academicYear: String(r.academicYear),
    classId: r.classId ? String(r.classId) : null,
    startDate: String(r.startDate || ''),
    endDate: String(r.endDate || ''),
    passPercentage: Number(r.passPercentage ?? 40),
    status: String(r.status),
    notes: String(r.notes || ''),
    createdBy: String(r.createdBy || ''),
    createdAt: r.createdAt ? new Date(r.createdAt as string).toISOString() : ''
  };
}

function mapSchedule(r: Record<string, unknown>) {
  return {
    id: String(r.id),
    examId: String(r.examId),
    classId: String(r.classId),
    subject: String(r.subject),
    examDate: String(r.examDate),
    startTime: String(r.startTime || '09:00'),
    endTime: String(r.endTime || '12:00'),
    room: String(r.room || ''),
    theoryMax: Number(r.theoryMax ?? 70),
    practicalMax: Number(r.practicalMax ?? 20),
    internalMax: Number(r.internalMax ?? 10),
    passMarks: Number(r.passMarks ?? 40),
    invigilatorId: r.invigilatorId ? String(r.invigilatorId) : null,
    createdAt: r.createdAt ? new Date(r.createdAt as string).toISOString() : ''
  };
}

function mapMark(r: Record<string, unknown>, studentName = '', admissionNo = ''): ExamMarkRow {
  return {
    id: String(r.id),
    examId: String(r.examId),
    scheduleId: r.scheduleId ? String(r.scheduleId) : null,
    studentId: String(r.studentId),
    studentName,
    admissionNo,
    classId: String(r.classId),
    subject: String(r.subject),
    theoryMarks: Number(r.theoryMarks ?? 0),
    theoryMax: Number(r.theoryMax ?? 0),
    practicalMarks: Number(r.practicalMarks ?? 0),
    practicalMax: Number(r.practicalMax ?? 0),
    internalMarks: Number(r.internalMarks ?? 0),
    internalMax: Number(r.internalMax ?? 0),
    totalObtained: Number(r.totalObtained ?? 0),
    totalMax: Number(r.totalMax ?? 0),
    passMarks: Number(r.passMarks ?? 0),
    percentage: Number(r.percentage ?? 0),
    grade: String(r.grade || ''),
    gradePoint: Number(r.gradePoint ?? 0),
    passed: Boolean(r.passed),
    isAbsent: Boolean(r.isAbsent),
    remarks: String(r.remarks || ''),
    enteredBy: String(r.enteredBy || ''),
    updatedAt: r.updatedAt ? new Date(r.updatedAt as string).toISOString() : ''
  };
}

async function loadScales(): Promise<GradeScaleRow[]> {
  const r = await pool.query('SELECT * FROM grade_scales ORDER BY "minPercent" DESC, "sortOrder" ASC');
  return r.rows.length ? r.rows.map(mapScale) : DEFAULT_GRADE_SCALES;
}

async function computeResultsForExam(examId: string, classIdFilter = '') {
  const [examRes, scales, marksRes, stuRes] = await Promise.all([
    pool.query('SELECT * FROM exams WHERE id=$1', [examId]),
    loadScales(),
    classIdFilter
      ? pool.query('SELECT * FROM exam_marks WHERE "examId"=$1 AND "classId"=$2 ORDER BY subject', [examId, classIdFilter])
      : pool.query('SELECT * FROM exam_marks WHERE "examId"=$1 ORDER BY subject', [examId]),
    pool.query('SELECT id,name,"admissionNo","classId","fatherName","motherName","fatherPhone","motherPhone",phone FROM students')
  ]);
  const exam = examRes.rows[0];
  if (!exam) return null;
  const passPct = Number(exam.passPercentage ?? 40);
  const stuMap = new Map(stuRes.rows.map(s => [String(s.id), s]));

  const marksByStu = new Map<string, ExamMarkRow[]>();
  for (const m of marksRes.rows) {
    const s = stuMap.get(String(m.studentId));
    const row = mapMark(m, String(s?.name || 'Student'), String(s?.admissionNo || ''));
    const list = marksByStu.get(row.studentId) || [];
    list.push(row);
    marksByStu.set(row.studentId, list);
  }

  const results: StudentResultRow[] = [];
  for (const [studentId, subjects] of marksByStu.entries()) {
    const s = stuMap.get(studentId);
    const totalObtained = round2(subjects.reduce((n, x) => n + x.totalObtained, 0));
    const totalMax = round2(subjects.reduce((n, x) => n + x.totalMax, 0));
    const percentage = totalMax > 0 ? round2((totalObtained / totalMax) * 100) : 0;
    const allAbsent = subjects.every(x => x.isAbsent);
    const absentSubjects = subjects.filter(x => x.isAbsent).map(x => x.subject);
    const failedSubjects = subjects.filter(x => !x.isAbsent && !x.passed).map(x => x.subject);
    const band = resolveGrade(percentage, scales);
    const gpa = subjects.length ? round2(subjects.reduce((n, x) => n + x.gradePoint, 0) / subjects.length) : 0;
    const passed = !allAbsent && failedSubjects.length === 0 && absentSubjects.length === 0 && percentage >= passPct && band.isPass;
    const resultStatus: 'PASS' | 'FAIL' | 'ABSENT' = allAbsent ? 'ABSENT' : passed ? 'PASS' : 'FAIL';

    results.push({
      studentId,
      studentName: String(s?.name || 'Student'),
      admissionNo: String(s?.admissionNo || ''),
      classId: String(subjects[0]?.classId || s?.classId || ''),
      parentName: String(s?.fatherName || s?.motherName || 'Parent / Guardian'),
      phone: String(s?.fatherPhone || s?.motherPhone || s?.phone || ''),
      subjects,
      totalObtained,
      totalMax,
      percentage,
      grade: allAbsent ? 'AB' : band.label,
      gpa,
      passed,
      resultStatus,
      failedSubjects,
      absentSubjects,
      rank: 0,
      remarks: allAbsent ? 'Absent in all subjects' : passed ? band.remarks : `Needs improvement (${[...failedSubjects, ...absentSubjects.map(a => a + ' (AB)')].join(', ')})`
    });
  }

  const ranked = assignRanks(results);
  const subjectMap = new Map<string, ExamMarkRow[]>();
  for (const m of marksRes.rows) {
    const s = stuMap.get(String(m.studentId));
    const row = mapMark(m, String(s?.name || 'Student'), String(s?.admissionNo || ''));
    const list = subjectMap.get(row.subject) || [];
    list.push(row);
    subjectMap.set(row.subject, list);
  }

  const subjectAnalysis: SubjectAnalysisRow[] = Array.from(subjectMap.entries()).map(([subject, list]) => {
    const present = list.filter(x => !x.isAbsent);
    const avgPercent = present.length ? round2(present.reduce((n, x) => n + x.percentage, 0) / present.length) : 0;
    const highest = present.length ? Math.max(...present.map(x => x.totalObtained)) : 0;
    const lowest = present.length ? Math.min(...present.map(x => x.totalObtained)) : 0;
    const passCount = present.filter(x => x.passed).length;
    const failCount = present.filter(x => !x.passed).length;
    const absentCount = list.length - present.length;
    return {
      subject,
      count: list.length,
      avgPercent,
      highest,
      lowest,
      totalMax: list[0]?.totalMax || 100,
      passCount,
      failCount,
      absentCount,
      passRate: present.length ? round2((passCount / present.length) * 100) : 0
    };
  }).sort((a, b) => a.subject.localeCompare(b.subject));

  const gradeDistribution: Record<string, number> = {};
  for (const r of ranked) {
    gradeDistribution[r.grade] = (gradeDistribution[r.grade] || 0) + 1;
  }

  const passedCount = ranked.filter(r => r.resultStatus === 'PASS').length;
  const failedCount = ranked.filter(r => r.resultStatus === 'FAIL').length;
  const absentCount = ranked.filter(r => r.resultStatus === 'ABSENT').length;

  return {
    exam: mapExam(exam),
    scales,
    results: ranked,
    subjectAnalysis,
    gradeDistribution,
    summary: {
      totalStudents: ranked.length,
      passedCount,
      failedCount,
      absentCount,
      passPercentage: ranked.length ? round2((passedCount / ranked.length) * 100) : 0,
      avgPercentage: ranked.length ? round2(ranked.reduce((n, r) => n + r.percentage, 0) / ranked.length) : 0
    }
  };
}

export function createExamsRouter(auth: RequestHandler, admin: RequestHandler) {
  const router = Router();
  const staffOnly: RequestHandler = (req: AuthRequest, res: Response, next: NextFunction) => {
    if (req.user?.role !== 'admin' && req.user?.role !== 'teacher') {
      res.status(403).json({ error: 'Admin or teacher access required.' });
      return;
    }
    next();
  };
  async function teacherClassIds(teacherId?: string): Promise<string[]> {
    if (!teacherId) return [];
    const [lRes, tcRes] = await Promise.all([
      pool.query('SELECT DISTINCT "classId" FROM lessons WHERE "teacherId"=$1', [teacherId]),
      pool.query('SELECT DISTINCT "classId" FROM teacher_classes WHERE "teacherId"=$1', [teacherId])
    ]);
    return Array.from(new Set([...lRes.rows.map(r => String(r.classId)), ...tcRes.rows.map(r => String(r.classId))]));
  }

  // ── Grade Scales ──
  router.get('/grade-scales', auth, staffOnly, wrap(async (_req, res) => {
    res.json({ scales: await loadScales() });
  }));

  router.post('/grade-scales', auth, admin, wrap(async (req, res) => {
    const label = str(req.body?.label, 20);
    const minPercent = num(req.body?.minPercent, -1);
    const maxPercent = num(req.body?.maxPercent, -1);
    const gradePoint = num(req.body?.gradePoint, 0);
    const isPass = req.body?.isPass !== false;
    const remarks = str(req.body?.remarks, 120);
    const sortOrder = Math.round(num(req.body?.sortOrder, 1));
    if (!label || minPercent < 0 || maxPercent > 100 || maxPercent < minPercent) {
      return res.status(400).json({ error: 'Provide a valid grade label and percentage range (0–100).' });
    }
    const r = await pool.query(
      'INSERT INTO grade_scales (id,label,"minPercent","maxPercent","gradePoint","isPass",remarks,"sortOrder") VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *',
      [randomUUID(), label, minPercent, maxPercent, gradePoint, isPass, remarks, sortOrder]
    );
    res.status(201).json({ scale: mapScale(r.rows[0]) });
  }));

  router.put('/grade-scales/:id', auth, admin, wrap(async (req, res) => {
    const label = str(req.body?.label, 20);
    const minPercent = num(req.body?.minPercent, -1);
    const maxPercent = num(req.body?.maxPercent, -1);
    const gradePoint = num(req.body?.gradePoint, 0);
    const isPass = req.body?.isPass !== false;
    const remarks = str(req.body?.remarks, 120);
    if (!label || minPercent < 0 || maxPercent > 100 || maxPercent < minPercent) {
      return res.status(400).json({ error: 'Provide a valid grade label and percentage range.' });
    }
    const r = await pool.query(
      'UPDATE grade_scales SET label=$1,"minPercent"=$2,"maxPercent"=$3,"gradePoint"=$4,"isPass"=$5,remarks=$6 WHERE id=$7 RETURNING *',
      [label, minPercent, maxPercent, gradePoint, isPass, remarks, req.params.id]
    );
    if (!r.rowCount) return res.status(404).json({ error: 'Grade scale not found.' });
    res.json({ scale: mapScale(r.rows[0]) });
  }));

  router.delete('/grade-scales/:id', auth, admin, wrap(async (req, res) => {
    const r = await pool.query('DELETE FROM grade_scales WHERE id=$1', [req.params.id]);
    if (!r.rowCount) return res.status(404).json({ error: 'Grade scale not found.' });
    res.json({ ok: true });
  }));

  // ── Exams ──
  router.get('/exams', auth, staffOnly, wrap(async (req, res) => {
    const ay = str(req.query.academicYear, 20);
    const r = ay
      ? await pool.query('SELECT * FROM exams WHERE "academicYear"=$1 ORDER BY "createdAt" DESC', [ay])
      : await pool.query('SELECT * FROM exams ORDER BY "createdAt" DESC');
    res.json({ exams: r.rows.map(mapExam) });
  }));

  router.post('/exams', auth, admin, wrap(async (req, res) => {
    const name = str(req.body?.name, 140);
    const examType = str(req.body?.examType, 40) || 'Unit Test';
    const academicYear = str(req.body?.academicYear, 20) || currentAcademicYear();
    const classId = str(req.body?.classId, 100) || null;
    const startDate = str(req.body?.startDate, 20);
    const endDate = str(req.body?.endDate, 20);
    const passPercentage = Math.max(1, Math.min(100, num(req.body?.passPercentage, 40)));
    const status = str(req.body?.status, 20) || 'Scheduled';
    const notes = str(req.body?.notes, 400);
    if (!name) return res.status(400).json({ error: 'Exam name is required.' });
    if (!EXAM_TYPES.includes(examType as never)) return res.status(400).json({ error: 'Invalid exam type.' });
    if (!EXAM_STATUSES.includes(status as never)) return res.status(400).json({ error: 'Invalid exam status.' });
    if (!validDate(startDate) || !validDate(endDate)) return res.status(400).json({ error: 'Dates must use YYYY-MM-DD.' });
    const r = await pool.query(
      `INSERT INTO exams (id,name,"examType","academicYear","classId","startDate","endDate","passPercentage",status,notes,"createdBy")
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
      [randomUUID(), name, examType, academicYear, classId, startDate, endDate, passPercentage, status, notes, req.user?.email || req.user?.name || 'admin']
    );
    res.status(201).json({ exam: mapExam(r.rows[0]) });
  }));

  router.patch('/exams/:id', auth, admin, wrap(async (req, res) => {
    const curRes = await pool.query('SELECT * FROM exams WHERE id=$1', [req.params.id]);
    const cur = curRes.rows[0];
    if (!cur) return res.status(404).json({ error: 'Exam not found.' });
    const name = str(req.body?.name, 140) || String(cur.name);
    const status = str(req.body?.status, 20) || String(cur.status);
    const passPercentage = req.body?.passPercentage !== undefined ? Math.max(1, Math.min(100, num(req.body.passPercentage, 40))) : Number(cur.passPercentage);
    if (!EXAM_STATUSES.includes(status as never)) return res.status(400).json({ error: 'Invalid exam status.' });
    const r = await pool.query(
      'UPDATE exams SET name=$1,status=$2,"passPercentage"=$3 WHERE id=$4 RETURNING *',
      [name, status, passPercentage, req.params.id]
    );
    res.json({ exam: mapExam(r.rows[0]) });
  }));

  router.delete('/exams/:id', auth, admin, wrap(async (req, res) => {
    const r = await pool.query('DELETE FROM exams WHERE id=$1', [req.params.id]);
    if (!r.rowCount) return res.status(404).json({ error: 'Exam not found.' });
    res.json({ ok: true });
  }));

  // ── Exam Schedules ──
  router.get('/schedules', auth, staffOnly, wrap(async (req, res) => {
    const examId = str(req.query.examId, 100);
    const classId = str(req.query.classId, 100);
    const clauses: string[] = [];
    const values: unknown[] = [];
    if (examId) { values.push(examId); clauses.push(`"examId"=$${values.length}`); }
    if (classId) { values.push(classId); clauses.push(`"classId"=$${values.length}`); }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const r = await pool.query(`SELECT * FROM exam_schedules ${where} ORDER BY "examDate" ASC, "startTime" ASC`, values);
    res.json({ schedules: r.rows.map(mapSchedule) });
  }));

  router.post('/schedules', auth, admin, wrap(async (req, res) => {
    const examId = str(req.body?.examId, 100);
    const classId = str(req.body?.classId, 100);
    const subject = str(req.body?.subject, 120);
    const examDate = str(req.body?.examDate, 20);
    const startTime = str(req.body?.startTime, 10) || '09:00';
    const endTime = str(req.body?.endTime, 10) || '12:00';
    const room = str(req.body?.room, 60);
    const theoryMax = num(req.body?.theoryMax, 70);
    const practicalMax = num(req.body?.practicalMax, 20);
    const internalMax = num(req.body?.internalMax, 10);
    const totalMax = theoryMax + practicalMax + internalMax;
    const passMarks = num(req.body?.passMarks, round2(totalMax * 0.4));
    const invigilatorId = str(req.body?.invigilatorId, 100) || null;
    if (!examId || !classId || !subject || !examDate || !/^\d{4}-\d{2}-\d{2}$/.test(examDate)) {
      return res.status(400).json({ error: 'Exam, class, subject, and valid exam date are required.' });
    }
    if (totalMax <= 0) return res.status(400).json({ error: 'Total max marks must be greater than zero.' });
    const r = await pool.query(
      `INSERT INTO exam_schedules (id,"examId","classId",subject,"examDate","startTime","endTime",room,"theoryMax","practicalMax","internalMax","passMarks","invigilatorId")
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING *`,
      [randomUUID(), examId, classId, subject, examDate, startTime, endTime, room, theoryMax, practicalMax, internalMax, passMarks, invigilatorId]
    );
    res.status(201).json({ schedule: mapSchedule(r.rows[0]) });
  }));

  router.delete('/schedules/:id', auth, admin, wrap(async (req, res) => {
    const r = await pool.query('DELETE FROM exam_schedules WHERE id=$1', [req.params.id]);
    if (!r.rowCount) return res.status(404).json({ error: 'Schedule not found.' });
    res.json({ ok: true });
  }));

  // ── Subject-wise Marks Entry (Theory + Practical + Internal) ──
  router.get('/marks', auth, staffOnly, wrap(async (req, res) => {
    const examId = str(req.query.examId, 100);
    const classId = str(req.query.classId, 100);
    const subject = str(req.query.subject, 120);
    if (!examId) return res.status(400).json({ error: 'examId is required.' });
    if (req.user?.role === 'teacher' && classId) {
      const allowed = await teacherClassIds(req.user.teacherId);
      if (!allowed.includes(classId)) return res.status(403).json({ error: 'Class access required.' });
    }
    const clauses = ['"examId"=$1'];
    const values: unknown[] = [examId];
    if (classId) { values.push(classId); clauses.push(`"classId"=$${values.length}`); }
    if (subject) { values.push(subject); clauses.push(`lower(subject)=lower($${values.length})`); }
    const [mRes, stuRes] = await Promise.all([
      pool.query(`SELECT * FROM exam_marks WHERE ${clauses.join(' AND ')} ORDER BY subject ASC`, values),
      pool.query('SELECT id,name,"admissionNo" FROM students')
    ]);
    const stuMap = new Map(stuRes.rows.map(s => [String(s.id), s]));
    const marks = mRes.rows.map(r => {
      const s = stuMap.get(String(r.studentId));
      return mapMark(r, String(s?.name || 'Student'), String(s?.admissionNo || ''));
    });
    res.json({ marks });
  }));

  router.post('/marks/bulk', auth, staffOnly, wrap(async (req, res) => {
    const examId = str(req.body?.examId, 100);
    const classId = str(req.body?.classId, 100);
    const scheduleId = str(req.body?.scheduleId, 100) || null;
    const subject = str(req.body?.subject, 120);
    const theoryMax = num(req.body?.theoryMax, 70);
    const practicalMax = num(req.body?.practicalMax, 20);
    const internalMax = num(req.body?.internalMax, 10);
    const passMarks = num(req.body?.passMarks, round2((theoryMax + practicalMax + internalMax) * 0.4));
    const entries = req.body?.entries;

    if (!examId || !classId || !subject || !Array.isArray(entries) || !entries.length) {
      return res.status(400).json({ error: 'Exam, class, subject, and at least one student mark entry are required.' });
    }
    if (req.user?.role === 'teacher') {
      const allowed = await teacherClassIds(req.user.teacherId);
      if (!allowed.includes(classId)) return res.status(403).json({ error: 'You can only enter marks for your assigned classes.' });
    }
    if (theoryMax + practicalMax + internalMax <= 0) {
      return res.status(400).json({ error: 'Total maximum marks must be greater than zero.' });
    }

    const scales = await loadScales();
    const actor = req.user?.email || req.user?.name || 'admin';
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      let saved = 0;
      for (const e of entries) {
        const studentId = str(e?.studentId, 100);
        if (!studentId) continue;
        const isAbsent = Boolean(e?.isAbsent);
        const theoryMarks = isAbsent ? 0 : Math.min(theoryMax, num(e?.theoryMarks, 0));
        const practicalMarks = isAbsent ? 0 : Math.min(practicalMax, num(e?.practicalMarks, 0));
        const internalMarks = isAbsent ? 0 : Math.min(internalMax, num(e?.internalMarks, 0));
        const calc = computeMarkTotals(
          { theoryMarks, theoryMax, practicalMarks, practicalMax, internalMarks, internalMax, passMarks, isAbsent },
          scales
        );
        await client.query(
          `INSERT INTO exam_marks (
            id,"examId","scheduleId","studentId","classId",subject,
            "theoryMarks","theoryMax","practicalMarks","practicalMax","internalMarks","internalMax",
            "totalObtained","totalMax","passMarks",percentage,grade,"gradePoint",passed,"isAbsent",remarks,"enteredBy","updatedAt"
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,now())
          ON CONFLICT ("examId","studentId",subject) DO UPDATE SET
            "scheduleId"=EXCLUDED."scheduleId",
            "classId"=EXCLUDED."classId",
            "theoryMarks"=EXCLUDED."theoryMarks",
            "theoryMax"=EXCLUDED."theoryMax",
            "practicalMarks"=EXCLUDED."practicalMarks",
            "practicalMax"=EXCLUDED."practicalMax",
            "internalMarks"=EXCLUDED."internalMarks",
            "internalMax"=EXCLUDED."internalMax",
            "totalObtained"=EXCLUDED."totalObtained",
            "totalMax"=EXCLUDED."totalMax",
            "passMarks"=EXCLUDED."passMarks",
            percentage=EXCLUDED.percentage,
            grade=EXCLUDED.grade,
            "gradePoint"=EXCLUDED."gradePoint",
            passed=EXCLUDED.passed,
            "isAbsent"=EXCLUDED."isAbsent",
            remarks=EXCLUDED.remarks,
            "enteredBy"=EXCLUDED."enteredBy",
            "updatedAt"=now()`,
          [
            randomUUID(), examId, scheduleId, studentId, classId, subject,
            theoryMarks, theoryMax, practicalMarks, practicalMax, internalMarks, internalMax,
            calc.totalObtained, calc.totalMax, passMarks, calc.percentage, calc.grade, calc.gradePoint,
            calc.passed, isAbsent, str(e?.remarks, 200) || calc.remarks, actor
          ]
        );
        saved++;
      }
      await client.query('COMMIT');
      res.json({ ok: true, saved });
    } catch (err) { await client.query('ROLLBACK'); throw err; }
    finally { client.release(); }
  }));

  // ── Result Calculation, Ranking, Pass/Fail & Analytics ──
  router.get('/results', auth, staffOnly, wrap(async (req, res) => {
    const examId = str(req.query.examId, 100);
    const classId = str(req.query.classId, 100);
    if (!examId) return res.status(400).json({ error: 'examId is required.' });
    const data = await computeResultsForExam(examId, classId);
    if (!data) return res.status(404).json({ error: 'Exam not found.' });
    if (req.user?.role === 'teacher') {
      const allowed = await teacherClassIds(req.user.teacherId);
      const filtered = data.results.filter(r => allowed.includes(r.classId));
      res.json({ ...data, results: filtered });
      return;
    }
    res.json(data);
  }));

  router.post('/results/publish', auth, admin, wrap(async (req, res) => {
    const examId = str(req.body?.examId, 100);
    const r = await pool.query('UPDATE exams SET status=\'Published\' WHERE id=$1 RETURNING *', [examId]);
    if (!r.rowCount) return res.status(404).json({ error: 'Exam not found.' });
    res.json({ exam: mapExam(r.rows[0]) });
  }));

  // ── Parent Result Notifications ──
  router.get('/notifications', auth, admin, wrap(async (req, res) => {
    const examId = str(req.query.examId, 100);
    const [nRes, stuRes] = await Promise.all([
      examId
        ? pool.query('SELECT * FROM result_notifications WHERE "examId"=$1 ORDER BY "createdAt" DESC LIMIT 200', [examId])
        : pool.query('SELECT * FROM result_notifications ORDER BY "createdAt" DESC LIMIT 200'),
      pool.query('SELECT id,name FROM students')
    ]);
    const stuMap = new Map(stuRes.rows.map(s => [String(s.id), String(s.name)]));
    res.json({
      notifications: nRes.rows.map(r => ({
        id: String(r.id),
        examId: String(r.examId),
        studentId: String(r.studentId),
        studentName: stuMap.get(String(r.studentId)) || 'Student',
        recipientName: String(r.recipientName || ''),
        phone: String(r.phone || ''),
        message: String(r.message),
        provider: String(r.provider || 'Simulated (Log)'),
        status: String(r.status),
        sentBy: String(r.sentBy || ''),
        createdAt: r.createdAt ? new Date(r.createdAt).toISOString() : ''
      }))
    });
  }));

  router.post('/notifications/send', auth, admin, wrap(async (req, res) => {
    const examId = str(req.body?.examId, 100);
    const classId = str(req.body?.classId, 100);
    const studentIds = Array.isArray(req.body?.studentIds) ? req.body.studentIds.map((x: unknown) => str(x, 100)).filter(Boolean) : null;
    if (!examId) return res.status(400).json({ error: 'examId is required.' });
    const data = await computeResultsForExam(examId, classId);
    if (!data) return res.status(404).json({ error: 'Exam not found.' });

    const targets = studentIds && studentIds.length
      ? data.results.filter(r => studentIds.includes(r.studentId))
      : data.results;
    if (!targets.length) return res.status(400).json({ error: 'No calculated student results available to notify.' });

    const actor = req.user?.email || req.user?.name || 'admin';
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      for (const r of targets) {
        const phone = r.phone || 'Not on file';
        const status = phone === 'Not on file' ? 'Queued' : 'Sent';
        const message = `Dear ${r.parentName}, ${data.exam.name} result for ${r.studentName}: ${r.totalObtained}/${r.totalMax} (${r.percentage}%), Grade ${r.grade}, Rank #${r.rank} — ${r.resultStatus}.`;
        await client.query(
          `INSERT INTO result_notifications (id,"examId","studentId","recipientName",phone,message,provider,status,"sentBy")
           VALUES ($1,$2,$3,$4,$5,$6,'Simulated (Log)',$7,$8)`,
          [randomUUID(), examId, r.studentId, r.parentName, phone, message, status, actor]
        );
      }
      await client.query('COMMIT');
      res.status(201).json({ sent: targets.length });
    } catch (err) { await client.query('ROLLBACK'); throw err; }
    finally { client.release(); }
  }));

  return router;
}
