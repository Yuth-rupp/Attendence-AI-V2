import { auth } from '../firebase';

export interface ServerTimeInfo {
  iso: string;
  date: string;
  time: string;
  hm: string;
  dayOfWeek: number;
  epochMs: number;
  timezone: string;
}

export function formatLocalPhnomPenhNow(now: Date = new Date()): ServerTimeInfo {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Phnom_Penh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
    weekday: 'short',
  });
  const parts = formatter.formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  const year = get('year');
  const month = get('month');
  const day = get('day');
  const hour = get('hour') === '24' ? '00' : get('hour');
  const minute = get('minute');
  const second = get('second');
  const weekdayMap: Record<string, number> = {
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
    Sun: 7,
  };
  const date = `${year}-${month}-${day}`;
  const time = `${hour}:${minute}:${second}`;
  return {
    iso: `${date}T${time}+07:00`,
    date,
    time,
    hm: `${hour}:${minute}`,
    dayOfWeek: weekdayMap[get('weekday')] ?? 1,
    epochMs: now.getTime(),
    timezone: 'Asia/Phnom_Penh',
  };
}

async function getAuthHeaders(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Not authenticated.');
  }
  const token = await user.getIdToken();
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

export async function fetchServerTime(): Promise<ServerTimeInfo> {
  try {
    const res = await fetch('/api/time');
    if (!res.ok) throw new Error('Time fetch failed');
    return (await res.json()) as ServerTimeInfo;
  } catch {
    return formatLocalPhnomPenhNow();
  }
}

export async function fetchBootstrapStatus(): Promise<{
  isBootstrapAdmin: boolean;
  serverTime: ServerTimeInfo;
}> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/bootstrap/status', { headers });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Unable to check bootstrap status.' }));
    throw new Error(err.error ?? 'Unable to check bootstrap status.');
  }
  return (await res.json()) as { isBootstrapAdmin: boolean; serverTime: ServerTimeInfo };
}

export interface CsvPreviewResult {
  validRows: Array<{
    email: string;
    name: string;
    studentCode: string;
    departmentCode: string;
    classCode: string;
  }>;
  errors: Array<{ row: number; field: string; message: string; raw: string }>;
  totalRows: number;
}

export async function previewStudentCsv(csvText: string): Promise<CsvPreviewResult> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/csv/preview', {
    method: 'POST',
    headers,
    body: JSON.stringify({ csvText }),
  });
  const data = await res.json().catch(() => ({ error: 'Failed to parse CSV.' }));
  if (!res.ok) throw new Error(data.error ?? 'Failed to parse CSV.');
  return data as CsvPreviewResult;
}

export function sanitizeCsvCellClient(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const trimmedStart = raw.replace(/^[\uFEFF]+/, '');
  const dangerous = /^[=+\-@\t\r]/.test(trimmedStart);
  const neutralized = dangerous ? `'${trimmedStart}` : trimmedStart;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

export function buildSafeCsvClient(headers: string[], rows: Array<Record<string, unknown>>): string {
  const headerLine = headers.map((h) => sanitizeCsvCellClient(h)).join(',');
  const dataLines = rows.map((row) => headers.map((h) => sanitizeCsvCellClient(row[h])).join(','));
  return [headerLine, ...dataLines].join('\r\n');
}

export async function downloadSafeCsv(params: {
  filename: string;
  headers: string[];
  rows: Array<Record<string, unknown>>;
  isDemoMode?: boolean;
}): Promise<void> {
  let csvText: string;
  if (params.isDemoMode || !auth.currentUser) {
    csvText = buildSafeCsvClient(params.headers, params.rows);
  } else {
    const headers = await getAuthHeaders();
    const res = await fetch('/api/export/csv', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        filename: params.filename.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64),
        headers: params.headers,
        rows: params.rows,
      }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'CSV export failed.' }));
      throw new Error(err.error ?? 'CSV export failed.');
    }
    csvText = await res.text();
  }

  const blob = new Blob(['\uFEFF' + csvText], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${params.filename}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export async function validateTimetableClashApi(params: {
  candidate: {
    id?: string;
    classId: string;
    lecturerUid: string;
    roomId: string;
    dayOfWeek: number;
    startTime: string;
    endTime: string;
    semesterId?: string;
  };
  existing: Array<{
    id?: string;
    classId: string;
    lecturerUid: string;
    roomId: string;
    dayOfWeek: number;
    startTime: string;
    endTime: string;
    semesterId?: string;
    archived?: boolean;
  }>;
}): Promise<{
  valid: boolean;
  clashes: Array<{ type: 'lecturer' | 'room' | 'class'; conflictingId: string; message: string }>;
}> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/timetable/validate-clash', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Timetable validation failed.' }));
    throw new Error(err.error ?? 'Timetable validation failed.');
  }
  return res.json();
}

export async function reportClientError(code: string, message: string, route: string): Promise<void> {
  try {
    await fetch('/api/logs/error', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, message: message.slice(0, 390), route }),
    });
  } catch {
    // Ignore telemetry transport errors
  }
}
