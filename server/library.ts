import { Router, type Request, type Response, type NextFunction, type RequestHandler } from 'express';
import { randomUUID } from 'node:crypto';
import { pool } from './db';
import { dateKey, type User } from '../shared/model';
import {
  BOOK_STATUSES, calculateLibraryFine, CARD_MEMBER_TYPES, CARD_STATUSES,
  formatLibraryCardNo, isValidIsbn, normalizeIsbn, type LibrarySettings
} from '../shared/library';

type AuthRequest = Request & { user?: User & { studentIds: string[] } };
const wrap = (fn: (req: AuthRequest, res: Response, next: NextFunction) => Promise<unknown>) =>
  (req: Request, res: Response, next: NextFunction) => { Promise.resolve(fn(req, res, next)).catch(next); };

function str(v: unknown, max = 300): string { return typeof v === 'string' ? v.trim().slice(0, max) : ''; }
function posInt(v: unknown, fallback = 1): number {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}
function posNum(v: unknown, fallback = 0): number {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}
function validDate(d: string): boolean { return /^\d{4}-\d{2}-\d{2}$/.test(d); }
function addDays(dateStr: string, days: number): string {
  const d = new Date(dateStr + 'T12:00:00');
  d.setDate(d.getDate() + days);
  return dateKey(d);
}

async function getSettings(): Promise<LibrarySettings> {
  const r = await pool.query('SELECT * FROM library_settings WHERE id=\'default\'');
  const row = r.rows[0];
  if (!row) return { id: 'default', finePerDay: 5, studentLoanDays: 14, teacherLoanDays: 30, studentMaxBooks: 3, teacherMaxBooks: 5 };
  return {
    id: String(row.id),
    finePerDay: Number(row.finePerDay ?? 5),
    studentLoanDays: Number(row.studentLoanDays ?? 14),
    teacherLoanDays: Number(row.teacherLoanDays ?? 30),
    studentMaxBooks: Number(row.studentMaxBooks ?? 3),
    teacherMaxBooks: Number(row.teacherMaxBooks ?? 5)
  };
}

function mapBook(r: Record<string, unknown>, catMap: Map<string, string>) {
  return {
    id: String(r.id),
    title: String(r.title),
    author: String(r.author),
    isbn: String(r.isbn || ''),
    publisher: String(r.publisher || ''),
    edition: String(r.edition || ''),
    categoryId: r.categoryId ? String(r.categoryId) : null,
    categoryName: r.categoryId ? catMap.get(String(r.categoryId)) || 'Uncategorized' : 'Uncategorized',
    shelfLocation: String(r.shelfLocation || ''),
    totalCopies: Number(r.totalCopies || 0),
    availableCopies: Number(r.availableCopies || 0),
    price: Number(r.price || 0),
    status: String(r.status),
    createdAt: r.createdAt ? new Date(r.createdAt as string).toISOString() : ''
  };
}

export function createLibraryRouter(auth: RequestHandler, admin: RequestHandler) {
  const router = Router();

  // ── Settings ──
  router.get('/settings', auth, admin, wrap(async (_req, res) => {
    res.json({ settings: await getSettings() });
  }));

  router.put('/settings', auth, admin, wrap(async (req, res) => {
    const finePerDay = posNum(req.body?.finePerDay, 5);
    const studentLoanDays = Math.max(1, posInt(req.body?.studentLoanDays, 14));
    const teacherLoanDays = Math.max(1, posInt(req.body?.teacherLoanDays, 30));
    const studentMaxBooks = Math.max(1, posInt(req.body?.studentMaxBooks, 3));
    const teacherMaxBooks = Math.max(1, posInt(req.body?.teacherMaxBooks, 5));
    const r = await pool.query(
      `INSERT INTO library_settings (id,"finePerDay","studentLoanDays","teacherLoanDays","studentMaxBooks","teacherMaxBooks")
       VALUES ('default',$1,$2,$3,$4,$5)
       ON CONFLICT (id) DO UPDATE SET
         "finePerDay"=EXCLUDED."finePerDay",
         "studentLoanDays"=EXCLUDED."studentLoanDays",
         "teacherLoanDays"=EXCLUDED."teacherLoanDays",
         "studentMaxBooks"=EXCLUDED."studentMaxBooks",
         "teacherMaxBooks"=EXCLUDED."teacherMaxBooks"
       RETURNING *`,
      [finePerDay, studentLoanDays, teacherLoanDays, studentMaxBooks, teacherMaxBooks]
    );
    const row = r.rows[0];
    res.json({
      settings: {
        id: String(row.id),
        finePerDay: Number(row.finePerDay),
        studentLoanDays: Number(row.studentLoanDays),
        teacherLoanDays: Number(row.teacherLoanDays),
        studentMaxBooks: Number(row.studentMaxBooks),
        teacherMaxBooks: Number(row.teacherMaxBooks)
      }
    });
  }));

  // ── Categories ──
  router.get('/categories', auth, wrap(async (_req, res) => {
    const [catRes, bookRes] = await Promise.all([
      pool.query('SELECT * FROM library_categories ORDER BY name'),
      pool.query('SELECT "categoryId", count(*)::int AS cnt FROM library_books GROUP BY "categoryId"')
    ]);
    const counts = new Map(bookRes.rows.map(r => [String(r.categoryId), Number(r.cnt)]));
    res.json({
      categories: catRes.rows.map(c => ({
        id: String(c.id),
        name: String(c.name),
        description: String(c.description || ''),
        bookCount: counts.get(String(c.id)) || 0
      }))
    });
  }));

  router.post('/categories', auth, admin, wrap(async (req, res) => {
    const name = str(req.body?.name, 80);
    const description = str(req.body?.description, 240);
    if (!name) return res.status(400).json({ error: 'Category name is required.' });
    const r = await pool.query('INSERT INTO library_categories (id,name,description) VALUES ($1,$2,$3) RETURNING *', [randomUUID(), name, description]);
    res.status(201).json({ category: { ...r.rows[0], bookCount: 0 } });
  }));

  router.delete('/categories/:id', auth, admin, wrap(async (req, res) => {
    const r = await pool.query('DELETE FROM library_categories WHERE id=$1', [req.params.id]);
    if (!r.rowCount) return res.status(404).json({ error: 'Category not found.' });
    res.json({ ok: true });
  }));

  // ── Book Inventory & Available Books (readable by all signed-in roles) ──
  router.get('/books', auth, wrap(async (req, res) => {
    const categoryId = str(req.query.categoryId, 100);
    const availableOnly = req.query.available === 'true';
    const q = str(req.query.q, 120).toLowerCase();
    const [bRes, cRes] = await Promise.all([
      pool.query('SELECT * FROM library_books ORDER BY title ASC'),
      pool.query('SELECT id,name FROM library_categories')
    ]);
    const catMap = new Map(cRes.rows.map(c => [String(c.id), String(c.name)]));
    const books = bRes.rows
      .map(r => mapBook(r, catMap))
      .filter(b => (!categoryId || b.categoryId === categoryId)
        && (!availableOnly || (b.status === 'Active' && b.availableCopies > 0))
        && (!q || b.title.toLowerCase().includes(q) || b.author.toLowerCase().includes(q) || b.isbn.toLowerCase().includes(q)));
    res.json({ books });
  }));

  router.post('/books', auth, admin, wrap(async (req, res) => {
    const title = str(req.body?.title, 180);
    const author = str(req.body?.author, 140);
    const isbn = normalizeIsbn(str(req.body?.isbn, 30));
    const publisher = str(req.body?.publisher, 120);
    const edition = str(req.body?.edition, 60);
    const categoryId = str(req.body?.categoryId, 100) || null;
    const shelfLocation = str(req.body?.shelfLocation, 60);
    const totalCopies = Math.max(1, posInt(req.body?.totalCopies, 1));
    const price = posNum(req.body?.price, 0);
    if (!title || !author) return res.status(400).json({ error: 'Book title and author are required.' });
    if (!isValidIsbn(isbn)) return res.status(400).json({ error: 'ISBN must be valid 10 or 13 digits.' });
    const r = await pool.query(
      `INSERT INTO library_books (id,title,author,isbn,publisher,edition,"categoryId","shelfLocation","totalCopies","availableCopies",price,status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$9,$10,'Active') RETURNING *`,
      [randomUUID(), title, author, isbn, publisher, edition, categoryId, shelfLocation, totalCopies, price]
    );
    res.status(201).json({ book: r.rows[0] });
  }));

  router.put('/books/:id', auth, admin, wrap(async (req, res) => {
    const curRes = await pool.query('SELECT * FROM library_books WHERE id=$1', [req.params.id]);
    const cur = curRes.rows[0];
    if (!cur) return res.status(404).json({ error: 'Book not found.' });
    const title = str(req.body?.title, 180) || String(cur.title);
    const author = str(req.body?.author, 140) || String(cur.author);
    const isbn = req.body?.isbn !== undefined ? normalizeIsbn(str(req.body.isbn, 30)) : String(cur.isbn || '');
    if (!isValidIsbn(isbn)) return res.status(400).json({ error: 'ISBN must be valid 10 or 13 digits.' });
    const totalCopies = req.body?.totalCopies !== undefined ? Math.max(0, posInt(req.body.totalCopies, Number(cur.totalCopies))) : Number(cur.totalCopies);
    const delta = totalCopies - Number(cur.totalCopies);
    const availableCopies = Math.max(0, Number(cur.availableCopies) + delta);
    const status = BOOK_STATUSES.includes(str(req.body?.status, 20) as never) ? str(req.body.status, 20) : String(cur.status);
    const r = await pool.query(
      `UPDATE library_books SET title=$1,author=$2,isbn=$3,publisher=$4,edition=$5,"categoryId"=$6,"shelfLocation"=$7,"totalCopies"=$8,"availableCopies"=$9,price=$10,status=$11 WHERE id=$12 RETURNING *`,
      [
        title, author, isbn,
        req.body?.publisher !== undefined ? str(req.body.publisher, 120) : String(cur.publisher || ''),
        req.body?.edition !== undefined ? str(req.body.edition, 60) : String(cur.edition || ''),
        req.body?.categoryId !== undefined ? (str(req.body.categoryId, 100) || null) : cur.categoryId,
        req.body?.shelfLocation !== undefined ? str(req.body.shelfLocation, 60) : String(cur.shelfLocation || ''),
        totalCopies, availableCopies,
        req.body?.price !== undefined ? posNum(req.body.price, 0) : Number(cur.price || 0),
        status, req.params.id
      ]
    );
    res.json({ book: r.rows[0] });
  }));

  router.delete('/books/:id', auth, admin, wrap(async (req, res) => {
    const r = await pool.query('DELETE FROM library_books WHERE id=$1', [req.params.id]);
    if (!r.rowCount) return res.status(404).json({ error: 'Book not found.' });
    res.json({ ok: true });
  }));

  // ── Student & Teacher Library Cards ──
  router.get('/cards', auth, wrap(async (req, res) => {
    const user = req.user!;
    const memberTypeFilter = str(req.query.memberType, 20);
    const [cardsRes, stuRes, tchRes, loansRes] = await Promise.all([
      pool.query('SELECT * FROM library_cards ORDER BY "createdAt" DESC'),
      pool.query('SELECT id,name,"admissionNo" FROM students'),
      pool.query('SELECT id,name,"employeeId",designation FROM teachers'),
      pool.query('SELECT "memberType","memberId",count(*)::int AS cnt FROM library_issues WHERE status=\'Issued\' GROUP BY "memberType","memberId"')
    ]);
    const stuMap = new Map(stuRes.rows.map(s => [String(s.id), s]));
    const tchMap = new Map(tchRes.rows.map(t => [String(t.id), t]));
    const loanMap = new Map(loansRes.rows.map(l => [`${l.memberType}|${l.memberId}`, Number(l.cnt)]));

    const cards = cardsRes.rows
      .filter(c => {
        if (memberTypeFilter && String(c.memberType) !== memberTypeFilter) return false;
        if (user.role === 'admin') return true;
        if (user.role === 'teacher') return c.memberType === 'teacher' && c.memberId === user.teacherId;
        return c.memberType === 'student' && user.studentIds.includes(String(c.memberId));
      })
      .map(c => {
        const isStu = c.memberType === 'student';
        const m = isStu ? stuMap.get(String(c.memberId)) : tchMap.get(String(c.memberId));
        return {
          id: String(c.id),
          cardNo: String(c.cardNo),
          memberType: String(c.memberType),
          memberId: String(c.memberId),
          memberName: String(m?.name || 'Member'),
          memberMeta: isStu ? String(m?.admissionNo || '') : String(m?.employeeId || m?.designation || ''),
          maxBooks: Number(c.maxBooks || 3),
          issuedDate: String(c.issuedDate),
          expiryDate: String(c.expiryDate),
          status: String(c.status),
          activeLoans: loanMap.get(`${c.memberType}|${c.memberId}`) || 0
        };
      });
    res.json({ cards });
  }));

  router.post('/cards', auth, admin, wrap(async (req, res) => {
    const memberType = str(req.body?.memberType, 20);
    const memberId = str(req.body?.memberId, 100);
    if (!CARD_MEMBER_TYPES.includes(memberType as never) || !memberId) {
      return res.status(400).json({ error: 'Select member type (student/teacher) and member.' });
    }
    const settings = await getSettings();
    const maxBooks = Math.max(1, posInt(req.body?.maxBooks, memberType === 'teacher' ? settings.teacherMaxBooks : settings.studentMaxBooks));
    const issuedDate = str(req.body?.issuedDate, 20) || dateKey();
    const expiryDate = str(req.body?.expiryDate, 20) || addDays(issuedDate, 365);
    if (!validDate(issuedDate) || !validDate(expiryDate)) return res.status(400).json({ error: 'Dates must use YYYY-MM-DD.' });

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const yr = issuedDate.slice(0, 4);
      const cntKey = `${memberType}-${yr}`;
      const seqRes = await client.query(
        'INSERT INTO library_card_counters (key, seq) VALUES ($1, 1) ON CONFLICT (key) DO UPDATE SET seq = library_card_counters.seq + 1 RETURNING seq',
        [cntKey]
      );
      const cardNo = formatLibraryCardNo(memberType as 'student' | 'teacher', yr, Number(seqRes.rows[0].seq));
      const r = await client.query(
        `INSERT INTO library_cards (id,"cardNo","memberType","memberId","maxBooks","issuedDate","expiryDate",status)
         VALUES ($1,$2,$3,$4,$5,$6,$7,'Active') RETURNING *`,
        [randomUUID(), cardNo, memberType, memberId, maxBooks, issuedDate, expiryDate]
      );
      await client.query('COMMIT');
      res.status(201).json({ card: r.rows[0] });
    } catch (err) { await client.query('ROLLBACK'); throw err; }
    finally { client.release(); }
  }));

  router.patch('/cards/:id', auth, admin, wrap(async (req, res) => {
    const status = str(req.body?.status, 20);
    if (!CARD_STATUSES.includes(status as never)) return res.status(400).json({ error: 'Invalid card status.' });
    const r = await pool.query('UPDATE library_cards SET status=$1 WHERE id=$2 RETURNING *', [status, req.params.id]);
    if (!r.rowCount) return res.status(404).json({ error: 'Library card not found.' });
    res.json({ card: r.rows[0] });
  }));

  router.delete('/cards/:id', auth, admin, wrap(async (req, res) => {
    const r = await pool.query('DELETE FROM library_cards WHERE id=$1', [req.params.id]);
    if (!r.rowCount) return res.status(404).json({ error: 'Library card not found.' });
    res.json({ ok: true });
  }));

  // ── Book Issue, Return, Renew, Fine & Lost/Damaged ──
  router.get('/issues', auth, wrap(async (req, res) => {
    const user = req.user!;
    const statusFilter = str(req.query.status, 20);
    const today = dateKey();
    const [settings, issRes, bookRes, stuRes, tchRes, cardRes] = await Promise.all([
      getSettings(),
      pool.query('SELECT * FROM library_issues ORDER BY "issueDate" DESC, "createdAt" DESC LIMIT 300'),
      pool.query('SELECT id,title,isbn FROM library_books'),
      pool.query('SELECT id,name FROM students'),
      pool.query('SELECT id,name FROM teachers'),
      pool.query('SELECT id,"cardNo" FROM library_cards')
    ]);
    const bookMap = new Map(bookRes.rows.map(b => [String(b.id), b]));
    const stuMap = new Map(stuRes.rows.map(s => [String(s.id), String(s.name)]));
    const tchMap = new Map(tchRes.rows.map(t => [String(t.id), String(t.name)]));
    const cardMap = new Map(cardRes.rows.map(c => [String(c.id), String(c.cardNo)]));

    const issues = issRes.rows
      .filter(i => {
        if (statusFilter && String(i.status) !== statusFilter) return false;
        if (user.role === 'admin') return true;
        if (user.role === 'teacher') return i.memberType === 'teacher' && i.memberId === user.teacherId;
        return i.memberType === 'student' && user.studentIds.includes(String(i.memberId));
      })
      .map(i => {
        const b = bookMap.get(String(i.bookId));
        const st = String(i.status);
        const calc = calculateLibraryFine(String(i.dueDate), st === 'Issued' ? today : (String(i.returnDate || today)), settings.finePerDay);
        return {
          id: String(i.id),
          bookId: String(i.bookId),
          bookTitle: String(b?.title || 'Book'),
          bookIsbn: String(b?.isbn || ''),
          cardId: i.cardId ? String(i.cardId) : null,
          memberType: String(i.memberType),
          memberId: String(i.memberId),
          memberName: i.memberType === 'student' ? (stuMap.get(String(i.memberId)) || 'Student') : (tchMap.get(String(i.memberId)) || 'Teacher'),
          cardNo: i.cardId ? (cardMap.get(String(i.cardId)) || '') : '',
          issueDate: String(i.issueDate),
          dueDate: String(i.dueDate),
          returnDate: String(i.returnDate || ''),
          status: st,
          fineAmount: Number(i.fineAmount || 0),
          finePaid: Boolean(i.finePaid),
          damageCharge: Number(i.damageCharge || 0),
          notes: String(i.notes || ''),
          issuedBy: String(i.issuedBy || ''),
          daysOverdue: st === 'Issued' ? calc.daysOverdue : 0,
          computedFine: st === 'Issued' ? calc.fine : Number(i.fineAmount || 0)
        };
      });
    res.json({ issues, settings });
  }));

  router.post('/issues', auth, admin, wrap(async (req, res) => {
    const bookId = str(req.body?.bookId, 100);
    const memberType = str(req.body?.memberType, 20) as 'student' | 'teacher';
    const memberId = str(req.body?.memberId, 100);
    const issueDate = str(req.body?.issueDate, 20) || dateKey();
    const notes = str(req.body?.notes, 300);

    if (!bookId || !CARD_MEMBER_TYPES.includes(memberType) || !memberId || !validDate(issueDate)) {
      return res.status(400).json({ error: 'Book, member type, member, and valid issue date are required.' });
    }
    const settings = await getSettings();
    const defaultDue = addDays(issueDate, memberType === 'teacher' ? settings.teacherLoanDays : settings.studentLoanDays);
    const dueDate = str(req.body?.dueDate, 20) || defaultDue;
    if (!validDate(dueDate) || dueDate < issueDate) return res.status(400).json({ error: 'Due date must be on or after the issue date.' });

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const bRes = await client.query('SELECT * FROM library_books WHERE id=$1 FOR UPDATE', [bookId]);
      const book = bRes.rows[0];
      if (!book || book.status !== 'Active') { await client.query('ROLLBACK'); return res.status(404).json({ error: 'Active book not found.' }); }
      if (Number(book.availableCopies) <= 0) { await client.query('ROLLBACK'); return res.status(409).json({ error: 'No copies are currently available for issue.' }); }

      const cRes = await client.query('SELECT * FROM library_cards WHERE "memberType"=$1 AND "memberId"=$2', [memberType, memberId]);
      const card = cRes.rows[0];
      if (card && card.status !== 'Active') {
        await client.query('ROLLBACK');
        return res.status(409).json({ error: `Member's library card is ${card.status}.` });
      }
      const maxAllowed = card ? Number(card.maxBooks) : (memberType === 'teacher' ? settings.teacherMaxBooks : settings.studentMaxBooks);
      const loansRes = await client.query('SELECT count(*)::int AS cnt FROM library_issues WHERE "memberType"=$1 AND "memberId"=$2 AND status=\'Issued\'', [memberType, memberId]);
      if (Number(loansRes.rows[0].cnt) >= maxAllowed) {
        await client.query('ROLLBACK');
        return res.status(409).json({ error: `Borrowing limit reached (${maxAllowed} books max).` });
      }

      await client.query('UPDATE library_books SET "availableCopies" = "availableCopies" - 1 WHERE id=$1', [bookId]);
      const ins = await client.query(
        `INSERT INTO library_issues (id,"bookId","cardId","memberType","memberId","issueDate","dueDate",status,notes,"issuedBy")
         VALUES ($1,$2,$3,$4,$5,$6,$7,'Issued',$8,$9) RETURNING *`,
        [randomUUID(), bookId, card ? String(card.id) : null, memberType, memberId, issueDate, dueDate, notes, req.user?.email || req.user?.name || 'admin']
      );
      await client.query('COMMIT');
      res.status(201).json({ issue: ins.rows[0] });
    } catch (err) { await client.query('ROLLBACK'); throw err; }
    finally { client.release(); }
  }));

  router.post('/issues/:id/return', auth, admin, wrap(async (req, res) => {
    const returnDate = str(req.body?.returnDate, 20) || dateKey();
    const finePaid = Boolean(req.body?.finePaid);
    if (!validDate(returnDate)) return res.status(400).json({ error: 'Return date must use YYYY-MM-DD.' });
    const settings = await getSettings();
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const rRes = await client.query('SELECT * FROM library_issues WHERE id=$1 FOR UPDATE', [req.params.id]);
      const iss = rRes.rows[0];
      if (!iss) { await client.query('ROLLBACK'); return res.status(404).json({ error: 'Issue record not found.' }); }
      if (iss.status !== 'Issued') { await client.query('ROLLBACK'); return res.status(409).json({ error: 'This book has already been closed.' }); }
      const { fine } = calculateLibraryFine(String(iss.dueDate), returnDate, settings.finePerDay);
      const upd = await client.query(
        'UPDATE library_issues SET status=\'Returned\',"returnDate"=$1,"fineAmount"=$2,"finePaid"=$3 WHERE id=$4 RETURNING *',
        [returnDate, fine, fine === 0 ? true : finePaid, req.params.id]
      );
      await client.query('UPDATE library_books SET "availableCopies" = LEAST("totalCopies", "availableCopies" + 1) WHERE id=$1', [iss.bookId]);
      await client.query('COMMIT');
      res.json({ issue: upd.rows[0], calculatedFine: fine });
    } catch (err) { await client.query('ROLLBACK'); throw err; }
    finally { client.release(); }
  }));

  router.post('/issues/:id/renew', auth, admin, wrap(async (req, res) => {
    const newDueDate = str(req.body?.dueDate, 20);
    if (!validDate(newDueDate)) return res.status(400).json({ error: 'Provide a valid new due date (YYYY-MM-DD).' });
    const r = await pool.query('UPDATE library_issues SET "dueDate"=$1 WHERE id=$2 AND status=\'Issued\' RETURNING *', [newDueDate, req.params.id]);
    if (!r.rowCount) return res.status(404).json({ error: 'Active issue not found.' });
    res.json({ issue: r.rows[0] });
  }));

  router.post('/issues/:id/mark-condition', auth, admin, wrap(async (req, res) => {
    const status = str(req.body?.status, 20);
    const damageCharge = posNum(req.body?.damageCharge, 0);
    const notes = str(req.body?.notes, 300);
    if (status !== 'Lost' && status !== 'Damaged') return res.status(400).json({ error: 'Status must be Lost or Damaged.' });
    const r = await pool.query(
      'UPDATE library_issues SET status=$1,"returnDate"=$2,"damageCharge"=$3,"fineAmount"=$3,notes=$4 WHERE id=$5 AND status=\'Issued\' RETURNING *',
      [status, dateKey(), damageCharge, notes || `Marked ${status}`, req.params.id]
    );
    if (!r.rowCount) return res.status(404).json({ error: 'Active issue not found.' });
    res.json({ issue: r.rows[0] });
  }));

  router.patch('/issues/:id/fine-paid', auth, admin, wrap(async (req, res) => {
    const paid = req.body?.finePaid !== false;
    const r = await pool.query('UPDATE library_issues SET "finePaid"=$1 WHERE id=$2 RETURNING *', [paid, req.params.id]);
    if (!r.rowCount) return res.status(404).json({ error: 'Issue record not found.' });
    res.json({ issue: r.rows[0] });
  }));

  return router;
}
