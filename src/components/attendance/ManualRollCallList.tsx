import React, { useMemo, useState } from 'react';
import {
  CheckCheck,
  CheckCircle2,
  Clock,
  FileText,
  Save,
  Search,
  Users,
  XCircle,
} from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import type { AttendanceRecord, AttendanceSession, AttendanceStatus } from '../../types/models';
import {
  BentoCard,
  Button,
  EmptyState,
  Input,
  RollStrip,
  type RollStripEntry,
  SegmentedControl,
} from '../ui/DesignSystem';

export interface RosterStudent {
  studentUid: string;
  studentEmail: string;
  studentName: string;
  studentCode: string;
}

type FilterStatus = 'all' | AttendanceStatus | 'unmarked';

export const ManualRollCallList: React.FC<{
  session: AttendanceSession;
  roster: RosterStudent[];
  sessionRecords: AttendanceRecord[];
  marks: Record<string, AttendanceStatus>;
  correctionReasons: Record<string, string>;
  liveCounts: { present: number; late: number; absent: number; leave: number; unmarked: number };
  rollStripEntries: RollStripEntry[];
  recentMarkedEmail: string | null;
  highlightedEmail: string | null;
  canEditDraft: boolean;
  isMonitor: boolean;
  busy: boolean;
  onMarkChange: (email: string, status: AttendanceStatus) => void;
  onCorrectionReasonChange: (email: string, reason: string) => void;
  onMarkAllPresent: () => void;
  onSaveLocalDraft: () => void;
  onSaveMonitorDraft: () => void;
  onOpenSubmitConfirm: () => void;
  onSelectStripStudent: (email: string) => void;
}> = ({
  session,
  roster,
  sessionRecords,
  marks,
  correctionReasons,
  liveCounts,
  rollStripEntries,
  recentMarkedEmail,
  highlightedEmail,
  canEditDraft,
  isMonitor,
  busy,
  onMarkChange,
  onCorrectionReasonChange,
  onMarkAllPresent,
  onSaveLocalDraft,
  onSaveMonitorDraft,
  onOpenSubmitConfirm,
  onSelectStripStudent,
}) => {
  const { t } = useLanguage();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<FilterStatus>('all');

  const filteredRoster = useMemo(() => {
    const q = search.trim().toLowerCase();
    return roster.filter((st) => {
      const em = st.studentEmail.toLowerCase();
      const curStatus = marks[em] ?? 'unmarked';
      if (statusFilter !== 'all' && curStatus !== statusFilter) return false;
      if (!q) return true;
      return (
        st.studentName.toLowerCase().includes(q) ||
        st.studentCode.toLowerCase().includes(q) ||
        em.includes(q)
      );
    });
  }, [marks, roster, search, statusFilter]);

  const statusMeta: Record<
    AttendanceStatus,
    { active: string; icon: React.ReactNode; short: string; full: string }
  > = {
    present: {
      active: 'bg-present text-white border-present rc-shadow-card',
      icon: <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />,
      short: t.statusShort.present,
      full: t.status.present,
    },
    late: {
      active: 'bg-late text-white border-late rc-shadow-card',
      icon: <Clock className="w-4 h-4 shrink-0" aria-hidden="true" />,
      short: t.statusShort.late,
      full: t.status.late,
    },
    absent: {
      active: 'bg-absent text-white border-absent rc-shadow-card',
      icon: <XCircle className="w-4 h-4 shrink-0" aria-hidden="true" />,
      short: t.statusShort.absent,
      full: t.status.absent,
    },
    leave: {
      active: 'bg-leave text-white border-leave rc-shadow-card',
      icon: <FileText className="w-4 h-4 shrink-0" aria-hidden="true" />,
      short: t.statusShort.leave,
      full: t.status.leave,
    },
  };

  return (
    <BentoCard className="p-4 sm:p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-muted" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t.attendance.searchStudentPlaceholder}
            className="w-full min-h-[44px] pl-10 pr-4 rounded-full border border-line-strong bg-surface text-ink text-[15px] placeholder:text-ink-muted/70"
          />
        </div>
        {canEditDraft && (
          <Button variant="secondary" size="sm" onClick={onMarkAllPresent} className="rounded-full">
            <CheckCheck className="w-4 h-4" />
            <span>{t.attendance.markAllPresent}</span>
          </Button>
        )}
      </div>

      {/* Status Filter Pills */}
      {roster.length > 0 && (
        <SegmentedControl<FilterStatus>
          ariaLabel={t.common.filter}
          value={statusFilter}
          onChange={setStatusFilter}
          options={[
            { value: 'all', label: t.attendance.filterAll, count: roster.length },
            { value: 'unmarked', label: t.status.unmarked, count: liveCounts.unmarked },
            { value: 'present', label: t.status.present, count: liveCounts.present },
            { value: 'late', label: t.status.late, count: liveCounts.late },
            { value: 'absent', label: t.status.absent, count: liveCounts.absent },
            { value: 'leave', label: t.status.leave, count: liveCounts.leave },
          ]}
        />
      )}

      {roster.length === 0 ? (
        <EmptyState
          icon={<Users className="w-6 h-6" />}
          title={t.attendance.noEnrolledStudentsTitle}
          description={t.attendance.noEnrolledStudentsDesc}
        />
      ) : filteredRoster.length === 0 ? (
        <EmptyState
          icon={<Search className="w-6 h-6" />}
          title={t.attendance.noMatchingStudents}
          description={t.attendance.noMatchingStudentsDesc}
          action={
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setSearch('');
                setStatusFilter('all');
              }}
            >
              {t.common.clearFilters}
            </Button>
          }
        />
      ) : (
        <div className="space-y-2.5">
          {filteredRoster.map((st) => {
            const em = st.studentEmail.toLowerCase();
            const existing = sessionRecords.find((r) => r.studentEmail.toLowerCase() === em);
            const currentStatus = marks[em];
            const isHighlighted = highlightedEmail === em;
            const needsCorrectionReason =
              session.status === 'submitted' &&
              existing &&
              currentStatus &&
              existing.status !== currentStatus;

            return (
              <div
                key={em}
                id={`roll-row-${encodeURIComponent(em)}`}
                className={`p-3.5 sm:p-4 rounded-[16px] border transition-all duration-200 space-y-3 ${
                  isHighlighted
                    ? 'border-violet bg-violet-soft/60 ring-2 ring-violet/35'
                    : 'border-line bg-surface hover:border-line-strong'
                }`}
              >
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-bold text-[16px] text-ink leading-snug">
                      {st.studentName}{' '}
                      {st.studentCode && (
                        <span className="text-[13px] font-medium text-ink-muted tabular-nums">
                          ({st.studentCode})
                        </span>
                      )}
                    </p>
                    <p className="text-[13px] text-ink-muted truncate tabular-nums">
                      {existing?.method === 'qr'
                        ? `${t.attendance.checkedInViaQr} · ${existing.checkedInAt || ''}`
                        : st.studentEmail}
                    </p>
                  </div>

                  {/* Tactile 44px+ Segmented P / L / A / Leave Buttons */}
                  <div
                    className="grid grid-cols-4 gap-1.5 shrink-0"
                    role="group"
                    aria-label={`${st.studentName} ${t.nav.attendance}`}
                  >
                    {(['present', 'late', 'absent', 'leave'] as AttendanceStatus[]).map((stVal) => {
                      const active = currentStatus === stVal;
                      const meta = statusMeta[stVal];
                      return (
                        <button
                          key={stVal}
                          type="button"
                          disabled={!canEditDraft}
                          onClick={() => onMarkChange(em, stVal)}
                          aria-pressed={active}
                          aria-label={`${st.studentName}: ${meta.full}`}
                          className={`min-h-[44px] px-2.5 sm:px-3 py-2 rounded-[12px] border text-[13px] sm:text-[14px] font-bold inline-flex items-center justify-center gap-1.5 transition-all duration-150 cursor-pointer disabled:opacity-60 active:scale-[0.95] ${
                            active
                              ? meta.active
                              : 'bg-surface-subtle/60 border-line-strong text-ink hover:bg-surface-subtle'
                          }`}
                        >
                          {meta.icon}
                          <span className="sm:hidden">{meta.short}</span>
                          <span className="hidden sm:inline">{meta.full}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {needsCorrectionReason && (
                  <Input
                    label={t.attendance.correctionRequired}
                    required
                    placeholder={t.attendance.correctionPlaceholder}
                    value={correctionReasons[em] ?? ''}
                    onChange={(e) => onCorrectionReasonChange(em, e.target.value)}
                  />
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Floating Frosted-Glass Sticky Bottom Bar with Live RollStrip & Submit Actions */}
      {canEditDraft && roster.length > 0 && (
        <div className="sticky bottom-[84px] lg:bottom-4 z-20 p-4 rounded-[20px] rc-glass-bar text-bar-ink border rc-shadow-float space-y-3">
          <RollStrip
            entries={rollStripEntries}
            compact
            inverted
            recentId={recentMarkedEmail}
            onSelectEntry={onSelectStripStudent}
          />
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] sm:text-[14px] font-semibold tabular-nums">
              <span className="text-lime">
                {t.status.present}: {liveCounts.present}
              </span>
              <span className="text-bar-ink">
                {t.status.late}: {liveCounts.late}
              </span>
              <span className="text-bar-ink">
                {t.status.absent}: {liveCounts.absent}
              </span>
              <span className="text-bar-muted">
                {t.status.leave}: {liveCounts.leave}
              </span>
              {liveCounts.unmarked > 0 && (
                <span className="text-bar-muted">
                  {t.status.unmarked}: {liveCounts.unmarked}
                </span>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" size="sm" onClick={onSaveLocalDraft} disabled={busy}>
                <Save className="w-4 h-4" />
                <span>{t.attendance.saveLocalDraft}</span>
              </Button>
              {isMonitor ? (
                <Button variant="primary" size="sm" disabled={busy} onClick={onSaveMonitorDraft}>
                  {t.attendance.saveDraft}
                </Button>
              ) : (
                <Button variant="lime" size="sm" disabled={busy} onClick={onOpenSubmitConfirm}>
                  {session.status === 'submitted'
                    ? t.attendance.saveAuditedCorrections
                    : t.attendance.confirmAndSubmit}
                </Button>
              )}
            </div>
          </div>
        </div>
      )}
    </BentoCard>
  );
};
