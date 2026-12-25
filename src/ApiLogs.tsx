import { useCallback, useEffect, useState } from 'react';
import { CalendarDays, Check, Copy, FileCode2, RefreshCw } from 'lucide-react';
import { dateKey } from '../shared/model';
import { api } from './api';
import './api-logs.css';

type Filters = { apiFile: string; date: string };

type LogFileResponse = {
 fileName: string;
 content: string;
 exists: boolean;
};

function readFilters(): Filters {
 const params = new URLSearchParams(window.location.search);
 return {
  apiFile: params.get('apiFile') || '',
  date: /^\d{4}-\d{2}-\d{2}$/.test(params.get('date') || '') ? params.get('date')! : dateKey()
 };
}

function writeFilters(f: Filters) {
 const params = new URLSearchParams();
 if (f.apiFile) params.set('apiFile', f.apiFile);
 if (f.date) params.set('date', f.date);
 const query = params.toString();
 window.history.replaceState(null, '', window.location.pathname + (query ? '?' + query : ''));
}

export function ApiLogs({ demo }: { demo: boolean }) {
 const [filters, setFilters] = useState<Filters>(readFilters);
 const [files, setFiles] = useState<string[]>([]);
 const [logContent, setLogContent] = useState('');
 const [fileName, setFileName] = useState('sms_logs.log');
 const [fileExists, setFileExists] = useState(true);
 const [loadingFiles, setLoadingFiles] = useState(false);
 const [loading, setLoading] = useState(false);
 const [error, setError] = useState('');
 const [copied, setCopied] = useState(false);

 useEffect(() => {
  writeFilters(filters);
 }, [filters]);

 useEffect(() => {
  const onPop = () => {
   if (window.location.pathname.replace(/\/+$/, '') === '/api-logs') {
    setFilters(readFilters());
   }
  };
  window.addEventListener('popstate', onPop);
  return () => window.removeEventListener('popstate', onPop);
 }, []);

 useEffect(() => {
  if (demo) {
   setFiles([]);
   return;
  }
  setLoadingFiles(true);
  api<{ files: string[] }>('/logs/files')
   .then(res => setFiles(res.files))
   .catch(err => setError((err as Error).message))
   .finally(() => setLoadingFiles(false));
 }, [demo]);

 const loadLogs = useCallback(async () => {
  if (demo) {
   setLogContent('');
   return;
  }
  if (!filters.apiFile || !filters.date) {
   setLogContent('');
   setFileExists(true);
   setError('');
   return;
  }
  setLoading(true);
  setError('');
  try {
   const params = new URLSearchParams({ apiFile: filters.apiFile, date: filters.date });
   const res = await api<LogFileResponse>('/logs?' + params.toString());
   setFileName(res.fileName || 'sms_logs.log');
   setLogContent(res.content);
   setFileExists(res.exists);
  } catch (err) {
   setError((err as Error).message);
   setLogContent('');
  } finally {
   setLoading(false);
  }
 }, [demo, filters.apiFile, filters.date]);

 useEffect(() => {
  void loadLogs();
 }, [loadLogs]);

 async function copyContent() {
  if (!logContent) return;
  try {
   await navigator.clipboard.writeText(logContent);
   setCopied(true);
   setTimeout(() => setCopied(false), 1500);
  } catch {
   // clipboard access may be blocked
  }
 }

 const readyToQuery = Boolean(filters.apiFile && filters.date);

 const placeholder = demo
  ? 'API logs from sms_logs.log are only available when connected to the server.'
  : !readyToQuery
   ? 'Select an API file name and date to load the raw content from sms_logs.log.'
   : loading
    ? 'Loading log content…'
    : !fileExists
     ? 'sms_logs.log has not been created yet. Make an API request to generate log entries.'
     : `No log entries found in ${fileName} for ${filters.apiFile} on ${filters.date}.`;

 return (
  <>
   <div className="page-heading">
    <div>
     <div className="eyebrow"><span /> SCHOOL WORKSPACE</div>
     <h1>API logs</h1>
     <p>View raw log content from sms_logs.log filtered by API file name and date.</p>
    </div>
    <div className="heading-actions">
     <button className="secondary" disabled={!logContent} onClick={() => void copyContent()}>
      {copied ? <><Check size={16} /> Copied</> : <><Copy size={16} /> Copy</>}
     </button>
     <button className="secondary" disabled={!readyToQuery || loading || demo} onClick={() => void loadLogs()}>
      <RefreshCw size={16} className={loading ? 'spin' : ''} /> Refresh
     </button>
    </div>
   </div>

   <section className="panel api-log-filters">
    <div className="api-log-filter-grid">
     <label>
      API File Name
      <div className="filter-input">
       <FileCode2 size={16} />
       <select
        aria-label="API File Name"
        value={filters.apiFile}
        disabled={loadingFiles || demo}
        onChange={e => setFilters(f => ({ ...f, apiFile: e.target.value }))}
       >
        <option value="">{loadingFiles ? 'Loading API files…' : 'Select API file'}</option>
        {files.map(file => (
         <option key={file} value={file}>{file}</option>
        ))}
       </select>
      </div>
     </label>
     <label>
      Date
      <div className="filter-input">
       <CalendarDays size={16} />
       <input
        aria-label="Date"
        type="date"
        value={filters.date}
        disabled={demo}
        onChange={e => setFilters(f => ({ ...f, date: e.target.value }))}
       />
      </div>
     </label>
    </div>
   </section>

   {error && <div className="error api-log-error" role="alert">{error}</div>}

   <section className="panel api-log-viewer">
    <div className="api-log-viewer-head">
     <span className="api-log-file-label">{fileName}</span>
     {readyToQuery && <span className="muted">{filters.apiFile} · {filters.date}</span>}
    </div>
    <textarea
     className="api-log-textarea"
     aria-label="API log file content"
     readOnly
     spellCheck={false}
     wrap="off"
     value={logContent}
     placeholder={placeholder}
    />
   </section>
  </>
 );
}
