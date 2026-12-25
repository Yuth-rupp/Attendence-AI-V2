import React, { useMemo, useState } from 'react';
import { BarChart3, Download, Search } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { useLanguage } from '../contexts/LanguageContext';
import { downloadSafeCsv } from '../lib/api';
import {
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  Input,
  LoadingSkeleton,
  PaginationBar,
  Select,
  StatusBadge,
} from '../components/ui/DesignSystem';

const PAGE_SIZE = 15;

export const ReportsView: React.FC = () => {
  const { profile, isDemoMode } = useAuth();
  const { data, loading, error, refresh, serverTime } = useData();
  const { t } = useLanguage();

  const [classId, setClassId] = useState('all');
  const [studentQuery, setStudentQuery] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [page, setPage] = useState(1);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const filtered = useMemo(() => {
    const q = studentQuery.trim().toLowerCase();
    return data.records.filter((r) => {
      if (classId !== 'all' && r.classId !== classId) return false;
      if (fromDate && r.date < fromDate) return false;
      if (toDate && r.date > toDate) return false;
      if (
        q &&
        !r.studentName.toLowerCase().includes(q) &&
        !r.studentEmail.toLowerCase().includes(q) &&
        !(r.studentCode ?? '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [classId, data.records, fromDate, studentQuery, toDate]);

  const summary = useMemo(() => {
    const total = filtered.length;
    const present = filtered.filter((r) => r.status === 'present').length;
    const late = filtered.filter((r) => r.status === 'late').length;
    const absent = filtered.filter((r) => r.status === 'absent').length;
    const leave = filtered.filter((r) => r.status === 'leave').length;
    const rate = total === 0 ? 0 : Math.round(((present + late) / total) * 100);
    return { total, present, late, absent, leave, rate };
  }, [filtered]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paged = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  if (!profile || !['admin', 'hod', 'lecturer'].includes(profile.role)) {
    return <ErrorBanner message="Reports are available only to permitted staff (Admin, HoD, and Lecturer)." />;
  }

  const handleExportCsv = async () => {
    setExportError(null);
    setExporting(true);
    try {
      await downloadSafeCsv({
        filename: `attendance-report-${serverTime.date}`,
        headers: ['Date', 'Class', 'Subject', 'StudentCode', 'StudentName', 'StudentEmail', 'Status', 'Method', 'CorrectionReason'],
        rows: filtered.map((r) => ({
          Date: r.date,
          Class: r.className,
          Subject: r.subjectName,
          StudentCode: r.studentCode,
          StudentName: r.studentName,
          StudentEmail: r.studentEmail,
          Status: r.status,
          Method: r.method,
          CorrectionReason: r.correctionReason ?? '',
        })),
        isDemoMode,
      });
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Unable to export CSV.');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-6">
      <Card className="p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-[20px] font-bold">Attendance Reports</h2>
            <p className="text-[14px] text-ink-muted">
              Scoped strictly to your role. CSV exports automatically neutralize formula-injection characters.
            </p>
          </div>
          <Button onClick={() => void handleExportCsv()} disabled={exporting || filtered.length === 0}>
            <Download className="w-4 h-4" />
            <span>{t.common.exportCsv} ({filtered.length})</span>
          </Button>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <Select
            label="Class"
            value={classId}
            onChange={(e) => {
              setClassId(e.target.value);
              setPage(1);
            }}
          >
            <option value="all">All Permitted Classes</option>
            {data.classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.code} — {c.name}
              </option>
            ))}
          </Select>

          <div className="space-y-1.5">
            <label htmlFor="report-student-search" className="block text-[14px] font-semibold text-ink">
              Student
            </label>
            <div className="relative">
              <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-muted" />
              <input
                id="report-student-search"
                type="search"
                value={studentQuery}
                onChange={(e) => {
                  setStudentQuery(e.target.value);
                  setPage(1);
                }}
                placeholder="Name, email, or ID..."
                className="w-full min-h-[44px] pl-10 pr-3 rounded-[12px] border border-line-strong bg-surface text-ink text-[15px] placeholder:text-ink-muted/70"
              />
            </div>
          </div>

          <Input
            label="From Date"
            type="date"
            value={fromDate}
            onChange={(e) => {
              setFromDate(e.target.value);
              setPage(1);
            }}
          />
          <Input
            label="To Date"
            type="date"
            value={toDate}
            onChange={(e) => {
              setToDate(e.target.value);
              setPage(1);
            }}
          />
        </div>
      </Card>

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <Card className="p-4">
          <span className="text-[14px] font-medium text-ink-muted">Attendance Rate</span>
          <p className="font-display text-[28px] font-extrabold text-violet-ink tabular-nums mt-0.5">{summary.rate}%</p>
        </Card>
        <Card className="p-4">
          <span className="text-[14px] font-medium text-ink-muted">{t.status.present}</span>
          <p className="font-display text-[28px] font-extrabold text-present-ink tabular-nums mt-0.5">{summary.present}</p>
        </Card>
        <Card className="p-4">
          <span className="text-[14px] font-medium text-ink-muted">{t.status.late}</span>
          <p className="font-display text-[28px] font-extrabold text-late-ink tabular-nums mt-0.5">{summary.late}</p>
        </Card>
        <Card className="p-4">
          <span className="text-[14px] font-medium text-ink-muted">{t.status.absent}</span>
          <p className="font-display text-[28px] font-extrabold text-absent-ink tabular-nums mt-0.5">{summary.absent}</p>
        </Card>
        <Card className="p-4">
          <span className="text-[14px] font-medium text-ink-muted">{t.status.leave}</span>
          <p className="font-display text-[28px] font-extrabold text-leave-ink tabular-nums mt-0.5">{summary.leave}</p>
        </Card>
      </div>

      {error && <ErrorBanner message={error} onRetry={() => void refresh()} />}
      {exportError && <ErrorBanner message={exportError} />}

      {loading ? (
        <LoadingSkeleton rows={5} />
      ) : paged.length === 0 ? (
        <EmptyState
          icon={<BarChart3 className="w-6 h-6" />}
          title="No matching attendance records"
          description="Try widening your date range or clearing the class/student filters."
        />
      ) : (
        <Card className="p-4 sm:p-5 space-y-4">
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse text-[15px]">
              <thead>
                <tr className="border-b border-line text-[14px] font-semibold text-ink-muted">
                  <th className="py-3 pr-4">Date</th>
                  <th className="py-3 pr-4">Student</th>
                  <th className="py-3 pr-4">Class</th>
                  <th className="py-3 pr-4">Method</th>
                  <th className="py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {paged.map((r) => (
                  <tr key={r.id}>
                    <td className="py-3 pr-4 tabular-nums">{r.date}</td>
                    <td className="py-3 pr-4">
                      <span className="font-semibold text-ink">{r.studentName}</span>
                      <span className="block text-[14px] text-ink-muted">{r.studentCode || r.studentEmail}</span>
                    </td>
                    <td className="py-3 pr-4">{r.className}</td>
                    <td className="py-3 pr-4 uppercase text-[14px] font-semibold text-ink-muted">
                      {r.method}
                    </td>
                    <td className="py-3">
                      <StatusBadge status={r.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="md:hidden space-y-3">
            {paged.map((r) => (
              <div key={r.id} className="p-3.5 rounded-[12px] border border-line bg-surface-subtle space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-bold text-[15px] text-ink">{r.studentName}</p>
                    <p className="text-[14px] text-ink-muted">{r.className}</p>
                  </div>
                  <StatusBadge status={r.status} />
                </div>
                <p className="text-[14px] text-ink-muted tabular-nums">
                  {r.date} · {r.method.toUpperCase()}
                </p>
              </div>
            ))}
          </div>

          <PaginationBar page={page} totalPages={totalPages} totalItems={filtered.length} onPageChange={setPage} />
        </Card>
      )}
    </div>
  );
};
