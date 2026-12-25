import React from 'react';
import {
  AlertTriangle,
  Calendar,
  CalendarClock,
  CheckCircle2,
  FileCheck2,
  QrCode,
  TrendingDown,
} from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import type { NavTab, TimetableEntry } from '../../types/models';
import {
  BentoCard,
  Button,
  EmptyState,
  RingGauge,
  StatusBadge,
} from '../ui/DesignSystem';

export interface SubjectRateRow {
  classId: string;
  subjectName: string;
  className: string;
  attended: number;
  countable: number;
  leave: number;
  rate: number | null;
}

export interface StudentOverallSummary {
  present: number;
  late: number;
  absent: number;
  leave: number;
  countable: number;
  rate: number | null;
}

export const StudentDashboard: React.FC<{
  threshold: number;
  studentOverall: StudentOverallSummary;
  studentNextClass: TimetableEntry | null;
  studentSubjectRates: SubjectRateRow[];
  onNavigate: (tab: NavTab, sessionId?: string) => void;
}> = ({ threshold, studentOverall, studentNextClass, studentSubjectRates, onNavigate }) => {
  const { t } = useLanguage();

  const renderMissBuffer = (attended: number, countable: number) => {
    if (countable < 3 || threshold <= 0 || threshold >= 100) return null;
    const canMiss = Math.floor((100 * attended - threshold * countable) / threshold);
    if (canMiss > 0) {
      const label =
        canMiss === 1
          ? t.dashboard.canMissOne
          : t.dashboard.canMissMany.replace('{n}', String(canMiss));
      return (
        <p className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-present-ink">
          <CheckCircle2 className="w-4 h-4 shrink-0 text-present" aria-hidden="true" />
          <span>{label}</span>
        </p>
      );
    }
    if (canMiss === 0) {
      return (
        <p className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-late-ink">
          <AlertTriangle className="w-4 h-4 shrink-0 text-late" aria-hidden="true" />
          <span>{t.dashboard.canMissZero.replace('{threshold}', String(threshold))}</span>
        </p>
      );
    }
    const needed = Math.ceil((threshold * countable - 100 * attended) / (100 - threshold));
    const recoverLabel =
      needed === 1
        ? t.dashboard.recoverOne.replace('{threshold}', String(threshold))
        : t.dashboard.recoverMany
            .replace('{threshold}', String(threshold))
            .replace('{n}', String(needed));
    return (
      <p className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-absent-ink">
        <TrendingDown className="w-4 h-4 shrink-0 text-absent" aria-hidden="true" />
        <span>{recoverLabel}</span>
      </p>
    );
  };

  return (
    <>
      <div className="grid lg:grid-cols-12 gap-5 items-stretch">
        {/* Hero Scan Tile */}
        <BentoCard
          variant="hero"
          className="lg:col-span-7 p-6 flex flex-col justify-between gap-5 rc-bg-grid rc-hero-glow"
        >
          <div className="space-y-2.5">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-violet-soft border border-violet/25 text-violet-ink text-[13px] font-bold">
              <QrCode className="w-4 h-4" aria-hidden="true" />
              <span>{t.nav.checkin}</span>
            </div>
            <h2 className="font-display text-[26px] sm:text-[30px] font-extrabold text-ink leading-tight">
              {t.dashboard.scanToCheckIn}
            </h2>
            <p className="text-[15px] text-ink-muted max-w-xl leading-relaxed">
              {t.dashboard.studentScanDesc}
            </p>
          </div>

          <div className="space-y-3">
            <div className="flex flex-col sm:flex-row gap-2.5">
              <Button
                size="lg"
                onClick={() => onNavigate('checkin')}
                className="min-h-[54px] sm:flex-1 text-[16px]"
              >
                <QrCode className="w-5 h-5" />
                <span>{t.dashboard.scanToCheckIn}</span>
              </Button>
              <Button
                variant="secondary"
                size="lg"
                onClick={() => onNavigate('leave')}
                className="min-h-[54px]"
              >
                <FileCheck2 className="w-4 h-4" />
                <span>{t.leave.newRequest}</span>
              </Button>
            </div>

            <div className="p-3.5 rounded-[14px] bg-surface border border-line flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <CalendarClock className="w-5 h-5 text-violet shrink-0" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="text-[13px] font-semibold text-ink-muted">
                    {t.dashboard.upcomingClassToday}
                  </p>
                  {studentNextClass ? (
                    <p className="text-[14px] font-bold text-ink truncate tabular-nums">
                      {studentNextClass.className} · {studentNextClass.startTime}–{studentNextClass.endTime} ·{' '}
                      {t.common.room} {studentNextClass.roomCode}
                    </p>
                  ) : (
                    <p className="text-[14px] font-medium text-ink-muted">{t.dashboard.noUpcomingToday}</p>
                  )}
                </div>
              </div>
              <Button variant="ghost" size="sm" onClick={() => onNavigate('timetable')}>
                <Calendar className="w-4 h-4" />
                <span>{t.dashboard.viewTimetable}</span>
              </Button>
            </div>
          </div>
        </BentoCard>

        {/* Overall Attendance Ring Tile */}
        <BentoCard className="lg:col-span-5 p-6 flex flex-col justify-between gap-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="font-display text-[19px] font-bold text-ink">
                {t.dashboard.studentOverallRingTitle}
              </h2>
              <p className="text-[13px] text-ink-muted tabular-nums">
                {t.checkin.requiredThreshold}: {threshold}%
              </p>
            </div>
            {studentOverall.rate !== null && (
              <StatusBadge
                status={studentOverall.rate >= threshold ? 'present' : 'absent'}
                label={
                  studentOverall.rate >= threshold
                    ? t.dashboard.onTrackBadge
                    : t.dashboard.belowThresholdBadge
                }
              />
            )}
          </div>

          <div className="flex flex-col sm:flex-row items-center gap-5 py-1">
            <RingGauge
              value={studentOverall.rate}
              size={126}
              strokeWidth={11}
              tone={
                studentOverall.rate === null
                  ? 'violet'
                  : studentOverall.rate < threshold
                    ? 'absent'
                    : 'present'
              }
              sublabel={`${studentOverall.present + studentOverall.late}/${studentOverall.countable}`}
            />
            <div className="grid grid-cols-2 gap-2.5 w-full flex-1">
              <div className="p-3 rounded-[12px] bg-present-soft/70 border border-present/20">
                <span className="block text-[12px] font-semibold text-present-ink">{t.status.present}</span>
                <span className="font-display text-[22px] font-extrabold text-present-ink tabular-nums">
                  {studentOverall.present}
                </span>
              </div>
              <div className="p-3 rounded-[12px] bg-late-soft/70 border border-late/20">
                <span className="block text-[12px] font-semibold text-late-ink">{t.status.late}</span>
                <span className="font-display text-[22px] font-extrabold text-late-ink tabular-nums">
                  {studentOverall.late}
                </span>
              </div>
              <div className="p-3 rounded-[12px] bg-absent-soft/70 border border-absent/20">
                <span className="block text-[12px] font-semibold text-absent-ink">{t.status.absent}</span>
                <span className="font-display text-[22px] font-extrabold text-absent-ink tabular-nums">
                  {studentOverall.absent}
                </span>
              </div>
              <div className="p-3 rounded-[12px] bg-leave-soft/70 border border-leave/20">
                <span className="block text-[12px] font-semibold text-leave-ink">{t.status.leave}</span>
                <span className="font-display text-[22px] font-extrabold text-leave-ink tabular-nums">
                  {studentOverall.leave}
                </span>
              </div>
            </div>
          </div>
        </BentoCard>
      </div>

      {/* Attendance Per Subject + Miss Buffer Bento Grid */}
      <BentoCard className="p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-[20px] font-bold text-ink">
            {t.dashboard.attendanceBySubject}
          </h2>
          <span className="text-[14px] font-semibold text-ink-muted tabular-nums">
            {t.checkin.requiredThreshold}: {threshold}%
          </span>
        </div>

        {studentSubjectRates.length === 0 ? (
          <EmptyState
            title={t.dashboard.noSubjectsTitle}
            description={t.dashboard.noSubjectsDesc}
            action={
              <Button variant="secondary" onClick={() => onNavigate('checkin')}>
                <QrCode className="w-4 h-4" />
                <span>{t.dashboard.scanToCheckIn}</span>
              </Button>
            }
          />
        ) : (
          <div className="grid md:grid-cols-2 gap-4">
            {studentSubjectRates.map((s) => {
              const isBelow = s.rate !== null && s.rate < threshold;
              return (
                <div
                  key={s.classId}
                  className="p-4 rounded-[16px] border border-line bg-surface-subtle/70 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-display font-bold text-[17px] text-ink leading-snug">
                        {s.subjectName}
                      </p>
                      {s.className !== s.subjectName && (
                        <p className="text-[13px] text-ink-muted">{s.className}</p>
                      )}
                    </div>
                    <div className="text-right tabular-nums shrink-0">
                      <span
                        className={`font-display text-[22px] font-extrabold ${
                          s.rate === null
                            ? 'text-ink-muted'
                            : isBelow
                              ? 'text-absent-ink'
                              : 'text-present-ink'
                        }`}
                      >
                        {s.rate !== null ? `${s.rate}%` : '—'}
                      </span>
                      <span className="block text-[13px] text-ink-muted">
                        {s.attended}/{s.countable}
                      </span>
                    </div>
                  </div>

                  <div className="h-2.5 rounded-full bg-surface border border-line overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        s.rate === null ? 'bg-unmarked' : isBelow ? 'bg-absent' : 'bg-present'
                      }`}
                      style={{ width: `${s.rate ?? 0}%` }}
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    {renderMissBuffer(s.attended, s.countable)}
                    {s.leave > 0 && (
                      <span className="text-[13px] font-medium text-leave-ink tabular-nums">
                        {s.leave} {t.dashboard.approvedLeaveNote}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </BentoCard>
    </>
  );
};
