import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { BookOpen, FolderKanban, Plus, Search, Trash2 } from 'lucide-react';
import type { User } from '../../shared/model';
import type { LibraryBookRow, LibraryCategoryRow, LibraryIssueRow } from '../../shared/library';
import { api } from '../api';
import { displayDate } from '../Dashboard';
import '../academic/academic.css';

type Tab = 'books' | 'categories' | 'myLoans';

export function LibraryBooksSection({ user }: { user: User }) {
 const isAdmin = user.role === 'admin';
 const [tab, setTab] = useState<Tab>('books');
 const [books, setBooks] = useState<LibraryBookRow[]>([]);
 const [categories, setCategories] = useState<LibraryCategoryRow[]>([]);
 const [myIssues, setMyIssues] = useState<LibraryIssueRow[]>([]);
 const [search, setSearch] = useState('');
 const [catFilter, setCatFilter] = useState('');
 const [availableOnly, setAvailableOnly] = useState(false);
 const [error, setError] = useState('');
 const [msg, setMsg] = useState('');
 const [busy, setBusy] = useState(false);

 const [bookForm, setBookForm] = useState({
  title: '', author: '', isbn: '', publisher: '', edition: '',
  categoryId: '', shelfLocation: '', totalCopies: '3', price: '0'
 });
 const [catForm, setCatForm] = useState({ name: '', description: '' });

 const load = useCallback(async () => {
  setError('');
  try {
   const params = new URLSearchParams();
   if (catFilter) params.set('categoryId', catFilter);
   if (availableOnly) params.set('available', 'true');
   if (search.trim()) params.set('q', search.trim());
   const qs = params.toString();
   const [bRes, cRes] = await Promise.all([
    api<{ books: LibraryBookRow[] }>(`/library/books${qs ? '?' + qs : ''}`),
    api<{ categories: LibraryCategoryRow[] }>('/library/categories')
   ]);
   setBooks(bRes.books); setCategories(cRes.categories);
   if (!isAdmin) {
    const iRes = await api<{ issues: LibraryIssueRow[] }>('/library/issues');
    setMyIssues(iRes.issues);
   }
  } catch (e) { setError((e as Error).message); }
 }, [catFilter, availableOnly, search, isAdmin]);

 useEffect(() => { void load(); }, [load]);

 async function addBook(e: FormEvent) {
  e.preventDefault(); setBusy(true); setError(''); setMsg('');
  try {
   await api('/library/books', 'POST', {
    ...bookForm,
    categoryId: bookForm.categoryId || null,
    totalCopies: Number(bookForm.totalCopies || 1),
    price: Number(bookForm.price || 0)
   });
   setMsg(`Added "${bookForm.title}" to library inventory.`);
   setBookForm({ title: '', author: '', isbn: '', publisher: '', edition: '', categoryId: '', shelfLocation: '', totalCopies: '3', price: '0' });
   await load();
  } catch (err) { setError((err as Error).message); }
  finally { setBusy(false); }
 }

 async function addCategory(e: FormEvent) {
  e.preventDefault(); setBusy(true); setError(''); setMsg('');
  try {
   await api('/library/categories', 'POST', catForm);
   setMsg(`Added category "${catForm.name}".`);
   setCatForm({ name: '', description: '' });
   await load();
  } catch (err) { setError((err as Error).message); }
  finally { setBusy(false); }
 }

 const availableTotal = books.reduce((n, b) => n + b.availableCopies, 0);
 const copiesTotal = books.reduce((n, b) => n + b.totalCopies, 0);

 return (
  <>
   <div className="page-heading">
    <div>
     <h1>{isAdmin ? 'Library Inventory & Categories' : 'School Library Catalog'}</h1>
     <p>{isAdmin ? 'Manage book inventory, ISBN records, categories, and available copy counts.' : 'Browse available books and check your issued library books.'}</p>
    </div>
   </div>
   <div className="acad-tabs" role="tablist">
    <button className={tab === 'books' ? 'active' : ''} onClick={() => setTab('books')}><BookOpen size={15} /> Book Inventory ({books.length})</button>
    {isAdmin && <button className={tab === 'categories' ? 'active' : ''} onClick={() => setTab('categories')}><FolderKanban size={15} /> Book Categories ({categories.length})</button>}
    {!isAdmin && <button className={tab === 'myLoans' ? 'active' : ''} onClick={() => setTab('myLoans')}><BookOpen size={15} /> My Issued Books ({myIssues.length})</button>}
   </div>
   {error && <div className="error" style={{ marginBottom: 14 }} role="alert">{error}</div>}
   {msg && <div className="stu-notice">{msg}</div>}

   {tab === 'books' && (
    <>
     {isAdmin && (
      <section className="panel" style={{ marginBottom: 16 }}>
       <div className="acad-card-head"><h2>Add Book to Inventory</h2></div>
       <form className="acad-form" onSubmit={e => void addBook(e)}>
        <div className="acad-grid cols-3">
         <label>Book Title *<input required placeholder="e.g. Introduction to Algorithms" value={bookForm.title} onChange={e => setBookForm(f => ({ ...f, title: e.target.value }))} /></label>
         <label>Author *<input required placeholder="e.g. Thomas Cormen" value={bookForm.author} onChange={e => setBookForm(f => ({ ...f, author: e.target.value }))} /></label>
         <label>ISBN (10 or 13 digits)<input placeholder="e.g. 9780262046305" value={bookForm.isbn} onChange={e => setBookForm(f => ({ ...f, isbn: e.target.value }))} /></label>
         <label>Category<select value={bookForm.categoryId} onChange={e => setBookForm(f => ({ ...f, categoryId: e.target.value }))}><option value="">Uncategorized</option>{categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
         <label>Publisher<input value={bookForm.publisher} onChange={e => setBookForm(f => ({ ...f, publisher: e.target.value }))} /></label>
         <label>Edition<input placeholder="e.g. 4th" value={bookForm.edition} onChange={e => setBookForm(f => ({ ...f, edition: e.target.value }))} /></label>
         <label>Shelf / Rack Location<input placeholder="e.g. Rack B-2" value={bookForm.shelfLocation} onChange={e => setBookForm(f => ({ ...f, shelfLocation: e.target.value }))} /></label>
         <label>Total Copies *<input type="number" min="1" required value={bookForm.totalCopies} onChange={e => setBookForm(f => ({ ...f, totalCopies: e.target.value }))} /></label>
         <label>Price<input type="number" min="0" step="0.01" value={bookForm.price} onChange={e => setBookForm(f => ({ ...f, price: e.target.value }))} /></label>
        </div>
        <button className="primary" style={{ alignSelf: 'flex-start' }} disabled={busy}><Plus size={15} /> Add Book</button>
       </form>
      </section>
     )}

     <section className="panel" style={{ marginBottom: 16 }}>
      <div className="acad-grid cols-3">
       <label>Search Title, Author, or ISBN
        <div className="search-box" style={{ maxWidth: 'none' }}><Search size={15} /><input placeholder="Search catalog…" value={search} onChange={e => setSearch(e.target.value)} /></div>
       </label>
       <label>Category
        <select value={catFilter} onChange={e => setCatFilter(e.target.value)}>
         <option value="">All Categories</option>
         {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
       </label>
       <label className="acad-check"><input type="checkbox" checked={availableOnly} onChange={e => setAvailableOnly(e.target.checked)} /> Show Available Books Only ({availableTotal}/{copiesTotal} copies)</label>
      </div>
     </section>

     <section className="panel table-panel">
      <div className="table-scroll">
       <table>
        <thead><tr><th>Title / Author</th><th>ISBN</th><th>Category</th><th>Shelf</th><th>Copies (Avail / Total)</th><th>Status</th>{isAdmin && <th>Actions</th>}</tr></thead>
        <tbody>
         {books.map(b => (
          <tr key={b.id}>
           <td><b>{b.title}</b><div className="acad-sub-note">{b.author}{b.edition ? ` · ${b.edition} ed.` : ''}</div></td>
           <td className="mono">{b.isbn || '—'}</td>
           <td><span className="badge">{b.categoryName}</span></td>
           <td>{b.shelfLocation || '—'}</td>
           <td><span className={'badge ' + (b.availableCopies > 0 ? 'paid' : 'absent')}>{b.availableCopies} / {b.totalCopies}</span></td>
           <td><span className={'badge ' + b.status.toLowerCase()}>{b.status}</span></td>
           {isAdmin && <td><button className="icon-button danger" aria-label="Delete book" onClick={() => void api(`/library/books/${b.id}`, 'DELETE').then(load)}><Trash2 size={14} /></button></td>}
          </tr>
         ))}
        </tbody>
       </table>
       {!books.length && <div className="empty">No books match your filters.</div>}
      </div>
     </section>
    </>
   )}

   {tab === 'categories' && isAdmin && (
    <>
     <section className="panel" style={{ marginBottom: 16 }}>
      <div className="acad-card-head"><h2>Add Book Category</h2></div>
      <form className="acad-form" onSubmit={e => void addCategory(e)}>
       <div className="acad-grid cols-2">
        <label>Category Name *<input required placeholder="e.g. Biographies" value={catForm.name} onChange={e => setCatForm(f => ({ ...f, name: e.target.value }))} /></label>
        <label>Description<input placeholder="Optional notes" value={catForm.description} onChange={e => setCatForm(f => ({ ...f, description: e.target.value }))} /></label>
       </div>
       <button className="primary" style={{ alignSelf: 'flex-start' }} disabled={busy}><Plus size={15} /> Add Category</button>
      </form>
     </section>
     <section className="panel table-panel">
      <div className="table-scroll">
       <table>
        <thead><tr><th>Category</th><th>Description</th><th>Books</th><th>Actions</th></tr></thead>
        <tbody>
         {categories.map(c => (
          <tr key={c.id}>
           <td><b>{c.name}</b></td>
           <td>{c.description || '—'}</td>
           <td>{c.bookCount || 0}</td>
           <td><button className="icon-button danger" aria-label="Delete category" onClick={() => void api(`/library/categories/${c.id}`, 'DELETE').then(load)}><Trash2 size={14} /></button></td>
          </tr>
         ))}
        </tbody>
       </table>
      </div>
     </section>
    </>
   )}

   {tab === 'myLoans' && !isAdmin && (
    <section className="panel table-panel">
     <div className="table-scroll">
      <table>
       <thead><tr><th>Book</th><th>Issue Date</th><th>Due Date</th><th>Return Date</th><th>Status</th><th>Fine</th></tr></thead>
       <tbody>
        {myIssues.map(i => (
         <tr key={i.id}>
          <td><b>{i.bookTitle}</b><div className="acad-sub-note mono">{i.bookIsbn}</div></td>
          <td>{displayDate(i.issueDate)}</td>
          <td>{displayDate(i.dueDate)}</td>
          <td>{i.returnDate ? displayDate(i.returnDate) : '—'}</td>
          <td><span className={'badge ' + (i.status === 'Returned' ? 'paid' : i.daysOverdue ? 'absent' : 'active')}>{i.daysOverdue ? `Overdue (${i.daysOverdue}d)` : i.status}</span></td>
          <td>{i.computedFine ? `${i.computedFine} (${i.finePaid ? 'Paid' : 'Due'})` : '—'}</td>
         </tr>
        ))}
       </tbody>
      </table>
      {!myIssues.length && <div className="empty">You have no issued books right now.</div>}
     </div>
    </section>
   )}
  </>
 );
}
