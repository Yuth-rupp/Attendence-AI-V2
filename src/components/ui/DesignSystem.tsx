import React, { Component, type ErrorInfo, type ReactNode, useEffect } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Archive,
  Ban,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  HelpCircle,
  Info,
  Radio,
  RefreshCw,
  WifiOff,
  X,
  XCircle,
} from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import { reportClientError } from '../../lib/api';
import type { AttendanceStatus, UserRole } from '../../types/models';

export const Button: React.FC<
  React.ButtonHTMLAttributes<HTMLButtonElement> & {
    variant?: 'primary' | 'secondary' | 'danger' | 'success' | 'ghost' | 'lime';
    size?: 'lg' | 'md' | 'sm';
  }
> = ({ variant = 'primary', size = 'md', className = '', children, ...props }) => {
  const base =
    'inline-flex items-center justify-center gap-2 font-semibold rounded-[12px] transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed select-none active:scale-[0.99]';
  const sizing =
    size === 'sm'
      ? 'min-h-[44px] px-3.5 py-2 text-[14px]'
      : size === 'lg'
        ? 'min-h-[52px] px-6 py-3 text-[16px]'
        : 'min-h-[44px] px-4 py-2.5 text-[15px]';
  const styles: Record<string, string> = {
    primary: 'bg-violet hover:bg-violet-hover text-white border border-transparent',
    secondary:
      'bg-surface border border-line-strong text-ink hover:bg-surface-subtle',
    danger: 'bg-absent hover:bg-absent-hover text-white border border-transparent',
    success: 'bg-present hover:bg-present-hover text-white border border-transparent',
    lime: 'bg-lime text-lime-ink border border-lime-border hover:brightness-95',
    ghost: 'text-ink hover:bg-surface-subtle border border-transparent',
  };
  return (
    <button className={`${base} ${sizing} ${styles[variant]} ${className}`} {...props}>
      {children}
    </button>
  );
};

export const Input: React.FC<
  React.ComponentPropsWithRef<'input'> & { label?: string; error?: string; hint?: string }
> = ({ label, error, hint, id, className = '', ...props }) => {
  const inputId = id || (label ? `inp-${label.toLowerCase().replace(/[^a-z0-9]/g, '-')}` : undefined);
  return (
    <div className="space-y-1.5">
      {label && (
        <label htmlFor={inputId} className="block text-[14px] font-semibold text-ink">
          {label}
        </label>
      )}
      <input
        id={inputId}
        className={`w-full min-h-[44px] px-3.5 py-2 rounded-[12px] border bg-surface text-[16px] text-ink placeholder:text-ink-muted/70 transition-colors ${
          error ? 'border-absent' : 'border-line-strong focus:border-violet'
        } ${className}`}
        {...props}
      />
      {hint && !error && <p className="text-[14px] text-ink-muted">{hint}</p>}
      {error && <p className="text-[14px] font-medium text-absent-ink">{error}</p>}
    </div>
  );
};

export const Select: React.FC<
  React.SelectHTMLAttributes<HTMLSelectElement> & { label?: string; error?: string }
> = ({ label, error, id, className = '', children, ...props }) => {
  const selectId = id || (label ? `sel-${label.toLowerCase().replace(/[^a-z0-9]/g, '-')}` : undefined);
  return (
    <div className="space-y-1.5">
      {label && (
        <label htmlFor={selectId} className="block text-[14px] font-semibold text-ink">
          {label}
        </label>
      )}
      <select
        id={selectId}
        className={`w-full min-h-[44px] px-3.5 py-2 rounded-[12px] border bg-surface text-[16px] text-ink transition-colors ${
          error ? 'border-absent' : 'border-line-strong focus:border-violet'
        } ${className}`}
        {...props}
      >
        {children}
      </select>
      {error && <p className="text-[14px] font-medium text-absent-ink">{error}</p>}
    </div>
  );
};

export const Textarea: React.FC<
  React.TextareaHTMLAttributes<HTMLTextAreaElement> & { label?: string; error?: string }
> = ({ label, error, id, className = '', ...props }) => {
  const areaId = id || (label ? `txt-${label.toLowerCase().replace(/[^a-z0-9]/g, '-')}` : undefined);
  return (
    <div className="space-y-1.5">
      {label && (
        <label htmlFor={areaId} className="block text-[14px] font-semibold text-ink">
          {label}
        </label>
      )}
      <textarea
        id={areaId}
        className={`w-full min-h-[92px] px-3.5 py-2.5 rounded-[12px] border bg-surface text-[16px] text-ink placeholder:text-ink-muted/70 transition-colors ${
          error ? 'border-absent' : 'border-line-strong focus:border-violet'
        } ${className}`}
        {...props}
      />
      {error && <p className="text-[14px] font-medium text-absent-ink">{error}</p>}
    </div>
  );
};

export const Card: React.FC<{ children: ReactNode; className?: string }> = ({ children, className = '' }) => (
  <div className={`bg-surface border border-line rounded-[16px] ${className}`}>
    {children}
  </div>
);

/**
 * Accessible StatusBadge — ALWAYS shows both an icon and a clear word, never color alone.
 * Meets WCAG AA contrast in both light and dark modes.
 * Lime highlight is reserved exclusively for `live` (active class in session), paired with Ink text.
 */
export const StatusBadge: React.FC<{ status: string; label?: string }> = ({ status, label }) => {
  const { t } = useLanguage();
  const key = status.toLowerCase();
  const displayLabel = label ?? (t.status as Record<string, string>)[key] ?? status;

  const config: Record<string, { bg: string; icon: ReactNode }> = {
    present: {
      bg: 'bg-present-soft text-present-ink border-present/30',
      icon: <CheckCircle2 className="w-4 h-4 shrink-0 text-present" aria-hidden="true" />,
    },
    approved: {
      bg: 'bg-present-soft text-present-ink border-present/30',
      icon: <CheckCircle2 className="w-4 h-4 shrink-0 text-present" aria-hidden="true" />,
    },
    active: {
      bg: 'bg-present-soft text-present-ink border-present/30',
      icon: <CheckCircle2 className="w-4 h-4 shrink-0 text-present" aria-hidden="true" />,
    },
    submitted: {
      bg: 'bg-present-soft text-present-ink border-present/30',
      icon: <CheckCircle2 className="w-4 h-4 shrink-0 text-present" aria-hidden="true" />,
    },
    late: {
      bg: 'bg-late-soft text-late-ink border-late/30',
      icon: <Clock className="w-4 h-4 shrink-0 text-late" aria-hidden="true" />,
    },
    pending: {
      bg: 'bg-late-soft text-late-ink border-late/30',
      icon: <Clock className="w-4 h-4 shrink-0 text-late" aria-hidden="true" />,
    },
    draft: {
      bg: 'bg-surface-subtle text-ink-muted border-line-strong',
      icon: <FileText className="w-4 h-4 shrink-0 text-ink-muted" aria-hidden="true" />,
    },
    open: {
      bg: 'bg-lime text-lime-ink border-lime-border',
      icon: <Radio className="w-4 h-4 shrink-0 text-lime-ink" aria-hidden="true" />,
    },
    live: {
      bg: 'bg-lime text-lime-ink border-lime-border',
      icon: <Radio className="w-4 h-4 shrink-0 text-lime-ink" aria-hidden="true" />,
    },
    absent: {
      bg: 'bg-absent-soft text-absent-ink border-absent/30',
      icon: <XCircle className="w-4 h-4 shrink-0 text-absent" aria-hidden="true" />,
    },
    rejected: {
      bg: 'bg-absent-soft text-absent-ink border-absent/30',
      icon: <XCircle className="w-4 h-4 shrink-0 text-absent" aria-hidden="true" />,
    },
    inactive: {
      bg: 'bg-absent-soft text-absent-ink border-absent/30',
      icon: <Ban className="w-4 h-4 shrink-0 text-absent" aria-hidden="true" />,
    },
    cancelled: {
      bg: 'bg-absent-soft text-absent-ink border-absent/30',
      icon: <Ban className="w-4 h-4 shrink-0 text-absent" aria-hidden="true" />,
    },
    leave: {
      bg: 'bg-leave-soft text-leave-ink border-leave/30',
      icon: <FileText className="w-4 h-4 shrink-0 text-leave" aria-hidden="true" />,
    },
    archived: {
      bg: 'bg-surface-subtle text-ink-muted border-line',
      icon: <Archive className="w-4 h-4 shrink-0 text-ink-muted" aria-hidden="true" />,
    },
  };

  const entry = config[key] ?? config.draft;
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-[8px] border text-[14px] font-semibold leading-snug whitespace-nowrap ${entry.bg}`}
    >
      {entry.icon}
      <span>{displayLabel}</span>
    </span>
  );
};

export interface RollStripEntry {
  id: string;
  label?: string;
  status?: AttendanceStatus | 'unmarked';
}

/**
 * Signature Rollcall visual element: a row of tactile register blocks—one per enrolled student—
 * colored by attendance status that fills in live as roll is taken.
 * For large classes (>25 students), blocks automatically group into clusters of 5 and wrap cleanly.
 */
export const RollStrip: React.FC<{
  entries: RollStripEntry[];
  compact?: boolean;
  showLegend?: boolean;
  recentId?: string | null;
  className?: string;
}> = ({ entries, compact = false, showLegend = false, recentId = null, className = '' }) => {
  const { t } = useLanguage();

  const counts = entries.reduce(
    (acc, item) => {
      const s = item.status ?? 'unmarked';
      acc[s]++;
      return acc;
    },
    { present: 0, late: 0, absent: 0, leave: 0, unmarked: 0 }
  );

  const markedTotal = entries.length - counts.unmarked;

  const blockStyle: Record<AttendanceStatus | 'unmarked', string> = {
    present: 'bg-present border-present',
    late: 'bg-late border-late',
    absent: 'bg-absent border-absent',
    leave: 'bg-leave border-leave',
    unmarked: 'bg-unmarked border-line-strong/60',
  };

  const groupSize = entries.length > 25 ? 5 : entries.length;
  const groups: RollStripEntry[][] = [];
  for (let i = 0; i < entries.length; i += Math.max(1, groupSize)) {
    groups.push(entries.slice(i, i + Math.max(1, groupSize)));
  }

  const ariaSummary = `${t.rollStrip.label}: ${counts.present} ${t.status.present}, ${counts.late} ${t.status.late}, ${counts.absent} ${t.status.absent}, ${counts.leave} ${t.status.leave}, ${counts.unmarked} ${t.status.unmarked} (${entries.length} ${t.rollStrip.students})`;

  if (entries.length === 0) {
    return (
      <p className={`text-[14px] text-ink-muted ${className}`}>
        {t.rollStrip.emptyRoster}
      </p>
    );
  }

  return (
    <div className={`space-y-2 ${className}`}>
      <div
        role="img"
        aria-label={ariaSummary}
        className={`flex flex-wrap items-center ${compact ? 'gap-x-1.5 gap-y-1' : 'gap-x-2.5 gap-y-1.5'}`}
      >
        {groups.map((group, gIdx) => (
          <div key={gIdx} className={`flex flex-wrap items-center ${compact ? 'gap-0.5' : 'gap-1'}`}>
            {group.map((entry) => {
              const st = entry.status ?? 'unmarked';
              const isRecent = recentId !== null && recentId === entry.id;
              return (
                <span
                  key={entry.id}
                  title={entry.label ? `${entry.label} — ${t.status[st]}` : t.status[st]}
                  className={`inline-block rounded-[4px] border transition-colors ${
                    compact ? 'w-2.5 h-2.5' : 'w-3.5 h-3.5'
                  } ${blockStyle[st]} ${isRecent ? 'rc-animate-mark' : ''}`}
                />
              );
            })}
          </div>
        ))}
      </div>

      {showLegend && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[14px] text-ink-muted tabular-nums">
          <span className="font-semibold text-ink">
            {markedTotal}/{entries.length} {t.rollStrip.markedSummary}
          </span>
          <span className="inline-flex items-center gap-1 text-present-ink font-medium">
            <CheckCircle2 className="w-3.5 h-3.5 text-present" aria-hidden="true" />
            {t.status.present}: {counts.present}
          </span>
          <span className="inline-flex items-center gap-1 text-late-ink font-medium">
            <Clock className="w-3.5 h-3.5 text-late" aria-hidden="true" />
            {t.status.late}: {counts.late}
          </span>
          <span className="inline-flex items-center gap-1 text-absent-ink font-medium">
            <XCircle className="w-3.5 h-3.5 text-absent" aria-hidden="true" />
            {t.status.absent}: {counts.absent}
          </span>
          {counts.leave > 0 && (
            <span className="inline-flex items-center gap-1 text-leave-ink font-medium">
              <FileText className="w-3.5 h-3.5 text-leave" aria-hidden="true" />
              {t.status.leave}: {counts.leave}
            </span>
          )}
        </div>
      )}
    </div>
  );
};

export const Modal: React.FC<{
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  maxWidth?: string;
}> = ({ open, onClose, title, children, maxWidth = 'max-w-lg' }) => {
  const { t } = useLanguage();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink/60"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className={`w-full ${maxWidth} max-h-[90vh] flex flex-col bg-surface rounded-[16px] border border-line-strong overflow-hidden`}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-line">
          <h2 className="font-display text-[19px] font-bold text-ink">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.common.closeModal}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-[12px] text-ink-muted hover:bg-surface-subtle hover:text-ink cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="p-5 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
};

export const ConfirmDialog: React.FC<{
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  busy?: boolean;
}> = ({ open, title, message, confirmLabel, danger = false, onConfirm, onCancel, busy }) => {
  const { t } = useLanguage();
  return (
    <Modal open={open} onClose={onCancel} title={title} maxWidth="max-w-md">
      <div className="space-y-5">
        <div className="flex items-start gap-3">
          <AlertTriangle
            className={`w-6 h-6 shrink-0 mt-0.5 ${danger ? 'text-absent' : 'text-late'}`}
            aria-hidden="true"
          />
          <p className="text-[16px] text-ink leading-relaxed">{message}</p>
        </div>
        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5">
          <Button variant="secondary" onClick={onCancel} disabled={busy}>
            {t.common.cancel}
          </Button>
          <Button variant={danger ? 'danger' : 'primary'} onClick={onConfirm} disabled={busy}>
            {confirmLabel ?? t.common.confirm}
          </Button>
        </div>
      </div>
    </Modal>
  );
};

export const LoadingSkeleton: React.FC<{ rows?: number }> = ({ rows = 4 }) => {
  const { t } = useLanguage();
  return (
    <div className="space-y-3" aria-busy="true" aria-label={t.common.loading}>
      {Array.from({ length: rows }).map((_, i) => (
        <div
          key={i}
          className="h-16 rounded-[16px] bg-surface-subtle border border-line"
        />
      ))}
    </div>
  );
};

export const EmptyState: React.FC<{
  icon?: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
}> = ({ icon, title, description, action }) => (
  <Card className="p-8 text-center flex flex-col items-center justify-center gap-3">
    <div className="w-12 h-12 rounded-[14px] bg-violet-soft text-violet-ink flex items-center justify-center border border-line">
      {icon ?? <Info className="w-6 h-6" />}
    </div>
    <h3 className="font-display text-[18px] font-bold text-ink">{title}</h3>
    <p className="text-[15px] text-ink-muted max-w-md">{description}</p>
    {action && <div className="mt-2">{action}</div>}
  </Card>
);

export const ErrorBanner: React.FC<{ message: string; onRetry?: () => void }> = ({ message, onRetry }) => {
  const { t } = useLanguage();
  return (
    <div
      role="alert"
      className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-[16px] bg-absent-soft border border-absent/35 text-absent-ink"
    >
      <div className="flex items-start gap-2.5">
        <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-absent" aria-hidden="true" />
        <p className="text-[15px] font-medium">{message}</p>
      </div>
      {onRetry && (
        <Button variant="secondary" size="sm" onClick={onRetry}>
          <RefreshCw className="w-4 h-4" />
          {t.common.retry}
        </Button>
      )}
    </div>
  );
};

export const SuccessBanner: React.FC<{ message: string }> = ({ message }) => (
  <div
    role="status"
    className="rc-animate-confirm flex items-center gap-2.5 p-4 rounded-[16px] bg-present-soft border border-present/35 text-present-ink text-[15px] font-medium"
  >
    <CheckCircle2 className="w-5 h-5 shrink-0 text-present" aria-hidden="true" />
    <span>{message}</span>
  </div>
);

export const PaginationBar: React.FC<{
  page: number;
  totalPages: number;
  totalItems: number;
  onPageChange: (page: number) => void;
}> = ({ page, totalPages, totalItems, onPageChange }) => {
  const { t } = useLanguage();
  if (totalPages <= 1) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-line">
      <p className="text-[14px] text-ink-muted tabular-nums">
        {t.common.page} {page} {t.common.of} {totalPages} ({totalItems})
      </p>
      <div className="flex items-center gap-2">
        <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => onPageChange(page - 1)}>
          {t.common.previous}
        </Button>
        <Button
          variant="secondary"
          size="sm"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
        >
          {t.common.next}
        </Button>
      </div>
    </div>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  const { t } = useLanguage();
  if (isOnline) return null;
  return (
    <div
      role="status"
      className="flex items-center justify-center gap-2 px-4 py-2.5 bg-late text-white text-[14px] font-semibold"
    >
      <WifiOff className="w-4 h-4 shrink-0" aria-hidden="true" />
      <span>{t.common.offlineBanner}</span>
    </div>
  );
};

export const PWAInstallButton: React.FC = () => {
  const { canInstall, install } = usePWAInstall();
  const { t } = useLanguage();
  if (!canInstall) return null;
  return (
    <Button variant="secondary" size="sm" onClick={() => void install()}>
      <Download className="w-4 h-4" />
      <span className="hidden sm:inline">{t.common.installApp}</span>
    </Button>
  );
};

export const RoleGuideModal: React.FC<{
  open: boolean;
  role: UserRole;
  onClose: () => void;
}> = ({ open, role, onClose }) => {
  const { t } = useLanguage();
  const guides: Record<UserRole, string[]> = {
    admin: [
      'Add staff and students by email and role in Admin — public sign-up is disabled.',
      'Set up Departments, Subjects, Academic Years, Semesters, Rooms, Classes, and Weekly Timetable (clashes are blocked automatically).',
      'Use CSV Import to bulk-register students with instant preview and row-level error reporting.',
      'Archive finished semesters instead of deleting records, and export full college backups in Settings/Admin.',
    ],
    hod: [
      'Review today’s department attendance and students below the alert threshold on your Dashboard.',
      'Approve or reject pending student Leave and Permission requests with a comment — approved leaves automatically update matching sessions.',
      'Inspect Student Profiles and export filtered CSV reports protected against formula injection.',
    ],
    lecturer: [
      'Start today’s scheduled classes in one tap from your Dashboard or Attendance tab.',
      'Run either live 30-second rotating QR Check-In or manual roll call with Present, Late, Absent, and Leave.',
      'If internet drops during manual marking, changes save locally as "Not submitted" and sync safely without overwriting newer records.',
      'Assign a substitute lecturer for a single session, cancel a class, or schedule a make-up session anytime.',
    ],
    class_monitor: [
      'Create and prepare a Draft attendance sheet for your assigned class.',
      'Your lecturer reviews and confirms the draft before official submission.',
    ],
    student: [
      'Scan your lecturer’s 30-second rotating QR code in QR Check-In to mark your attendance.',
      'Track your attendance percentage per subject and full history on your Dashboard.',
      'Submit Leave or Permission requests and receive in-app alerts when reviewed.',
    ],
  };

  return (
    <Modal open={open} onClose={onClose} title={`${t.common.helpGuide} — ${t.roles[role]}`}>
      <div className="space-y-4">
        <div className="flex items-center gap-2.5 text-violet-ink font-semibold text-[15px]">
          <HelpCircle className="w-5 h-5 shrink-0 text-violet" />
          <span>{t.common.gettingStartedRole}</span>
        </div>
        <ol className="list-decimal pl-5 space-y-2.5 text-[15px] text-ink leading-relaxed">
          {guides[role].map((step, i) => (
            <li key={i}>{step}</li>
          ))}
        </ol>
        <div className="flex justify-end pt-2">
          <Button onClick={onClose}>{t.common.confirm}</Button>
        </div>
      </div>
    </Modal>
  );
};

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    void reportClientError(
      'REACT_BOUNDARY',
      `${error.name}: ${error.message} | ${info.componentStack?.slice(0, 120) ?? ''}`,
      window.location.pathname
    );
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center p-6 bg-paper">
          <Card className="max-w-md w-full p-6 text-center space-y-4">
            <div className="w-12 h-12 mx-auto rounded-[14px] bg-absent-soft text-absent flex items-center justify-center border border-absent/30">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <h1 className="font-display text-[20px] font-bold text-ink">Something went wrong</h1>
            <p className="text-[15px] text-ink-muted">
              An unexpected error occurred. Your error report has been recorded without personal data.
            </p>
            <Button onClick={() => window.location.reload()}>
              <RefreshCw className="w-4 h-4" />
              Reload Rollcall
            </Button>
          </Card>
        </div>
      );
    }
    return this.props.children;
  }
}
