import { appendFile, mkdir, readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import type { Request, Response, NextFunction } from 'express';
import { dateKey, entities, type User } from '../shared/model';

type LoggedRequest = Request & { user?: User & { studentIds?: string[] } };

export const LOG_FILE_NAME = 'sms_logs.log';
export const LOG_FILE_PATH = resolve('logs', LOG_FILE_NAME);

export const knownApiFiles = [
  'accounts.ts',
  'announcements.ts',
  'api-logs.ts',
  'attendance.ts',
  'auth.ts',
  'class-subjects.ts',
  'classes.ts',
  'data.ts',
  'fee-categories.ts',
  'fee-structures.ts',
  'fees.ts',
  'grades.ts',
  'lessons.ts',
  'students.ts',
  'teachers.ts',
  'unmatched.ts'
];

const ENTRY_DELIMITER = '================================================================================';
const SENSITIVE_KEY = /password|token|secret|cookie|authorization|set-cookie/i;
const FILE_DATA_KEY = /contentBase64|dataUrl|fileData/i;
const MAX_JSON_BYTES = 64 * 1024;

let writeQueue: Promise<void> = Promise.resolve();

export function resolveApiFile(path: string): string {
  const clean = path.split('?')[0].replace(/\/+$/, '');
  if (clean === '/api/login' || clean === '/api/logout' || clean === '/api/me') return 'auth.ts';
  if (clean === '/api/data') return 'data.ts';
  if (clean === '/api/attendance/batch') return 'attendance.ts';
  if (clean === '/api/class-subjects' || clean.startsWith('/api/class-subjects/')) return 'class-subjects.ts';
  if (clean === '/api/fee-structures' || clean.startsWith('/api/fee-structures/')) return 'fee-structures.ts';
  if (clean === '/api/fee-categories' || clean.startsWith('/api/fee-categories/')) return 'fee-categories.ts';
  if (clean === '/api/accounts' || clean.startsWith('/api/accounts/')) return 'accounts.ts';
  if (clean === '/api/students' || clean.startsWith('/api/students/')) return 'students.ts';
  if (clean === '/api/teachers' || clean.startsWith('/api/teachers/')) return 'teachers.ts';
  if (clean === '/api/logs' || clean.startsWith('/api/logs/')) return 'api-logs.ts';
  const recordMatch = clean.match(/^\/api\/records\/([^/]+)(?:\/|$)/);
  if (recordMatch) {
    const entity = recordMatch[1];
    return (entities as string[]).includes(entity) ? `${entity}.ts` : 'unmatched.ts';
  }
  return 'unmatched.ts';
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

function normalizePayload(value: unknown): unknown {
  if (value === undefined) return null;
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
  const header = `[${entry.timestamp}] | DATE: ${entry.logDate} | API_FILE: ${entry.apiFile} | METHOD: ${entry.method} | PATH: ${entry.path} | STATUS: ${entry.statusCode} | OUTCOME: ${entry.outcome.toUpperCase()} | DURATION: ${entry.durationMs}ms | USER: ${userLabel}`;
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
    const responseJson = normalizePayload(capturedResponse);
    const errorDetails = extractErrorDetails(res, responseJson);
    const user = req.user;

    const entryText = formatLogEntry({
      timestamp: now.toISOString(),
      logDate: dateKey(now),
      apiFile,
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
