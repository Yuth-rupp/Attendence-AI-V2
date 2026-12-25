import React, {
  Component,
  createContext,
  type ErrorInfo,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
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
import { translations } from '../../i18n/translations';
import { reportClientError } from '../../lib/api';
import type { AttendanceStatus, UserRole } from '../../types/models';

export function triggerHaptic(durationMs = 12): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(durationMs);
    }
  } catch {
    // Haptics are optional progressive enhancement on mobile devices
  }
}

export const Button: React.FC<
  React.ButtonHTMLAttributes<HTMLButtonElement> & {
    variant?: 'primary' | 'secondary' | 'danger' | 'success' | 'ghost' | 'lime';
    size?: 'lg' | 'md' | 'sm';
  }
> = ({ variant = 'primary', size = 'md', className = '', children, ...props }) => {
  const base =
    'inline-flex items-center justify-center gap-2 font-semibold rounded-[12px] transition-all duration-150 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed select-none active:scale-[0.97]';
  const sizing =
    size === 'sm'
      ? 'min-h-[44px] px-3.5 py-2 text-[14px]'
      : size === 'lg'
        ? 'min-h-[52px] px-6 py-3 text-[16px]'
        : 'min-h-[44px] px-4 py-2.5 text-[15px]';
  const styles: Record<string, string> = {
    primary: 'bg-violet hover:bg-violet-hover text-white border border-transparent rc-shadow-card',
    secondary: 'bg-surface border border-line-strong text-ink hover:bg-surface-subtle',
    danger: 'bg-absent hover:bg-absent-hover text-white border border-transparent',
    success: 'bg-present hover:bg-present-hover text-white border border-transparent',
    lime: 'bg-lime text-lime-ink border border-lime-border hover:brightness-95 rc-shadow-card',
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
  <div className={`bg-surface border border-line rounded-[16px] rc-shadow-card ${className}`}>
    {children}
  </div>
);

export type BentoVariant = 'default' | 'hero' | 'live' | 'dark' | 'glass';

export const BentoCard: React.FC<{
  children: ReactNode;
  variant?: BentoVariant;
  interactive?: boolean;
  className?: string;
}> = ({ children, variant = 'default', interactive = false, className = '' }) => {
  const variantStyles: Record<BentoVariant, string> = {
    default: 'bg-surface border border-line rounded-[16px] rc-shadow-card',
    hero: 'bg-surface border border-violet/30 rounded-[20px] rc-shadow-card',
    live: 'bg-lime/20 dark:bg-lime/12 border-2 border-lime-border rounded-[20px] rc-shadow-card',
    dark: 'bg-bar-bg text-bar-ink border border-white/15 rounded-[20px] rc-shadow-float',
    glass: 'rc-glass border rounded-[20px] rc-shadow-float',
  };
  const hoverStyle = interactive
    ? 'transition-all duration-150 hover:-translate-y-0.5 hover:border-violet/45'
    : '';
  return <div className={`${variantStyles[variant]} ${hoverStyle} ${className}`}>{children}</div>;
};

export type RingGaugeTone = 'violet' | 'present' | 'late' | 'absent' | 'lime';

export const RingGauge: React.FC<{
  value: number | null;
  max?: number;
  size?: number;
  strokeWidth?: number;
  tone?: RingGaugeTone;
  displayText?: string;
  sublabel?: string;
  ariaLabel?: string;
  className?: string;
}> = ({
  value,
  max = 100,
  size = 112,
  strokeWidth = 10,
  tone = 'violet',
  displayText,
  sublabel,
  ariaLabel,
  className = '',
}) => {
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = value === null ? 0 : Math.max(0, Math.min(max, value));
  const ratio = max > 0 ? clamped / max : 0;
  const dashOffset = circumference * (1 - ratio);

  const strokeClass: Record<RingGaugeTone, string> = {
    violet: 'stroke-violet',
    present: 'stroke-present',
    late: 'stroke-late',
    absent: 'stroke-absent',
    lime: 'stroke-lime',
  };

  const textClass: Record<RingGaugeTone, string> = {
    violet: 'text-violet-ink',
    present: 'text-present-ink',
    late: 'text-late-ink',
    absent: 'text-absent-ink',
    lime: 'text-lime',
  };

  const centerText = displayText ?? (value === null ? '—' : `${Math.round(value)}%`);

  return (
    <div
      className={`relative inline-flex items-center justify-center shrink-0 ${className}`}
      style={{ width: size, height: size }}
      role="img"
      aria-label={ariaLabel ?? `${centerText}${sublabel ? ` ${sublabel}` : ''}`}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={strokeWidth}
          className="stroke-surface-subtle dark:stroke-white/10"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          className={`${strokeClass[tone]} transition-[stroke-dashoffset] duration-300 ease-out`}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-2">
        <span
          className={`font-display font-extrabold tabular-nums leading-none ${
            size >= 110 ? 'text-[26px]' : size >= 84 ? 'text-[20px]' : 'text-[16px]'
          } ${value === null ? 'text-ink-muted' : textClass[tone]}`}
        >
          {centerText}
        </span>
        {sublabel && (
          <span className="text-[12px] font-semibold text-ink-muted mt-1 leading-tight max-w-full truncate">
            {sublabel}
          </span>
        )}
      </div>
    </div>
  );
};

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  icon?: ReactNode;
  count?: number;
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  className = '',
}: {
  options: Array<SegmentedOption<T>>;
  value: T;
  onChange: (next: T) => void;
  ariaLabel?: string;
  className?: string;
}) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={`inline-flex flex-wrap items-center gap-1 p-1 rounded-full bg-surface-subtle border border-line max-w-full ${className}`}
    >
      {options.map((opt) => {
        const isActive = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onChange(opt.value)}
            className={`min-h-[40px] px-3.5 py-1.5 rounded-full text-[14px] font-semibold inline-flex items-center gap-1.5 transition-all duration-150 cursor-pointer whitespace-nowrap active:scale-[0.97] ${
              isActive
                ? 'bg-violet text-white rc-shadow-card'
                : 'text-ink-muted hover:text-ink hover:bg-surface/70'
            }`}
          >
            {opt.icon}
            <span>{opt.label}</span>
            {typeof opt.count === 'number' && (
              <span
                className={`px-1.5 py-0.5 rounded-full text-[12px] font-bold tabular-nums leading-none ${
                  isActive ? 'bg-white/20 text-white' : 'bg-surface text-ink-muted border border-line'
                }`}
              >
                {opt.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/* ==================== TOAST SYSTEM ==================== */

export interface ToastItem {
  id: string;
  message: string;
  tone?: 'success' | 'info' | 'warning' | 'danger';
  actionLabel?: string;
  onAction?: () => void;
  durationMs?: number;
}

interface ToastContextValue {
  pushToast: (toast: Omit<ToastItem, 'id'>) => string;
  dismissToast: (id: string) => void;
}

const ToastContext = createContext<ToastContextValue>({
  pushToast: () => '',
  dismissToast: () => {},
});

export const useToast = () => useContext(ToastContext);

export const ToastProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const pushToast = useCallback(
    (toast: Omit<ToastItem, 'id'>) => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev.slice(-2), { ...toast, id }]);
      const duration = toast.durationMs ?? (toast.onAction ? 6500 : 4200);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((item) => item.id !== id));
      }, duration);
      return id;
    },
    []
  );

  const value = useMemo(() => ({ pushToast, dismissToast }), [dismissToast, pushToast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </ToastContext.Provider>
  );
};

export const ToastContainer: React.FC<{
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}> = ({ toasts, onDismiss }) => {
  const { t } = useLanguage();
  if (toasts.length === 0) return null;

  const toneStyles: Record<NonNullable<ToastItem['tone']>, { wrap: string; icon: ReactNode }> = {
    success: {
      wrap: 'bg-surface border-present/45 text-ink',
      icon: <CheckCircle2 className="w-5 h-5 text-present shrink-0" aria-hidden="true" />,
    },
    info: {
      wrap: 'bg-surface border-violet/45 text-ink',
      icon: <Info className="w-5 h-5 text-violet shrink-0" aria-hidden="true" />,
    },
    warning: {
      wrap: 'bg-surface border-late/45 text-ink',
      icon: <AlertTriangle className="w-5 h-5 text-late shrink-0" aria-hidden="true" />,
    },
    danger: {
      wrap: 'bg-surface border-absent/45 text-ink',
      icon: <AlertCircle className="w-5 h-5 text-absent shrink-0" aria-hidden="true" />,
    },
  };

  return (
    <div
      aria-live="polite"
      className="fixed bottom-24 lg:bottom-6 right-4 left-4 sm:left-auto z-50 flex flex-col gap-2 sm:w-[390px] pointer-events-none"
    >
      {toasts.map((item) => {
        const st = toneStyles[item.tone ?? 'success'];
        return (
          <div
            key={item.id}
            role="status"
            className={`pointer-events-auto rc-animate-confirm rc-shadow-float flex items-center justify-between gap-3 px-4 py-3 rounded-[16px] border ${st.wrap}`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              {st.icon}
              <p className="text-[14px] font-semibold leading-snug">{item.message}</p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {item.actionLabel && item.onAction && (
                <button
                  type="button"
                  onClick={() => {
                    item.onAction?.();
                    onDismiss(item.id);
                  }}
                  className="min-h-[36px] px-3 py-1 rounded-full bg-violet text-white text-[13px] font-bold hover:bg-violet-hover cursor-pointer active:scale-[0.97]"
                >
                  {item.actionLabel}
                </button>
              )}
              <button
                type="button"
                onClick={() => onDismiss(item.id)}
                aria-label={t.common.dismiss}
                className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-full text-ink-muted hover:bg-surface-subtle hover:text-ink cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
};

/**
 * Accessible StatusBadge — ALWAYS shows both an icon and a clear word, never color alone.
 * Meets WCAG AA contrast in both light and dark modes.
 * Lime highlight is reserved exclusively for `live`/`open` (active class in session), paired with Ink text and a pulsing live beacon.
 */
export const StatusBadge: React.FC<{ status: string; label?: string }> = ({ status, label }) => {
  const { t } = useLanguage();
  const key = status.toLowerCase();
  const displayLabel = label ?? (t.status as Record<string, string>)[key] ?? status;

  const isLiveBadge = key === 'live' || key === 'open';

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
      icon: <Radio className="w-3.5 h-3.5 shrink-0 text-lime-ink" aria-hidden="true" />,
    },
    live: {
      bg: 'bg-lime text-lime-ink border-lime-border',
      icon: <Radio className="w-3.5 h-3.5 shrink-0 text-lime-ink" aria-hidden="true" />,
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
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[13px] font-bold leading-snug whitespace-nowrap ${entry.bg}`}
    >
      {isLiveBadge && (
        <span
          aria-hidden="true"
          className="relative inline-block w-2 h-2 rounded-full bg-lime-ink text-lime-ink rc-live-beacon shrink-0"
        />
      )}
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
 * Supports hover/focus tooltips, optional click-to-jump (onSelectEntry), and 5-block grouping for >25 students.
 */
export const RollStrip: React.FC<{
  entries: RollStripEntry[];
  compact?: boolean;
  showLegend?: boolean;
  recentId?: string | null;
  onSelectEntry?: (id: string) => void;
  inverted?: boolean;
  className?: string;
}> = ({
  entries,
  compact = false,
  showLegend = false,
  recentId = null,
  onSelectEntry,
  inverted = false,
  className = '',
}) => {
  const { t } = useLanguage();
  const [hoveredId, setHoveredId] = useState<string | null>(null);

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
    unmarked: inverted
      ? 'bg-white/20 border-white/25'
      : 'bg-unmarked border-line-strong/60',
  };

  const groupSize = entries.length > 25 ? 5 : entries.length;
  const groups: RollStripEntry[][] = [];
  for (let i = 0; i < entries.length; i += Math.max(1, groupSize)) {
    groups.push(entries.slice(i, i + Math.max(1, groupSize)));
  }

  const hoveredEntry = hoveredId ? entries.find((e) => e.id === hoveredId) ?? null : null;
  const ariaSummary = `${t.rollStrip.label}: ${counts.present} ${t.status.present}, ${counts.late} ${t.status.late}, ${counts.absent} ${t.status.absent}, ${counts.leave} ${t.status.leave}, ${counts.unmarked} ${t.status.unmarked} (${entries.length} ${t.rollStrip.students})`;

  if (entries.length === 0) {
    return (
      <p className={`text-[14px] ${inverted ? 'text-bar-muted' : 'text-ink-muted'} ${className}`}>
        {t.rollStrip.emptyRoster}
      </p>
    );
  }

  return (
    <div className={`space-y-2 ${className}`}>
      <div
        role={onSelectEntry ? 'group' : 'img'}
        aria-label={ariaSummary}
        className={`flex flex-wrap items-center ${compact ? 'gap-x-1.5 gap-y-1' : 'gap-x-2.5 gap-y-1.5'}`}
        onMouseLeave={() => setHoveredId(null)}
      >
        {groups.map((group, gIdx) => (
          <div key={gIdx} className={`flex flex-wrap items-center ${compact ? 'gap-0.5' : 'gap-1'}`}>
            {group.map((entry) => {
              const st = entry.status ?? 'unmarked';
              const isRecent = recentId !== null && recentId === entry.id;
              const tooltipText = entry.label ? `${entry.label} — ${t.status[st]}` : t.status[st];
              const sizeClass = compact ? 'w-2.5 h-2.5 rounded-[3px]' : 'w-4 h-4 rounded-[5px]';

              if (onSelectEntry) {
                return (
                  <button
                    key={entry.id}
                    type="button"
                    title={tooltipText}
                    aria-label={tooltipText}
                    onMouseEnter={() => setHoveredId(entry.id)}
                    onFocus={() => setHoveredId(entry.id)}
                    onBlur={() => setHoveredId((cur) => (cur === entry.id ? null : cur))}
                    onClick={() => onSelectEntry(entry.id)}
                    className={`inline-block border transition-transform duration-150 hover:scale-125 focus-visible:scale-125 cursor-pointer ${sizeClass} ${blockStyle[st]} ${
                      isRecent ? 'rc-animate-mark' : ''
                    }`}
                  />
                );
              }

              return (
                <span
                  key={entry.id}
                  title={tooltipText}
                  onMouseEnter={() => setHoveredId(entry.id)}
                  className={`inline-block border transition-transform duration-150 hover:scale-110 ${sizeClass} ${blockStyle[st]} ${
                    isRecent ? 'rc-animate-mark' : ''
                  }`}
                />
              );
            })}
          </div>
        ))}
      </div>

      {!compact && hoveredEntry && (
        <div
          className={`inline-flex items-center gap-2 px-2.5 py-1 rounded-full text-[13px] font-semibold border ${
            inverted
              ? 'bg-white/10 text-bar-ink border-white/20'
              : 'bg-surface-subtle text-ink border-line'
          }`}
        >
          <span
            aria-hidden="true"
            className={`w-2.5 h-2.5 rounded-[3px] border ${blockStyle[hoveredEntry.status ?? 'unmarked']}`}
          />
          <span>{hoveredEntry.label || hoveredEntry.id}</span>
          <span className={inverted ? 'text-bar-muted' : 'text-ink-muted'}>
            · {t.status[hoveredEntry.status ?? 'unmarked']}
          </span>
        </div>
      )}

      {showLegend && (
        <div
          className={`flex flex-wrap items-center gap-x-4 gap-y-1 text-[14px] tabular-nums ${
            inverted ? 'text-bar-muted' : 'text-ink-muted'
          }`}
        >
          <span className={`font-semibold ${inverted ? 'text-bar-ink' : 'text-ink'}`}>
            {markedTotal}/{entries.length} {t.rollStrip.markedSummary}
          </span>
          <span className={`inline-flex items-center gap-1 font-medium ${inverted ? 'text-lime' : 'text-present-ink'}`}>
            <CheckCircle2 className={`w-3.5 h-3.5 ${inverted ? 'text-lime' : 'text-present'}`} aria-hidden="true" />
            {t.status.present}: {counts.present}
          </span>
          <span className={`inline-flex items-center gap-1 font-medium ${inverted ? 'text-bar-ink' : 'text-late-ink'}`}>
            <Clock className="w-3.5 h-3.5 text-late" aria-hidden="true" />
            {t.status.late}: {counts.late}
          </span>
          <span className={`inline-flex items-center gap-1 font-medium ${inverted ? 'text-bar-ink' : 'text-absent-ink'}`}>
            <XCircle className="w-3.5 h-3.5 text-absent" aria-hidden="true" />
            {t.status.absent}: {counts.absent}
          </span>
          {counts.leave > 0 && (
            <span className={`inline-flex items-center gap-1 font-medium ${inverted ? 'text-bar-ink' : 'text-leave-ink'}`}>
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
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink/60 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`w-full ${maxWidth} max-h-[90vh] flex flex-col bg-surface rounded-[20px] border border-line-strong rc-shadow-float overflow-hidden rc-animate-confirm`}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-line">
          <h2 className="font-display text-[19px] font-bold text-ink">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.common.closeModal}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-ink-muted hover:bg-surface-subtle hover:text-ink cursor-pointer"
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
          className="h-16 rounded-[16px] bg-surface-subtle border border-line animate-pulse"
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
  const steps = t.guides[role];

  return (
    <Modal open={open} onClose={onClose} title={`${t.common.helpGuide} — ${t.roles[role]}`}>
      <div className="space-y-4">
        <div className="flex items-center gap-2.5 text-violet-ink font-semibold text-[15px]">
          <HelpCircle className="w-5 h-5 shrink-0 text-violet" />
          <span>{t.common.gettingStartedRole}</span>
        </div>
        <ol className="list-decimal pl-5 space-y-2.5 text-[15px] text-ink leading-relaxed">
          {steps.map((step, i) => (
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
      let lang: 'en' | 'km' = 'en';
      try {
        const stored = localStorage.getItem('smart_attendance_lang');
        if (stored === 'km') lang = 'km';
      } catch {
        // default to en
      }
      const copy = translations[lang].common;
      return (
        <div className="min-h-screen flex items-center justify-center p-6 bg-paper">
          <Card className="max-w-md w-full p-6 text-center space-y-4">
            <div className="w-12 h-12 mx-auto rounded-[14px] bg-absent-soft text-absent flex items-center justify-center border border-absent/30">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <h1 className="font-display text-[20px] font-bold text-ink">{copy.somethingWentWrong}</h1>
            <p className="text-[15px] text-ink-muted">{copy.unexpectedErrorBody}</p>
            <Button onClick={() => window.location.reload()}>
              <RefreshCw className="w-4 h-4" />
              {copy.reloadApp}
            </Button>
          </Card>
        </div>
      );
    }
    return this.props.children;
  }
}
