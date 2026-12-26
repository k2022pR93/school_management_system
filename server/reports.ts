import { Router, type Request, type Response, type NextFunction, type RequestHandler } from 'express';
import { pool } from './db';
import { dateKey, dayOffset, type User } from '../shared/model';

type AuthRequest = Request & { user?: User & { studentIds: string[] } };
const wrap = (fn: (req: AuthRequest, res: Response, next: NextFunction) => Promise<unknown>) =>
  (req: Request, res: Response, next: NextFunction) => { Promise.resolve(fn(req, res, next)).catch(next); };

function str(v: unknown, max = 30): string { return typeof v === 'string' ? v.trim().slice(0, max) : ''; }
function validDate(d: string): boolean { return /^\d{4}-\d{2}-\d{2}$/.test(d); }
function round2(n: number): number { return Math.round((Number.isFinite(n) ? n : 0) * 100) / 100; }

async function safeRows(sql: string, params: unknown[] = []): Promise<Record<string, unknown>[]> {
  try {
    const r = await pool.query(sql, params);
    return r.rows;
  } catch {
    return [];
  }
}

export function createReportsRouter(auth: RequestHandler, admin: RequestHandler) {
  const router = Router();

  router.get('/summary', auth, admin, wrap(async (req, res) => {
    const startDate = validDate(str(req.query.startDate)) ? str(req.query.startDate) : dayOffset(-30);
    const endDate = validDate(str(req.query.endDate)) ? str(req.query.endDate) : dateKey();
    const startMonth = startDate.slice(0, 7);
    const endMonth = endDate.slice(0, 7);

    const [
      classes, students, teachers, attRows, staffAttRows,
      feePayRows, refundsRows, pendingFeesRows,
      examMarks, evalRows, payrollRows, leavesRows,
      enqRows, transportFees, maintRows, poRows
    ] = await Promise.all([
      safeRows('SELECT id,name,section FROM classes'),
      safeRows('SELECT id,name,"classId",joined,status,gender,category FROM students'),
      safeRows('SELECT id,name,"staffType",status,designation FROM teachers'),
      safeRows('SELECT "studentId",date,status FROM attendance WHERE date>=$1 AND date<=$2', [startDate, endDate]),
      safeRows('SELECT "teacherId",date,status FROM staff_attendance WHERE date>=$1 AND date<=$2', [startDate, endDate]),
      safeRows('SELECT "netAmount","paymentMode","paidDate",status FROM fee_payments WHERE "paidDate">=$1 AND "paidDate"<=$2', [startDate, endDate]),
      safeRows('SELECT amount,"refundDate",status FROM fee_refunds WHERE "refundDate">=$1 AND "refundDate"<=$2 AND status=\'Processed\'', [startDate, endDate]),
      safeRows('SELECT "studentId",amount,date FROM fees WHERE status<>\'Paid\''),
      safeRows('SELECT "classId",subject,"totalObtained","totalMax",percentage,passed,"isAbsent" FROM exam_marks'),
      safeRows('SELECT "teacherId","overallRating" FROM teacher_evaluations'),
      safeRows('SELECT "netSalary",month,status FROM staff_payroll WHERE month>=$1 AND month<=$2', [startMonth, endMonth]),
      safeRows('SELECT status FROM staff_leaves'),
      safeRows('SELECT status,source,"admissionFeeAmount","admissionFeeStatus","createdAt" FROM admission_enquiries'),
      safeRows('SELECT amount,status,"paidDate",month FROM transport_fee_ledger'),
      safeRows('SELECT cost,"serviceDate" FROM transport_maintenance WHERE "serviceDate">=$1 AND "serviceDate"<=$2', [startDate, endDate]),
      safeRows('SELECT "totalAmount","orderDate",status FROM purchase_orders WHERE "orderDate">=$1 AND "orderDate"<=$2', [startDate, endDate])
    ]);

    const clsMap = new Map(classes.map(c => [String(c.id), `${c.name} · ${c.section}`]));

    // 1. Students
    const stuByClass: Record<string, number> = {};
    const stuByCategory: Record<string, number> = {};
    const stuByGender: Record<string, number> = {};
    let newStudentsInRange = 0;
    for (const s of students) {
      const cn = clsMap.get(String(s.classId)) || 'Unassigned';
      stuByClass[cn] = (stuByClass[cn] || 0) + 1;
      const cat = String(s.category || 'General');
      stuByCategory[cat] = (stuByCategory[cat] || 0) + 1;
      const g = String(s.gender || 'Unspecified');
      stuByGender[g] = (stuByGender[g] || 0) + 1;
      if (String(s.joined) >= startDate && String(s.joined) <= endDate) newStudentsInRange++;
    }

    // 2. Attendance
    const attCounts: Record<string, number> = { Present: 0, Absent: 0, Late: 0, 'Half Day': 0 };
    for (const a of attRows) {
      const st = String(a.status);
      attCounts[st] = (attCounts[st] || 0) + 1;
    }
    const attTotal = attRows.length;
    const attRate = attTotal ? round2(((attCounts.Present + attCounts.Late + attCounts['Half Day'] * 0.5) / attTotal) * 100) : 0;

    const staffAttPresent = staffAttRows.filter(a => a.status === 'Present' || a.status === 'Late').length;
    const staffAttRate = staffAttRows.length ? round2((staffAttPresent / staffAttRows.length) * 100) : 0;

    // 3. Fees & Defaulters
    const feeByMode: Record<string, number> = {};
    let feeGross = 0;
    for (const p of feePayRows) {
      if (p.status === 'Refunded') continue;
      const amt = Number(p.netAmount || 0);
      feeGross += amt;
      const mode = String(p.paymentMode || 'Cash');
      feeByMode[mode] = round2((feeByMode[mode] || 0) + amt);
    }
    const totalRefunds = round2(refundsRows.reduce((n, r) => n + Number(r.amount || 0), 0));
    const feeNet = round2(feeGross - totalRefunds);
    const today = dateKey();
    const overdueDefaultersCount = pendingFeesRows.filter(f => String(f.date) < today).length;
    const totalPendingFees = round2(pendingFeesRows.reduce((n, f) => n + Number(f.amount || 0), 0));

    // 4. Class-wise & Subject-wise Performance
    const classPerfMap = new Map<string, { sum: number; count: number; pass: number }>();
    const subjPerfMap = new Map<string, { sum: number; count: number; pass: number; high: number; low: number }>();
    for (const m of examMarks) {
      if (m.isAbsent) continue;
      const pct = Number(m.percentage || 0);
      const passed = Boolean(m.passed);
      const cn = clsMap.get(String(m.classId)) || 'Unknown';
      const cEntry = classPerfMap.get(cn) || { sum: 0, count: 0, pass: 0 };
      cEntry.sum += pct; cEntry.count += 1; if (passed) cEntry.pass += 1;
      classPerfMap.set(cn, cEntry);

      const subj = String(m.subject);
      const sEntry = subjPerfMap.get(subj) || { sum: 0, count: 0, pass: 0, high: pct, low: pct };
      sEntry.sum += pct; sEntry.count += 1; if (passed) sEntry.pass += 1;
      sEntry.high = Math.max(sEntry.high, pct); sEntry.low = Math.min(sEntry.low, pct);
      subjPerfMap.set(subj, sEntry);
    }

    const classPerformance = Array.from(classPerfMap.entries()).map(([className, v]) => ({
      className, entries: v.count, avgPercent: round2(v.sum / v.count), passRate: round2((v.pass / v.count) * 100)
    }));
    const subjectPerformance = Array.from(subjPerfMap.entries()).map(([subject, v]) => ({
      subject, entries: v.count, avgPercent: round2(v.sum / v.count), passRate: round2((v.pass / v.count) * 100), highest: round2(v.high), lowest: round2(v.low)
    }));

    // 5. Teachers
    const avgEval = evalRows.length ? round2(evalRows.reduce((n, e) => n + Number(e.overallRating || 0), 0) / evalRows.length) : 0;
    const payrollPaid = round2(payrollRows.filter(p => p.status === 'Paid').reduce((n, p) => n + Number(p.netSalary || 0), 0));
    const payrollPending = round2(payrollRows.filter(p => p.status === 'Pending').reduce((n, p) => n + Number(p.netSalary || 0), 0));

    // 6. Admissions
    const enqInRange = enqRows.filter(e => {
      const dt = e.createdAt ? new Date(String(e.createdAt)).toISOString().slice(0, 10) : '';
      return dt >= startDate && dt <= endDate;
    });
    const admByStatus: Record<string, number> = {};
    const admBySource: Record<string, number> = {};
    let admFeesCollected = 0;
    for (const e of enqInRange) {
      admByStatus[String(e.status)] = (admByStatus[String(e.status)] || 0) + 1;
      admBySource[String(e.source)] = (admBySource[String(e.source)] || 0) + 1;
      if (e.admissionFeeStatus === 'Paid') admFeesCollected += Number(e.admissionFeeAmount || 0);
    }

    // 7. Financial Summary
    const transportPaid = round2(transportFees.filter(t => t.status === 'Paid' && String(t.paidDate || t.month) >= startDate.slice(0, 7)).reduce((n, t) => n + Number(t.amount || 0), 0));
    const maintenanceCost = round2(maintRows.reduce((n, m) => n + Number(m.cost || 0), 0));
    const poSpend = round2(poRows.filter(p => p.status === 'Received').reduce((n, p) => n + Number(p.totalAmount || 0), 0));
    const totalIncome = round2(feeNet + transportPaid + admFeesCollected);
    const totalExpenses = round2(payrollPaid + maintenanceCost + poSpend);
    const netSurplus = round2(totalIncome - totalExpenses);

    res.json({
      range: { startDate, endDate },
      students: {
        total: students.length,
        active: students.filter(s => s.status === 'Active').length,
        newInRange: newStudentsInRange,
        byClass: stuByClass, byCategory: stuByCategory, byGender: stuByGender
      },
      attendance: { totalMarks: attTotal, rate: attRate, counts: attCounts, staffRate: staffAttRate, staffMarks: staffAttRows.length },
      fees: { gross: round2(feeGross), refunds: totalRefunds, net: feeNet, byMode: feeByMode, totalPending: totalPendingFees, overdueDefaultersCount },
      performance: { classPerformance, subjectPerformance },
      teachers: {
        total: teachers.length,
        teaching: teachers.filter(t => (t.staffType || 'Teaching') === 'Teaching').length,
        nonTeaching: teachers.filter(t => t.staffType === 'Non-Teaching').length,
        pendingLeaves: leavesRows.filter(l => l.status === 'Pending').length,
        avgEvaluation: avgEval,
        payrollPaid, payrollPending
      },
      admissions: {
        totalInRange: enqInRange.length,
        converted: admByStatus['Converted'] || 0,
        conversionRate: enqInRange.length ? round2(((admByStatus['Converted'] || 0) / enqInRange.length) * 100) : 0,
        feesCollected: round2(admFeesCollected),
        byStatus: admByStatus, bySource: admBySource
      },
      financials: {
        income: { feeNet, transportPaid, admissionFees: round2(admFeesCollected), totalIncome },
        expenses: { payrollPaid, maintenanceCost, purchaseOrders: poSpend, totalExpenses },
        netSurplus
      }
    });
  }));

  return router;
}
