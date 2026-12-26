import { createHash } from 'node:crypto';
import { pool } from './db';
import { academicYear, dateKey, dayOffset } from '../shared/model';
import { computeMarkTotals, DEFAULT_GRADE_SCALES } from '../shared/exams';

// Deterministic IDs make this script safe to run repeatedly (no duplicates or overwrites).
function seedId(prefix: string, ...parts: string[]) {
  return `demo-${prefix}-` + createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0, 20);
}

function monthDayOffset(daysAgo: number): string {
  return dayOffset(-daysAgo);
}

async function main() {
  const client = await pool.connect();
  const counts: Record<string, number> = {};
  const addCount = (key: string, n: number | null | undefined) => {
    counts[key] = (counts[key] || 0) + (n || 0);
  };

  try {
    await client.query('BEGIN');

    const year = academicYear();
    const classes = (await client.query<{ id: string; name: string; section: string }>('SELECT id,name,section FROM classes ORDER BY id')).rows;
    const students = (await client.query<{ id: string; name: string; "classId": string; "admissionNo": string; "fatherName": string; "fatherPhone": string; phone: string }>('SELECT id,name,"classId","admissionNo","fatherName","fatherPhone",phone FROM students ORDER BY name')).rows;
    const teachers = (await client.query<{ id: string; name: string; "employeeId": string; subject: string; "staffType": string }>('SELECT id,name,"employeeId",subject,"staffType" FROM teachers ORDER BY name')).rows;
    const feeStructures = (await client.query<{ id: string; "classId": string; description: string; amount: string }>('SELECT id,"classId",description,amount FROM fee_structures ORDER BY id LIMIT 20')).rows;
    const existingFees = (await client.query<{ id: string; "studentId": string; description: string; amount: string }>('SELECT id,"studentId",description,amount FROM fees ORDER BY id LIMIT 20')).rows;

    if (!classes.length || !students.length || !teachers.length) {
      throw new Error('Seed requires at least 1 class, 1 student, and 1 teacher. Run npm run db:setup first.');
    }

    const primaryClass = classes[0];
    const secondaryClass = classes[1] || classes[0];
    const class1Students = students.filter(s => s.classId === primaryClass.id);
    const activeStudents = class1Students.length ? class1Students : students.slice(0, 6);
    const sampleTeacher = teachers[0];
    const subTeacher = teachers[1] || teachers[0];
    const subjects = ['Mathematics', 'Science', 'English', 'Social Studies', 'Computer Science'];

    // Ensure subjects exist in class_subjects so dropdowns populate cleanly
    for (const cls of classes.slice(0, 3)) {
      for (const subj of subjects) {
        await client.query(
          'INSERT INTO class_subjects (id,"classId",name) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING',
          [seedId('csub', cls.id, subj), cls.id, subj]
        );
      }
    }

    // ── 1. Academic Management Sample Data ──
    const yrStart = Number(year.slice(0, 4));
    for (const ay of [
      { name: `${yrStart - 1}-${yrStart}`, start: `${yrStart - 1}-07-01`, end: `${yrStart}-06-30`, status: 'Closed', current: false },
      { name: year, start: `${yrStart}-07-01`, end: `${yrStart + 1}-06-30`, status: 'Active', current: true },
      { name: `${yrStart + 1}-${yrStart + 2}`, start: `${yrStart + 1}-07-01`, end: `${yrStart + 2}-06-30`, status: 'Upcoming', current: false }
    ]) {
      const r = await client.query(
        'INSERT INTO academic_years (id,name,"startDate","endDate",status,"isCurrent") VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING',
        [seedId('ay', ay.name), ay.name, ay.start, ay.end, ay.status, ay.current]
      );
      addCount('academic_years', r.rowCount);
    }

    for (const cls of classes.slice(0, 3)) {
      const r = await client.query(
        'INSERT INTO sections (id,"classId",name,room,capacity,status) VALUES ($1,$2,$3,$4,40,\'Active\') ON CONFLICT DO NOTHING',
        [seedId('sec', cls.id, cls.section || 'A'), cls.id, cls.section || 'A', `Room ${cls.name.replace(/\D/g, '') || '101'}`]
      );
      addCount('sections', r.rowCount);
    }

    for (const [idx, s] of subjects.entries()) {
      const r = await client.query(
        'INSERT INTO subjects (id,name,code,type,description,status) VALUES ($1,$2,$3,$4,$5,\'Active\') ON CONFLICT DO NOTHING',
        [seedId('subj', s), s, s.slice(0, 3).toUpperCase() + (101 + idx), idx === 4 ? 'Lab' : 'Core', `${s} curriculum`]
      );
      addCount('subjects', r.rowCount);
    }

    const sylId = seedId('syl', year, primaryClass.id, 'Mathematics', 'Unit 1');
    for (const [i, item] of [
      { id: sylId, subj: 'Mathematics', title: 'Unit 1: Linear Equations', est: 10, comp: 10, status: 'Completed', due: dayOffset(-10) },
      { id: seedId('syl', year, primaryClass.id, 'Mathematics', 'Unit 2'), subj: 'Mathematics', title: 'Unit 2: Quadratic Equations', est: 12, comp: 7, status: 'In Progress', due: dayOffset(14) },
      { id: seedId('syl', year, primaryClass.id, 'Science', 'Unit 1'), subj: 'Science', title: 'Unit 1: Chemical Reactions', est: 8, comp: 2, status: 'Planned', due: dayOffset(25) }
    ].entries()) {
      const r = await client.query(
        'INSERT INTO syllabi (id,"academicYear","classId",subject,"unitTitle",description,"estimatedPeriods","completedPeriods","targetDate",status) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT DO NOTHING',
        [item.id, year, primaryClass.id, item.subj, item.title, `Core concepts and problem solving (${i + 1})`, item.est, item.comp, item.due, item.status]
      );
      addCount('syllabi', r.rowCount);
    }

    for (const lp of [
      { title: 'Solving two-variable linear equations', subj: 'Mathematics', d: dayOffset(-2), status: 'Delivered' },
      { title: 'Factorization & discriminant method', subj: 'Mathematics', d: dayOffset(2), status: 'Planned' },
      { title: 'Balancing chemical equations lab', subj: 'Science', d: dayOffset(5), status: 'Planned' }
    ]) {
      const r = await client.query(
        'INSERT INTO lesson_plans (id,"academicYear","classId",subject,"teacherId","syllabusId",title,objectives,"plannedDate","durationMinutes",status,notes) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,45,$10,\'Seeded lesson plan\') ON CONFLICT DO NOTHING',
        [seedId('lp', primaryClass.id, lp.title), year, primaryClass.id, lp.subj, sampleTeacher.id, sylId, lp.title, `Students will master ${lp.title.toLowerCase()}.`, lp.d, lp.status]
      );
      addCount('lesson_plans', r.rowCount);
    }

    for (const ev of [
      { title: 'Annual Science Fair', type: 'Event', s: dayOffset(12), e: dayOffset(13), aud: 'Everyone' },
      { title: 'Parent-Teacher Meeting (PTM)', type: 'Meeting', s: dayOffset(18), e: dayOffset(18), aud: 'Parents' },
      { title: 'Final Exam Prep Week', type: 'Exam', s: dayOffset(28), e: dayOffset(34), aud: 'Students' }
    ]) {
      const r = await client.query(
        'INSERT INTO academic_events (id,"academicYear",title,"eventType","startDate","endDate",description,audience) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT DO NOTHING',
        [seedId('ev', year, ev.title), year, ev.title, ev.type, ev.s, ev.e, `${ev.title} scheduled on campus.`, ev.aud]
      );
      addCount('academic_events', r.rowCount);
    }

    for (const hol of [
      { name: 'Republic Day', s: `${yrStart + 1}-01-26`, e: `${yrStart + 1}-01-26`, type: 'National' },
      { name: 'Winter Break', s: dayOffset(4), e: dayOffset(8), type: 'Vacation' }
    ]) {
      const r = await client.query(
        'INSERT INTO school_holidays (id,"academicYear",name,"startDate","endDate","holidayType",description) VALUES ($1,$2,$3,$4,$5,$6,\'School closed\') ON CONFLICT DO NOTHING',
        [seedId('hol', year, hol.name), year, hol.name, hol.s, hol.e, hol.type]
      );
      addCount('school_holidays', r.rowCount);
    }

    for (const p of [
      { name: 'Period 1', s: '08:30', e: '09:15', ord: 1, brk: false },
      { name: 'Period 2', s: '09:15', e: '10:00', ord: 2, brk: false },
      { name: 'Morning Break', s: '10:00', e: '10:20', ord: 3, brk: true },
      { name: 'Period 3', s: '10:20', e: '11:05', ord: 4, brk: false },
      { name: 'Period 4', s: '11:05', e: '11:50', ord: 5, brk: false }
    ]) {
      const r = await client.query(
        'INSERT INTO bell_periods (id,name,"startTime","endTime","periodOrder","isBreak") VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING',
        [seedId('per', p.name), p.name, p.s, p.e, p.ord, p.brk]
      );
      addCount('bell_periods', r.rowCount);
    }

    if (teachers.length >= 1) {
      const r = await client.query(
        'INSERT INTO substitute_assignments (id,date,"classId",subject,"periodTime","originalTeacherId","substituteTeacherId",reason,status) VALUES ($1,$2,$3,\'Mathematics\',\'09:15–10:00\',$4,$5,\'Medical leave\',\'Assigned\') ON CONFLICT DO NOTHING',
        [seedId('sub', primaryClass.id, dateKey()), dateKey(), primaryClass.id, sampleTeacher.id, subTeacher.id]
      );
      addCount('substitute_assignments', r.rowCount);
    }

    // ── 2. Fees & Accounts Sample Data ──
    const yrPrefix = year.slice(0, 4);
    const feeSampleStudents = activeStudents.slice(0, 5);
    const paymentModes = ['Cash', 'Online', 'Cheque', 'UPI', 'Card'] as const;

    for (const [i, stu] of feeSampleStudents.entries()) {
      const feeRef = existingFees.find(f => f.studentId === stu.id);
      const amount = feeRef ? Number(feeRef.amount || 450) : 500 + i * 100;
      const receiptNo = `FEE-${yrPrefix}-${String(9001 + i).padStart(4, '0')}`;
      const payId = seedId('pay', stu.id, receiptNo);
      const discount = i === 1 ? 100 : 0;
      const fine = i === 2 ? 50 : 0;
      const net = amount - discount + fine;
      const mode = paymentModes[i % paymentModes.length];

      const pr = await client.query(
        `INSERT INTO fee_payments (
          id,"receiptNo","studentId","feeId","academicYear",description,
          amount,"discountAmount","fineAmount","netAmount","paymentMode","referenceNo","chequeNo","bankName",
          "paidDate","receivedBy",notes,status
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,'seed-script','Sample payment record',$16)
        ON CONFLICT DO NOTHING`,
        [
          payId, receiptNo, stu.id, feeRef?.id || null, year, feeRef?.description || 'Tuition Fee — Term 1',
          amount, discount, fine, net, mode,
          mode === 'Online' || mode === 'UPI' || mode === 'Card' ? `TXN-DEMO-${1001 + i}` : '',
          mode === 'Cheque' ? `CHQ-450${i}` : '',
          mode === 'Cheque' ? 'State Bank' : '',
          dayOffset(-(i * 2)), i === 4 ? 'Refunded' : 'Completed'
        ]
      );
      addCount('fee_payments', pr.rowCount);

      if (i === 4) {
        const rf = await client.query(
          'INSERT INTO fee_refunds (id,"paymentId","studentId","receiptNo",amount,"refundDate","refundMode","referenceNo",reason,status,"processedBy") VALUES ($1,$2,$3,$4,$5,$6,\'Online\',\'REF-DEMO-9005\',\'Overpayment adjustment\',\'Processed\',\'seed-script\') ON CONFLICT DO NOTHING',
          [seedId('refund', payId), payId, stu.id, receiptNo, net, dayOffset(-1)]
        );
        addCount('fee_refunds', rf.rowCount);
      } else if (i === 0) {
        const rf = await client.query(
          'INSERT INTO fee_refunds (id,"paymentId","studentId","receiptNo",amount,"refundDate","refundMode","referenceNo",reason,status) VALUES ($1,$2,$3,$4,100,$5,\'Cash\',\'\',\'Transport route cancelled\',\'Pending\') ON CONFLICT DO NOTHING',
          [seedId('refund-pend', payId), payId, stu.id, receiptNo, dateKey()]
        );
        addCount('fee_refunds', rf.rowCount);
      }

      // Fine records (Pending + Paid + Waived, including overdue)
      const fineStatus = i === 0 ? 'Pending' : i === 1 ? 'Paid' : i === 2 ? 'Waived' : 'Pending';
      const fr = await client.query(
        'INSERT INTO fee_fines (id,"studentId","academicYear",reason,amount,"appliedDate",status,"paidDate","paymentMode","receiptNo") VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT DO NOTHING',
        [
          seedId('fine', stu.id, year), stu.id, year,
          i % 2 === 0 ? 'Late tuition fee penalty' : 'Library overdue fine',
          75 + i * 25, dayOffset(-(12 - i)), fineStatus,
          fineStatus === 'Paid' ? dayOffset(-3) : '', fineStatus === 'Paid' ? 'Cash' : '', fineStatus === 'Paid' ? receiptNo : ''
        ]
      );
      addCount('fee_fines', fr.rowCount);

      // Discounts & Scholarships
      if (i < 3) {
        const dr = await client.query(
          'INSERT INTO fee_discounts (id,"studentId","academicYear",title,"discountType",value,reason,status,"approvedBy") VALUES ($1,$2,$3,$4,$5,$6,$7,$8,\'admin@campusly.edu\') ON CONFLICT DO NOTHING',
          [
            seedId('disc', stu.id, year), stu.id, year,
            i === 0 ? 'Merit Scholarship' : i === 1 ? 'Sibling Concession' : 'Sports Grant',
            i === 0 ? 'Percentage' : 'Fixed',
            i === 0 ? 15 : 150,
            'Approved academic year concession',
            i === 2 ? 'Revoked' : 'Active'
          ]
        );
        addCount('fee_discounts', dr.rowCount);
      }

      // Installments (1 overdue Pending, 1 Paid, 1 upcoming Pending)
      const fsId = feeStructures[0]?.id || null;
      for (const inst of [
        { no: 1, title: 'Tuition Installment (1/3)', amt: 200, due: dayOffset(-25), st: i % 2 === 0 ? 'Paid' : 'Pending' },
        { no: 2, title: 'Tuition Installment (2/3)', amt: 200, due: dayOffset(-5), st: 'Pending' },
        { no: 3, title: 'Tuition Installment (3/3)', amt: 200, due: dayOffset(25), st: 'Pending' }
      ]) {
        const ir = await client.query(
          'INSERT INTO fee_installments (id,"studentId","academicYear","structureId",title,"installmentNo",amount,"dueDate",status,"paidDate","paymentMode","receiptNo") VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) ON CONFLICT DO NOTHING',
          [
            seedId('inst', stu.id, String(inst.no)), stu.id, year, fsId, inst.title, inst.no, inst.amt, inst.due, inst.st,
            inst.st === 'Paid' ? dayOffset(-26) : '', inst.st === 'Paid' ? 'Online' : '', inst.st === 'Paid' ? receiptNo : ''
          ]
        );
        addCount('fee_installments', ir.rowCount);
      }
    }

    // ── 3. Attendance Management Sample Data ──
    for (let d = 0; d < 14; d++) {
      const dt = monthDayOffset(d);
      for (const [si, stu] of activeStudents.slice(0, 8).entries()) {
        // Intentionally give student index 2 low attendance so Low Attendance Alerts populate!
        let st = 'Present';
        if (si === 2) st = d % 3 === 0 ? 'Present' : d % 4 === 0 ? 'Half Day' : 'Absent';
        else if ((si + d) % 7 === 0) st = 'Absent';
        else if ((si + d) % 5 === 0) st = 'Late';
        else if ((si + d) % 6 === 0) st = 'Half Day';
        const r = await client.query(
          'INSERT INTO attendance (id,"studentId",date,status) VALUES ($1,$2,$3,$4) ON CONFLICT ("studentId",date) DO NOTHING',
          [seedId('att', stu.id, dt), stu.id, dt, st]
        );
        addCount('attendance', r.rowCount);
      }
      for (const [ti, tch] of teachers.slice(0, 5).entries()) {
        const st = (ti + d) % 9 === 0 ? 'On Leave' : (ti + d) % 6 === 0 ? 'Half Day' : (ti + d) % 5 === 0 ? 'Late' : 'Present';
        const r = await client.query(
          'INSERT INTO staff_attendance (id,"teacherId",date,status,notes) VALUES ($1,$2,$3,$4,$5) ON CONFLICT ("teacherId",date) DO NOTHING',
          [seedId('satt', tch.id, dt), tch.id, dt, st, st === 'On Leave' ? 'Approved leave' : '']
        );
        addCount('staff_attendance', r.rowCount);
      }
    }

    // Corrections (Pending, Approved, Rejected)
    for (const [ci, corr] of [
      { type: 'student', pid: activeStudents[0].id, dt: dayOffset(-2), orig: 'Absent', req: 'Present', reason: 'Medical certificate submitted', st: 'Pending' },
      { type: 'staff', pid: sampleTeacher.id, dt: dayOffset(-3), orig: 'Late', req: 'Present', reason: 'Biometric terminal sync delay', st: 'Approved' },
      { type: 'student', pid: activeStudents[1]?.id || activeStudents[0].id, dt: dayOffset(-4), orig: 'Absent', req: 'Half Day', reason: 'No supporting note provided', st: 'Rejected' }
    ].entries()) {
      const r = await client.query(
        'INSERT INTO attendance_corrections (id,"targetType","personId",date,"originalStatus","requestedStatus",reason,status,"requestedBy","reviewedBy","reviewedAt") VALUES ($1,$2,$3,$4,$5,$6,$7,$8,\'teacher@campusly.edu\',$9,$10) ON CONFLICT DO NOTHING',
        [
          seedId('corr', String(ci), corr.pid, corr.dt), corr.type, corr.pid, corr.dt, corr.orig, corr.req, corr.reason, corr.st,
          corr.st === 'Pending' ? '' : 'admin@campusly.edu', corr.st === 'Pending' ? '' : new Date().toISOString()
        ]
      );
      addCount('attendance_corrections', r.rowCount);
    }

    // Parent SMS Log
    const lowStu = activeStudents[2] || activeStudents[0];
    const smsRes = await client.query(
      'INSERT INTO sms_notifications (id,"studentId","recipientName",phone,category,message,provider,status,"sentBy") VALUES ($1,$2,$3,$4,\'Low Attendance\',$5,\'Simulated (Log)\',\'Sent\',\'admin@campusly.edu\') ON CONFLICT DO NOTHING',
      [
        seedId('sms', lowStu.id, dateKey()), lowStu.id,
        lowStu.fatherName || 'Parent / Guardian', lowStu.fatherPhone || lowStu.phone || '+91-9876543210',
        `Dear Parent, ${lowStu.name}'s attendance is below 75%. Please contact the school.`
      ]
    );
    addCount('sms_notifications', smsRes.rowCount);

    // Biometric Device & Logs
    const bioDevId = seedId('biodev', 'BIO-GATE-01');
    const demoKeyHash = createHash('sha256').update('bio_demo_test_key_do_not_use_in_prod').digest('hex');
    const bdr = await client.query(
      'INSERT INTO biometric_devices (id,name,"deviceCode",location,"targetType","apiKeyHash","apiKeyPreview",status,"lastSyncAt") VALUES ($1,\'Main Gate Terminal\',\'BIO-GATE-01\',\'Block A Entrance\',\'both\',$2,\'bio_demo...prod\',\'Active\',$3) ON CONFLICT DO NOTHING',
      [bioDevId, demoKeyHash, new Date().toISOString()]
    );
    addCount('biometric_devices', bdr.rowCount);

    for (const log of [
      { code: activeStudents[0].admissionNo || activeStudents[0].id, type: 'student', pid: activeStudents[0].id, dir: 'IN', st: 'Present', match: 'Processed', note: 'Marked Present at 08:42' },
      { code: sampleTeacher.employeeId || sampleTeacher.id, type: 'staff', pid: sampleTeacher.id, dir: 'IN', st: 'Late', match: 'Processed', note: 'Marked Late at 09:24' },
      { code: 'UNKNOWN-BADGE-99', type: 'unknown', pid: null, dir: 'IN', st: '', match: 'Unmatched', note: 'No matching admissionNo, employeeId, email, or ID found.' }
    ]) {
      const blr = await client.query(
        'INSERT INTO biometric_logs (id,"deviceId","deviceCode","personCode","userType","personId",direction,"punchedAt","attendanceDate","markedStatus","matchStatus",note) VALUES ($1,$2,\'BIO-GATE-01\',$3,$4,$5,$6,$7,$8,$9,$10,$11) ON CONFLICT DO NOTHING',
        [seedId('biolog', log.code, dateKey()), bioDevId, log.code, log.type, log.pid, log.dir, new Date().toISOString(), dateKey(), log.st, log.match, log.note]
      );
      addCount('biometric_logs', blr.rowCount);
    }

    // QR Session & Logs
    const qrSesId = seedId('qrses', primaryClass.id, dateKey());
    const qsr = await client.query(
      'INSERT INTO qr_sessions (id,token,"classId",date,"expiresAt","createdBy",active) VALUES ($1,$2,$3,$4,$5,\'admin@campusly.edu\',true) ON CONFLICT DO NOTHING',
      [qrSesId, 'DEMOQR2026A1', primaryClass.id, dateKey(), new Date(Date.now() + 8 * 3600 * 1000).toISOString()]
    );
    addCount('qr_sessions', qsr.rowCount);

    const qlr = await client.query(
      'INSERT INTO qr_attendance_logs (id,"sessionId","userType","personId",code,"attendanceDate","markedStatus","scannedBy",source) VALUES ($1,$2,\'student\',$3,$4,$5,\'Present\',\'admin@campusly.edu\',\'QR Scanner\') ON CONFLICT DO NOTHING',
      [seedId('qrlog', activeStudents[0].id, dateKey()), qrSesId, activeStudents[0].id, `CAMP:S:${activeStudents[0].admissionNo || activeStudents[0].id}`, dateKey()]
    );
    addCount('qr_attendance_logs', qlr.rowCount);

    // ── 4. Examination & Results Sample Data ──
    const exam1Id = seedId('exam', year, 'Mid-Term Exam');
    const exam2Id = seedId('exam', year, 'Final Term Exam');
    for (const ex of [
      { id: exam1Id, name: 'Mid-Term Exam (Sample)', type: 'Mid-Term', status: 'Published', s: dayOffset(-20), e: dayOffset(-15) },
      { id: exam2Id, name: 'Final Term Exam (Sample)', type: 'Final', status: 'Scheduled', s: dayOffset(20), e: dayOffset(26) }
    ]) {
      const r = await client.query(
        'INSERT INTO exams (id,name,"examType","academicYear","classId","startDate","endDate","passPercentage",status,notes,"createdBy") VALUES ($1,$2,$3,$4,$5,$6,$7,40,$8,\'Seeded sample examination\',\'admin@campusly.edu\') ON CONFLICT DO NOTHING',
        [ex.id, ex.name, ex.type, year, primaryClass.id, ex.s, ex.e, ex.status]
      );
      addCount('exams', r.rowCount);
    }

    const examSubjects = ['Mathematics', 'Science', 'English'];
    const schedIds: Record<string, string> = {};
    for (const [si, subj] of examSubjects.entries()) {
      const sid = seedId('esched', exam1Id, primaryClass.id, subj);
      schedIds[subj] = sid;
      const sr = await client.query(
        'INSERT INTO exam_schedules (id,"examId","classId",subject,"examDate","startTime","endTime",room,"theoryMax","practicalMax","internalMax","passMarks","invigilatorId") VALUES ($1,$2,$3,$4,$5,\'09:00\',\'12:00\',$6,70,20,10,40,$7) ON CONFLICT DO NOTHING',
        [sid, exam1Id, primaryClass.id, subj, dayOffset(-(20 - si * 2)), `Hall ${si + 1}`, sampleTeacher.id]
      );
      addCount('exam_schedules', sr.rowCount);

      const sr2 = await client.query(
        'INSERT INTO exam_schedules (id,"examId","classId",subject,"examDate","startTime","endTime",room,"theoryMax","practicalMax","internalMax","passMarks","invigilatorId") VALUES ($1,$2,$3,$4,$5,\'09:00\',\'12:00\',$6,70,20,10,40,$7) ON CONFLICT DO NOTHING',
        [seedId('esched', exam2Id, primaryClass.id, subj), exam2Id, primaryClass.id, subj, dayOffset(20 + si * 2), `Hall ${si + 1}`, subTeacher.id]
      );
      addCount('exam_schedules', sr2.rowCount);
    }

    // Marks across students (top scorer, tie rank, average, failing student, absent case)
    const examStudents = activeStudents.slice(0, 6);
    for (const [i, stu] of examStudents.entries()) {
      for (const [j, subj] of examSubjects.entries()) {
        // Give student 0 and 1 distinct/tied high scores; student 4 failing math; student 5 absent in English
        const isAbsent = i === 5 && j === 2;
        let t = 52 + ((i * 7 + j * 5) % 16);
        let p = 15 + ((i + j) % 5);
        let intM = 7 + (i % 4);
        if (i === 0) { t = 65; p = 19; intM = 10; }
        if (i === 1 || i === 2) { t = 58; p = 17; intM = 9; } // tie rank #2!
        if (i === 4 && j === 0) { t = 18; p = 6; intM = 4; } // failing score (28/100)
        const calc = computeMarkTotals(
          { theoryMarks: t, theoryMax: 70, practicalMarks: p, practicalMax: 20, internalMarks: intM, internalMax: 10, passMarks: 40, isAbsent },
          DEFAULT_GRADE_SCALES
        );
        const mr = await client.query(
          `INSERT INTO exam_marks (
            id,"examId","scheduleId","studentId","classId",subject,
            "theoryMarks","theoryMax","practicalMarks","practicalMax","internalMarks","internalMax",
            "totalObtained","totalMax","passMarks",percentage,grade,"gradePoint",passed,"isAbsent",remarks,"enteredBy"
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,70,$8,20,$9,10,$10,100,40,$11,$12,$13,$14,$15,$16,'admin@campusly.edu')
          ON CONFLICT ("examId","studentId",subject) DO NOTHING`,
          [
            seedId('emark', exam1Id, stu.id, subj), exam1Id, schedIds[subj], stu.id, primaryClass.id, subj,
            isAbsent ? 0 : t, isAbsent ? 0 : p, isAbsent ? 0 : intM,
            calc.totalObtained, calc.percentage, calc.grade, calc.gradePoint, calc.passed, isAbsent, calc.remarks
          ]
        );
        addCount('exam_marks', mr.rowCount);
      }
    }

    const rnr = await client.query(
      'INSERT INTO result_notifications (id,"examId","studentId","recipientName",phone,message,provider,status,"sentBy") VALUES ($1,$2,$3,$4,$5,$6,\'Simulated (Log)\',\'Sent\',\'admin@campusly.edu\') ON CONFLICT DO NOTHING',
      [
        seedId('rnotif', exam1Id, examStudents[0].id), exam1Id, examStudents[0].id,
        examStudents[0].fatherName || 'Parent / Guardian', examStudents[0].fatherPhone || examStudents[0].phone || '+91-9876543210',
        `Dear Parent, Mid-Term Exam (Sample) result for ${examStudents[0].name}: 282/300 (94%), Grade A+, Rank #1 — PASS.`
      ]
    );
    addCount('result_notifications', rnr.rowCount);

    // ── 5. Homework & Assignments Sample Data ──
    const hwItems = [
      { id: seedId('hw', primaryClass.id, 'Algebra'), title: 'Chapter 4 Algebra Worksheet', type: 'Worksheet', cls: primaryClass.id, subj: 'Mathematics', assigned: dayOffset(-8), due: dayOffset(-2), max: 20, status: 'Active', desc: 'Complete exercises 4.1 to 4.3 and show all intermediate steps.' },
      { id: seedId('hw', primaryClass.id, 'LabReport'), title: 'Chemical Reactions Lab Report', type: 'Assignment', cls: primaryClass.id, subj: 'Science', assigned: dayOffset(-4), due: dayOffset(5), max: 25, status: 'Active', desc: 'Summarize observations and balance all 5 reaction equations.' },
      { id: seedId('hw', secondaryClass.id, 'Essay'), title: 'Climate Change Research Project', type: 'Project', cls: secondaryClass.id, subj: 'English', assigned: dayOffset(-6), due: dayOffset(10), max: 30, status: 'Active', desc: 'Submit a 500-word essay with at least 2 cited sources.' },
      { id: seedId('hw', primaryClass.id, 'Revision'), title: 'Unit 1 Revision Questions', type: 'Homework', cls: primaryClass.id, subj: 'Mathematics', assigned: dayOffset(-15), due: dayOffset(-10), max: 10, status: 'Closed', desc: 'Short revision set completed before Mid-Term exams.' }
    ];
    for (const h of hwItems) {
      const r = await client.query(
        'INSERT INTO homework (id,title,description,"homeworkType","classId",subject,"teacherId","assignedDate","dueDate","maxMarks",status,"createdBy") VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,\'teacher@campusly.edu\') ON CONFLICT DO NOTHING',
        [h.id, h.title, h.desc, h.type, h.cls, h.subj, sampleTeacher.id, h.assigned, h.due, h.max, h.status]
      );
      addCount('homework', r.rowCount);
    }

    // Submissions across statuses: Evaluated, Submitted, Late, Resubmit (leaving remaining students as Missing for Pending Reports!)
    const hw0 = hwItems[0];
    const hwSubData = [
      { idx: 0, text: 'Completed all algebra questions 1–15 cleanly.', dt: dayOffset(-3), status: 'Evaluated', marks: 18, fb: 'Great work! Neat steps.', evalBy: 'teacher@campusly.edu' },
      { idx: 1, text: 'Submitted solutions for exercises 4.1–4.3.', dt: dayOffset(-1), status: 'Late', marks: null, fb: '', evalBy: '' },
      { idx: 2, text: 'Attempted first half, need clarification on Q12.', dt: dayOffset(-3), status: 'Resubmit', marks: null, fb: 'Please complete Q10–Q15 and resubmit.', evalBy: 'teacher@campusly.edu' }
    ];
    for (const s of hwSubData) {
      const stu = activeStudents[s.idx];
      if (!stu) continue;
      const r = await client.query(
        'INSERT INTO homework_submissions (id,"homeworkId","studentId","submissionText","submittedAt",status,"marksObtained",feedback,"evaluatedBy","evaluatedAt") VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT ("homeworkId","studentId") DO NOTHING',
        [
          seedId('hwsub', hw0.id, stu.id), hw0.id, stu.id, s.text, s.dt, s.status, s.marks, s.fb, s.evalBy,
          s.evalBy ? new Date().toISOString() : ''
        ]
      );
      addCount('homework_submissions', r.rowCount);
    }

    if (activeStudents[1]) {
      const r = await client.query(
        'INSERT INTO homework_submissions (id,"homeworkId","studentId","submissionText","submittedAt",status) VALUES ($1,$2,$3,\'Completed balanced equations report.\',$4,\'Submitted\') ON CONFLICT ("homeworkId","studentId") DO NOTHING',
        [seedId('hwsub', hwItems[1].id, activeStudents[1].id), hwItems[1].id, activeStudents[1].id, dateKey()]
      );
      addCount('homework_submissions', r.rowCount);
    }

    const pendingStu = activeStudents[3] || activeStudents[0];
    const hnr = await client.query(
      'INSERT INTO homework_notifications (id,"homeworkId","studentId","recipientName",phone,message,provider,status,"sentBy") VALUES ($1,$2,$3,$4,$5,$6,\'Simulated (Log)\',\'Sent\',\'teacher@campusly.edu\') ON CONFLICT DO NOTHING',
      [
        seedId('hwnotif', hw0.id, pendingStu.id), hw0.id, pendingStu.id,
        pendingStu.fatherName || 'Parent / Guardian', pendingStu.fatherPhone || pendingStu.phone || '+91-9876543210',
        `Dear Parent, ${pendingStu.name}'s homework "${hw0.title}" (Mathematics) is overdue. Please ensure submission.`
      ]
    );
    addCount('homework_notifications', hnr.rowCount);

    // ── 6. Library Management Sample Data ──
    const sampleBooks = [
      { id: seedId('book', 'CLRS'), title: 'Introduction to Algorithms', author: 'Thomas H. Cormen', isbn: '9780262046305', cat: 'cat-cs', shelf: 'Rack CS-1', total: 4, avail: 2, price: 850 },
      { id: seedId('book', 'BriefHistory'), title: 'A Brief History of Time', author: 'Stephen Hawking', isbn: '9780553380163', cat: 'cat-science', shelf: 'Rack SCI-2', total: 5, avail: 4, price: 450 },
      { id: seedId('book', 'Euclid'), title: 'Elements of Geometry', author: 'Euclid', isbn: '9780486600888', cat: 'cat-math', shelf: 'Rack M-1', total: 3, avail: 3, price: 320 },
      { id: seedId('book', 'ToKill'), title: 'To Kill a Mockingbird', author: 'Harper Lee', isbn: '9780061120084', cat: 'cat-fiction', shelf: 'Rack F-4', total: 6, avail: 4, price: 290 },
      { id: seedId('book', 'Atlas'), title: 'Oxford Student Atlas', author: 'Oxford Press', isbn: '9780199493289', cat: 'cat-ref', shelf: 'Rack REF-1', total: 2, avail: 0, price: 520 }
    ];
    for (const b of sampleBooks) {
      const r = await client.query(
        'INSERT INTO library_books (id,title,author,isbn,publisher,edition,"categoryId","shelfLocation","totalCopies","availableCopies",price,status) VALUES ($1,$2,$3,$4,\'Academic Press\',\'Latest\',$5,$6,$7,$8,$9,\'Active\') ON CONFLICT DO NOTHING',
        [b.id, b.title, b.author, b.isbn, b.cat, b.shelf, b.total, b.avail, b.price]
      );
      addCount('library_books', r.rowCount);
    }

    const stuCardId = seedId('lcard', 'student', activeStudents[0].id);
    const tchCardId = seedId('lcard', 'teacher', sampleTeacher.id);
    const lcr1 = await client.query(
      'INSERT INTO library_cards (id,"cardNo","memberType","memberId","maxBooks","issuedDate","expiryDate",status) VALUES ($1,$2,\'student\',$3,3,$4,$5,\'Active\') ON CONFLICT DO NOTHING',
      [stuCardId, `LIB-S-${yrPrefix}-9001`, activeStudents[0].id, dayOffset(-60), dayOffset(305)]
    );
    const lcr2 = await client.query(
      'INSERT INTO library_cards (id,"cardNo","memberType","memberId","maxBooks","issuedDate","expiryDate",status) VALUES ($1,$2,\'teacher\',$3,5,$4,$5,\'Active\') ON CONFLICT DO NOTHING',
      [tchCardId, `LIB-T-${yrPrefix}-9001`, sampleTeacher.id, dayOffset(-90), dayOffset(275)]
    );
    addCount('library_cards', (lcr1.rowCount || 0) + (lcr2.rowCount || 0));

    const libIssues = [
      { id: seedId('liss', 'overdue'), book: sampleBooks[0].id, card: stuCardId, mt: 'student', mid: activeStudents[0].id, iss: dayOffset(-22), due: dayOffset(-8), ret: '', st: 'Issued', fine: 0, paid: false, dmg: 0, note: 'Overdue sample loan' },
      { id: seedId('liss', 'active'), book: sampleBooks[1].id, card: tchCardId, mt: 'teacher', mid: sampleTeacher.id, iss: dayOffset(-5), due: dayOffset(25), ret: '', st: 'Issued', fine: 0, paid: false, dmg: 0, note: 'Reference loan' },
      { id: seedId('liss', 'returned'), book: sampleBooks[3].id, card: stuCardId, mt: 'student', mid: activeStudents[0].id, iss: dayOffset(-30), due: dayOffset(-16), ret: dayOffset(-12), st: 'Returned', fine: 20, paid: false, dmg: 0, note: 'Returned 4 days late' },
      { id: seedId('liss', 'lost'), book: sampleBooks[4].id, card: null, mt: 'student', mid: (activeStudents[1] || activeStudents[0]).id, iss: dayOffset(-40), due: dayOffset(-26), ret: dayOffset(-10), st: 'Lost', fine: 520, paid: false, dmg: 520, note: 'Student reported book lost' },
      { id: seedId('liss', 'damaged'), book: sampleBooks[3].id, card: null, mt: 'student', mid: (activeStudents[2] || activeStudents[0]).id, iss: dayOffset(-18), due: dayOffset(-4), ret: dayOffset(-2), st: 'Damaged', fine: 150, paid: true, dmg: 150, note: 'Torn cover repair charge' }
    ];
    for (const li of libIssues) {
      const r = await client.query(
        'INSERT INTO library_issues (id,"bookId","cardId","memberType","memberId","issueDate","dueDate","returnDate",status,"fineAmount","finePaid","damageCharge",notes,"issuedBy") VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,\'admin@campusly.edu\') ON CONFLICT DO NOTHING',
        [li.id, li.book, li.card, li.mt, li.mid, li.iss, li.due, li.ret, li.st, li.fine, li.paid, li.dmg, li.note]
      );
      addCount('library_issues', r.rowCount);
    }

    // ── 7. Transport Management Sample Data ──
    const drv1Id = seedId('tdrv', 'Rajesh');
    const drv2Id = seedId('tdrv', 'Mahesh');
    for (const d of [
      { id: drv1Id, name: 'Rajesh Sharma', phone: '+91-9810011223', lic: 'DL-042019001234', exp: dayOffset(400), st: 'Active' },
      { id: drv2Id, name: 'Mahesh Yadav', phone: '+91-9810044556', lic: 'DL-042020005678', exp: dayOffset(20), st: 'Active' }
    ]) {
      const r = await client.query(
        'INSERT INTO transport_drivers (id,name,phone,"licenseNo","licenseExpiry","emergencyContact",address,status) VALUES ($1,$2,$3,$4,$5,$6,\'Near Depot\', $7) ON CONFLICT DO NOTHING',
        [d.id, d.name, d.phone, d.lic, d.exp, d.phone, d.st]
      );
      addCount('transport_drivers', r.rowCount);
    }

    const veh1Id = seedId('tveh', 'DL-01-SC-1001');
    const veh2Id = seedId('tveh', 'DL-01-SC-1002');
    const gpsKeyHash = createHash('sha256').update('gps_demo_test_key_do_not_use').digest('hex');
    for (const v of [
      { id: veh1Id, no: 'DL-01-SC-1001', type: 'Bus', model: 'Tata Starbus', cap: 40, drv: drv1Id, st: 'Active', lat: 28.6139, lng: 77.2090, spd: 32 },
      { id: veh2Id, no: 'DL-01-SC-1002', type: 'Mini Bus', model: 'Force Traveller', cap: 20, drv: drv2Id, st: 'Maintenance', lat: 28.6289, lng: 77.2180, spd: 0 }
    ]) {
      const r = await client.query(
        'INSERT INTO transport_vehicles (id,"vehicleNo","vehicleType",model,year,capacity,"gpsDeviceId","gpsKeyHash","gpsKeyPreview","assignedDriverId",status,"lastLat","lastLng","lastSpeed","lastGpsAt") VALUES ($1,$2,$3,$4,\'2024\',$5,$6,$7,\'gps_demo..._use\',$8,$9,$10,$11,$12,$13) ON CONFLICT DO NOTHING',
        [v.id, v.no, v.type, v.model, v.cap, `GPS-${v.no.slice(-4)}`, gpsKeyHash, v.drv, v.st, v.lat, v.lng, v.spd, new Date().toISOString()]
      );
      addCount('transport_vehicles', r.rowCount);
    }

    const rt1Id = seedId('troute', 'RT-01');
    const rr1 = await client.query(
      'INSERT INTO transport_routes (id,"routeName","routeCode","vehicleId","driverId","startPoint","endPoint","morningTime","afternoonTime","monthlyFee",status) VALUES ($1,\'North Sector Express\',\'RT-01\',$2,$3,\'Sector 14\',\'Oakridge Academy\',\'07:30\',\'14:30\',650,\'Active\') ON CONFLICT DO NOTHING',
      [rt1Id, veh1Id, drv1Id]
    );
    addCount('transport_routes', rr1.rowCount);

    const stop1Id = seedId('tstop', rt1Id, '1');
    const stop2Id = seedId('tstop', rt1Id, '2');
    for (const s of [
      { id: stop1Id, name: 'City Mall Gate', pick: '07:40', drop: '14:40', land: 'Opposite Metro Gate 2', ord: 1, fee: 650 },
      { id: stop2Id, name: 'Green Park Circle', pick: '07:55', drop: '14:55', land: 'Near Central Park', ord: 2, fee: 550 }
    ]) {
      const r = await client.query(
        'INSERT INTO transport_stops (id,"routeId","stopName","pickupTime","dropTime",landmark,"stopOrder","monthlyFee") VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT DO NOTHING',
        [s.id, rt1Id, s.name, s.pick, s.drop, s.land, s.ord, s.fee]
      );
      addCount('transport_stops', r.rowCount);
    }

    for (const [i, stu] of activeStudents.slice(0, 3).entries()) {
      const asgId = seedId('tasg', stu.id);
      const stopId = i === 0 ? stop1Id : stop2Id;
      const fee = i === 0 ? 650 : 550;
      const ar = await client.query(
        'INSERT INTO transport_assignments (id,"studentId","routeId","stopId","monthlyFee","startDate",status) VALUES ($1,$2,$3,$4,$5,$6,\'Active\') ON CONFLICT ("studentId") DO NOTHING',
        [asgId, stu.id, rt1Id, stopId, fee, dayOffset(-60)]
      );
      addCount('transport_assignments', ar.rowCount);

      const curMonth = dateKey().slice(0, 7);
      const fr = await client.query(
        'INSERT INTO transport_fee_ledger (id,"assignmentId","studentId","routeName",month,amount,status,"paidDate","paymentMode","receiptRef") VALUES ($1,$2,$3,\'North Sector Express\',$4,$5,$6,$7,$8,$9) ON CONFLICT ("studentId",month) DO NOTHING',
        [seedId('tfee', stu.id, curMonth), asgId, stu.id, curMonth, fee, i === 0 ? 'Paid' : 'Pending', i === 0 ? dayOffset(-4) : '', i === 0 ? 'UPI' : '', i === 0 ? 'TRN-DEMO-101' : '']
      );
      addCount('transport_fee_ledger', fr.rowCount);
    }

    for (const doc of [
      { id: seedId('tdoc', veh1Id, 'Ins'), veh: veh1Id, type: 'Insurance', num: 'INS-2026-881', iss: dayOffset(-120), exp: dayOffset(245) },
      { id: seedId('tdoc', veh1Id, 'PUC'), veh: veh1Id, type: 'PUC / Pollution', num: 'PUC-4421', iss: dayOffset(-170), exp: dayOffset(12) },
      { id: seedId('tdoc', veh2Id, 'Fit'), veh: veh2Id, type: 'Fitness', num: 'FIT-9910', iss: dayOffset(-400), exp: dayOffset(-5) }
    ]) {
      const r = await client.query(
        'INSERT INTO transport_documents (id,"vehicleId","docType","docNumber","issueDate","expiryDate",notes) VALUES ($1,$2,$3,$4,$5,$6,\'Seeded compliance document\') ON CONFLICT DO NOTHING',
        [doc.id, doc.veh, doc.type, doc.num, doc.iss, doc.exp]
      );
      addCount('transport_documents', r.rowCount);
    }

    const mr1 = await client.query(
      'INSERT INTO transport_maintenance (id,"vehicleId","serviceDate","maintenanceType",description,vendor,cost,"odometerKm","nextServiceDate",status) VALUES ($1,$2,$3,\'Routine Service\',\'Engine oil change and brake check\',\'City Fleet Garage\',4800,32400,$4,\'Completed\') ON CONFLICT DO NOTHING',
      [seedId('tmaint', veh1Id), veh1Id, dayOffset(-15), dayOffset(75)]
    );
    addCount('transport_maintenance', mr1.rowCount);

    const gr1 = await client.query(
      'INSERT INTO transport_gps_logs (id,"vehicleId",latitude,longitude,"speedKmh","statusNote") VALUES ($1,$2,28.6139,77.2090,32,\'Approaching City Mall Gate\') ON CONFLICT DO NOTHING',
      [seedId('tgps', veh1Id, dateKey()), veh1Id]
    );
    addCount('transport_gps_logs', gr1.rowCount);

    const tnr = await client.query(
      'INSERT INTO transport_notifications (id,"routeId","studentId","recipientName",phone,category,message,provider,status,"sentBy") VALUES ($1,$2,$3,$4,$5,\'Delayed\',\'Bus RT-01 is running 10 minutes late due to morning traffic.\',\'Simulated (Log)\',\'Sent\',\'admin@campusly.edu\') ON CONFLICT DO NOTHING',
      [seedId('tnotif', rt1Id, activeStudents[0].id), rt1Id, activeStudents[0].id, activeStudents[0].fatherName || 'Parent / Guardian', activeStudents[0].fatherPhone || activeStudents[0].phone || '+91-9876543210']
    );
    addCount('transport_notifications', tnr.rowCount);

    // ── 8. Parent Portal Sample Data (Leaves & Messages) ──
    const slr1 = await client.query(
      'INSERT INTO student_leaves (id,"studentId","leaveType","startDate","endDate",days,reason,status,"appliedBy") VALUES ($1,$2,\'Sick Leave\',$3,$4,2,\'Mild fever — doctor advised rest\',\'Pending\',\'parent@campusly.edu\') ON CONFLICT DO NOTHING',
      [seedId('sleave', activeStudents[0].id, '1'), activeStudents[0].id, dayOffset(2), dayOffset(3)]
    );
    const slr2 = await client.query(
      'INSERT INTO student_leaves (id,"studentId","leaveType","startDate","endDate",days,reason,status,"appliedBy","reviewedBy","reviewedAt") VALUES ($1,$2,\'Family Event\',$3,$3,1,\'Family wedding\',\'Approved\',\'parent@campusly.edu\',\'admin@campusly.edu\',$4) ON CONFLICT DO NOTHING',
      [seedId('sleave', activeStudents[0].id, '2'), activeStudents[0].id, dayOffset(-5), new Date().toISOString()]
    );
    addCount('student_leaves', (slr1.rowCount || 0) + (slr2.rowCount || 0));

    const pmr1 = await client.query(
      'INSERT INTO parent_messages (id,"studentId","teacherId","senderRole","senderId","senderName",subject,body) VALUES ($1,$2,$3,\'parent\',\'seed-parent\',\'Parent / Guardian\',\'Homework clarification\',\'Hello, could you share extra practice questions for Chapter 4?\') ON CONFLICT DO NOTHING',
      [seedId('pmsg', activeStudents[0].id, '1'), activeStudents[0].id, sampleTeacher.id]
    );
    const pmr2 = await client.query(
      'INSERT INTO parent_messages (id,"studentId","teacherId","senderRole","senderId","senderName",subject,body) VALUES ($1,$2,$3,\'teacher\',$4,$5,\'Re: Homework clarification\',\'Sure! I have attached a worksheet under Homework -> Algebra Worksheet.\') ON CONFLICT DO NOTHING',
      [seedId('pmsg', activeStudents[0].id, '2'), activeStudents[0].id, sampleTeacher.id, sampleTeacher.id, sampleTeacher.name]
    );
    addCount('parent_messages', (pmr1.rowCount || 0) + (pmr2.rowCount || 0));

    // ── 9. Study Materials Sample Data ──
    for (const sm of [
      { id: seedId('mat', 'MathNotes'), title: 'Quadratic Equations Revision Notes', subj: 'Mathematics', type: 'Notes', cls: primaryClass.id, url: 'https://www.khanacademy.org/math/algebra', desc: 'Step-by-step solved examples for Chapters 3 & 4.' },
      { id: seedId('mat', 'SciLab'), title: 'Chemical Reactions Lab Guide', subj: 'Science', type: 'Reference', cls: primaryClass.id, url: '', desc: 'Safety procedures and balancing equations reference.' },
      { id: seedId('mat', 'QB'), title: 'Annual Exam Question Bank', subj: 'English', type: 'Question Bank', cls: null, url: '', desc: 'Practice papers for all classes.' }
    ]) {
      const r = await client.query(
        'INSERT INTO study_materials (id,title,description,"classId",subject,"materialType","externalUrl","uploadedBy") VALUES ($1,$2,$3,$4,$5,$6,$7,\'teacher@campusly.edu\') ON CONFLICT DO NOTHING',
        [sm.id, sm.title, sm.desc, sm.cls, sm.subj, sm.type, sm.url]
      );
      addCount('study_materials', r.rowCount);
    }

    // ── 10. Communications Sample Data ──
    for (const c of [
      { id: seedId('comm', '1'), ch: 'SMS', cat: 'Fee Reminder', dest: '+91-9876543210', subj: '', msg: 'Reminder: Tuition fee is due soon. Please pay before due date.' },
      { id: seedId('comm', '2'), ch: 'Email', cat: 'Holiday', dest: 'parent@campusly.edu', subj: 'Winter Break Schedule', msg: 'School will remain closed for Winter Break.' },
      { id: seedId('comm', '3'), ch: 'Push', cat: 'Notice', dest: 'In-App', subj: 'Annual Science Fair', msg: 'Science Fair registrations close this Friday!' }
    ]) {
      const r = await client.query(
        'INSERT INTO communication_logs (id,channel,category,audience,"recipientType","recipientName",destination,subject,message,provider,status,"sentBy") VALUES ($1,$2,$3,\'All Parents\',\'group\',\'All Parents\',$4,$5,$6,\'Simulated (Log)\',\'Sent\',\'admin@campusly.edu\') ON CONFLICT DO NOTHING',
        [c.id, c.ch, c.cat, c.dest, c.subj, c.msg]
      );
      addCount('communication_logs', r.rowCount);
    }

    // ── 11. Admission & Enquiry Sample Data ──
    const enqSamples = [
      { id: seedId('enq', '1'), no: `ENQ-${yrPrefix}-9001`, name: 'Aarav Mehta', parent: 'Suresh Mehta', phone: '+91-9811100001', src: 'Website', pri: 'High', st: 'Applied', doc: 'Verified', fee: 500, feeSt: 'Paid', wl: null },
      { id: seedId('enq', '2'), no: `ENQ-${yrPrefix}-9002`, name: 'Diya Kapoor', parent: 'Anjali Kapoor', phone: '+91-9811100002', src: 'Walk-in', pri: 'High', st: 'Waitlisted', doc: 'Pending', fee: 500, feeSt: 'Pending', wl: 1 },
      { id: seedId('enq', '3'), no: `ENQ-${yrPrefix}-9003`, name: 'Kabir Verma', parent: 'Rohan Verma', phone: '+91-9811100003', src: 'Referral', pri: 'Medium', st: 'Approved', doc: 'Verified', fee: 500, feeSt: 'Paid', wl: null },
      { id: seedId('enq', '4'), no: `ENQ-${yrPrefix}-9004`, name: 'Saanvi Nair', parent: 'Priya Nair', phone: '+91-9811100004', src: 'Social Media', pri: 'Low', st: 'New', doc: 'Pending', fee: 0, feeSt: 'Pending', wl: null }
    ];
    for (const e of enqSamples) {
      const r = await client.query(
        `INSERT INTO admission_enquiries (
          id,"enquiryNo","academicYear","studentName","classId","parentName","parentPhone",
          source,priority,status,"waitlistNo","docStatus","docChecklist","admissionFeeAmount","admissionFeeStatus","assignedTo"
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,'admin@campusly.edu') ON CONFLICT DO NOTHING`,
        [
          e.id, e.no, year, e.name, primaryClass.id, e.parent, e.phone,
          e.src, e.pri, e.st, e.wl, e.doc,
          e.doc === 'Verified' ? JSON.stringify(['Birth Certificate', 'Passport Photo', 'Address Proof']) : '[]',
          e.fee, e.feeSt
        ]
      );
      addCount('admission_enquiries', r.rowCount);
    }

    const efu = await client.query(
      'INSERT INTO admission_followups (id,"enquiryId","followUpDate",method,outcome,notes,"nextFollowUpDate","createdBy") VALUES ($1,$2,$3,\'Call\',\'Interested\',\'Parent requested campus tour on Friday.\',$4,\'admin@campusly.edu\') ON CONFLICT DO NOTHING',
      [seedId('efu', '1'), enqSamples[0].id, dayOffset(-1), dayOffset(3)]
    );
    addCount('admission_followups', efu.rowCount);

    // ── 12. Inventory & Asset Management Sample Data ──
    const sup1Id = seedId('isup', 'Apex');
    const sup2Id = seedId('isup', 'Tech');
    for (const s of [
      { id: sup1Id, name: 'Apex School Supplies', cp: 'Vikram Singh', ph: '+91-9822200001', cat: 'Stationery' },
      { id: sup2Id, name: 'EduTech Systems', cp: 'Neha Joshi', ph: '+91-9822200002', cat: 'Computer & Hardware' }
    ]) {
      const r = await client.query(
        'INSERT INTO inventory_suppliers (id,name,"contactPerson",phone,category,status) VALUES ($1,$2,$3,$4,$5,\'Active\') ON CONFLICT DO NOTHING',
        [s.id, s.name, s.cp, s.ph, s.cat]
      );
      addCount('inventory_suppliers', r.rowCount);
    }

    const invSamples = [
      { id: seedId('iitem', 'Paper'), sku: 'STN-101', name: 'A4 Printing Paper Reams', cat: 'Stationery', unit: 'ream', qty: 40, reord: 10, price: 240, loc: 'Store Room A', sup: sup1Id },
      { id: seedId('iitem', 'Uniform'), sku: 'UNI-201', name: 'Summer School Shirt (Size M)', cat: 'Uniform', unit: 'pcs', qty: 4, reord: 10, price: 380, loc: 'Uniform Store', sup: sup1Id },
      { id: seedId('iitem', 'Football'), sku: 'SPT-301', name: 'Match Football Size 5', cat: 'Sports Equipment', unit: 'pcs', qty: 12, reord: 4, price: 650, loc: 'Sports Room', sup: sup1Id },
      { id: seedId('iitem', 'Desk'), sku: 'FRN-401', name: 'Dual Student Desk & Bench', cat: 'Furniture', unit: 'set', qty: 65, reord: 5, price: 3200, loc: 'Block A', sup: sup1Id },
      { id: seedId('iitem', 'Laptop'), sku: 'IT-501', name: 'Classroom Projector & Laptop Kit', cat: 'Computer & Hardware', unit: 'set', qty: 3, reord: 2, price: 42000, loc: 'Computer Lab', sup: sup2Id }
    ];
    for (const it of invSamples) {
      const r = await client.query(
        'INSERT INTO inventory_items (id,sku,name,category,unit,quantity,"reorderLevel","unitPrice",location,"supplierId",status) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,\'Active\') ON CONFLICT DO NOTHING',
        [it.id, it.sku, it.name, it.cat, it.unit, it.qty, it.reord, it.price, it.loc, it.sup]
      );
      addCount('inventory_items', r.rowCount);
    }

    const itx = await client.query(
      'INSERT INTO inventory_transactions (id,"itemId","txType",quantity,"referenceNo",reason,"txDate","createdBy") VALUES ($1,$2,\'IN\',20,\'GRN-9001\',\'Monthly stationery restock\',$3,\'admin@campusly.edu\') ON CONFLICT DO NOTHING',
      [seedId('itx', '1'), invSamples[0].id, dayOffset(-3)]
    );
    addCount('inventory_transactions', itx.rowCount);

    const po = await client.query(
      'INSERT INTO purchase_orders (id,"poNo","supplierId","itemId","itemName",quantity,"unitPrice","totalAmount","orderDate","expectedDate",status,notes,"createdBy") VALUES ($1,$2,$3,$4,$5,25,380,9500,$6,$7,\'Ordered\',\'Urgent uniform restock\',\'admin@campusly.edu\') ON CONFLICT DO NOTHING',
      [seedId('ipo', '1'), `PO-${yrPrefix}-9001`, sup1Id, invSamples[1].id, invSamples[1].name, dayOffset(-2), dayOffset(5)]
    );
    addCount('purchase_orders', po.rowCount);

    // ── 13. System Audit & Login Sample Data ──
    const alr = await client.query(
      'INSERT INTO audit_logs (id,"actorEmail","actorRole",action,target,details) VALUES ($1,\'admin@campusly.edu\',\'admin\',\'SEED_COMPLETED\',\'system\',\'Sample module records initialized for testing.\') ON CONFLICT DO NOTHING',
      [seedId('audit', '1')]
    );
    const lhr = await client.query(
      'INSERT INTO login_history (id,email,role,outcome,"ipAddress","userAgent",reason) VALUES ($1,\'admin@campusly.edu\',\'admin\',\'Success\',\'127.0.0.1\',\'Campusly Seed\',\'\') ON CONFLICT DO NOTHING',
      [seedId('lhist', '1')]
    );
    addCount('audit_logs', alr.rowCount);
    addCount('login_history', lhr.rowCount);

    await client.query('COMMIT');
    console.log('Seeded fake testing records successfully!');
    console.log('Newly inserted rows:', counts);
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
}

void main();
