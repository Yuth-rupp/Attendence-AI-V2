import React from 'react';
import {
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Clock,
  DoorOpen,
  Play,
  TrendingDown,
} from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import type {
  AttendanceRecord,
  AttendanceSession,
  NavTab,
  TimetableEntry,
  UserRole,
} from '../../types/models';
import {
  AvatarChip,
  BentoCard,
  Button,
  EmptyState,
  RingGauge,
  RollStrip,
  type RollStripEntry,
  SparklineBar,
  StatusBadge,
} from '../ui/DesignSystem';
import { AttendanceTrendChart } from './AttendanceTrendChart';

export interface FocusClassState {
  slot: TimetableEntry | null;
  session: AttendanceSession | null;
  timingLabel: string;
  isLive: boolean;
}

export interface TodaySummaryState {
  present: number;
  late: number;
  absent: number;
  leave: number;
  countable: number;
  total: number;
  rate: number | null;
}

export interface ClassTrendRow {
  classId: string;
  className: string;
  present: number;
  late: number;
  absent: number;
  leave: number;
  attended: number;
  countable: number;
  rate: number;
}

export interface BelowThresholdRow {
  email: string;
  name: string;
  code: string;
  attended: number;
  countable: number;
  rate: number;
}

export const LecturerDashboard: React.FC<{
  role: UserRole;
  today: string;
  threshold: number;
  busyId: string | null;
  focusClass: FocusClassState | null;
  todaySummary: TodaySummaryState;
  unsubmittedSessions: AttendanceSession[];
  otherTodaySlots: TimetableEntry[];
  sessions: AttendanceSession[];
  records: AttendanceRecord[];
  classTrends: ClassTrendRow[];
  belowThresholdStudents: BelowThresholdRow[];
  buildRollStrip: (classId: string, existing: AttendanceSession | null) => RollStripEntry[];
  onStartFromTimetable: (slot: TimetableEntry) => void;
  onNavigate: (tab: NavTab, sessionId?: string) => void;
}> = ({
  role,
  today,
  threshold,
  busyId,
  focusClass,
  todaySummary,
  unsubmittedSessions,
  otherTodaySlots,
  sessions,
  records,
  classTrends,
  belowThresholdStudents,
  buildRollStrip,
  onStartFromTimetable,
  onNavigate,
}) => {
  const { t } = useLanguage();

  return (
    <>
      {/* Top 12-Col Bento Row: Hero Live/Next Class (8 cols) + Quick Pulse Ring (4 cols) */}
      <div className="grid lg:grid-cols-12 gap-5 items-stretch">
        <div className="lg:col-span-8 flex flex-col">
          {focusClass ? (
            <BentoCard
              variant={focusClass.isLive ? 'live' : 'hero'}
              className="p-6 flex-1 flex flex-col justify-between gap-5 rc-hero-glow"
            >
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                <div className="space-y-2 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[13px] font-bold uppercase tracking-wide text-ink-muted">
                      {focusClass.timingLabel}
                    </span>
                    {focusClass.session && (
                      <StatusBadge
                        status={focusClass.isLive ? 'live' : focusClass.session.status}
                      />
                    )}
                  </div>
                  <h2 className="font-display text-[26px] sm:text-[30px] font-extrabold text-ink leading-tight">
                    {focusClass.slot ? focusClass.slot.className : focusClass.session?.className}
                  </h2>
                  <p className="text-[15px] text-ink-muted">
                    {focusClass.slot ? focusClass.slot.subjectName : focusClass.session?.subjectName}
                  </p>
                  <div className="flex flex-wrap items-center gap-2 pt-1 text-[14px] font-semibold text-ink tabular-nums">
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-surface border border-line">
                      <Clock className="w-3.5 h-3.5 text-violet" aria-hidden="true" />
                      {focusClass.slot
                        ? `${focusClass.slot.startTime} – ${focusClass.slot.endTime}`
                        : `${focusClass.session?.startTime} – ${focusClass.session?.endTime}`}
                    </span>
                    {(focusClass.slot?.roomCode || focusClass.session?.roomCode) && (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-surface border border-line">
                        <DoorOpen className="w-3.5 h-3.5 text-violet" aria-hidden="true" />
                        {t.common.room} {focusClass.slot?.roomCode || focusClass.session?.roomCode}
                      </span>
                    )}
                  </div>
                </div>

                <Button
                  variant={focusClass.isLive ? 'lime' : 'primary'}
                  size="lg"
                  disabled={focusClass.slot ? busyId === focusClass.slot.id : false}
                  onClick={() => {
                    if (focusClass.session) {
                      onNavigate('attendance', focusClass.session.id);
                    } else if (focusClass.slot) {
                      onStartFromTimetable(focusClass.slot);
                    }
                  }}
                  className="min-h-[54px] w-full sm:w-auto text-[16px] px-7 shrink-0"
                >
                  <Play className="w-5 h-5" />
                  <span>
                    {focusClass.session
                      ? t.dashboard.resumeAttendance
                      : t.dashboard.takeAttendance}
                  </span>
                </Button>
              </div>

              <div className="pt-4 border-t border-line">
                <RollStrip
                  entries={buildRollStrip(
                    focusClass.slot ? focusClass.slot.classId : focusClass.session!.classId,
                    focusClass.session
                  )}
                  showLegend
                />
              </div>
            </BentoCard>
          ) : (
            <BentoCard variant="hero" className="p-6 flex-1 flex items-center justify-center rc-hero-glow">
              <EmptyState
                icon={<CalendarClock className="w-6 h-6" />}
                title={t.dashboard.noClassesTodayTitle}
                description={t.dashboard.noClassesTodayDesc}
                action={
                  <Button size="lg" onClick={() => onNavigate('attendance')}>
                    <Play className="w-5 h-5" />
                    <span>{t.dashboard.startAdHoc}</span>
                  </Button>
                }
              />
            </BentoCard>
          )}
        </div>

        {/* Quick Pulse Bento Tile */}
        <BentoCard className="lg:col-span-4 p-5 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-[18px] font-bold text-ink">
                {t.dashboard.quickPulseTitle}
              </h2>
              <p className="text-[13px] text-ink-muted tabular-nums">
                {todaySummary.total} {t.dashboard.recordsToday}
              </p>
            </div>
            {unsubmittedSessions.length > 0 && (
              <button
                type="button"
                onClick={() => onNavigate('attendance', unsubmittedSessions[0].id)}
                className="min-h-[34px] px-2.5 py-1 rounded-full bg-late-soft border border-late/35 text-late-ink text-[12px] font-bold inline-flex items-center gap-1 cursor-pointer hover:brightness-95"
              >
                <Clock className="w-3.5 h-3.5 text-late" />
                <span className="tabular-nums">{unsubmittedSessions.length} {t.status.draft}</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-4">
            <RingGauge
              value={todaySummary.rate}
              size={104}
              strokeWidth={10}
              tone={
                todaySummary.rate === null
                  ? 'violet'
                  : todaySummary.rate < threshold
                    ? 'late'
                    : 'present'
              }
            />
            <div className="grid grid-cols-2 gap-2 flex-1">
              <div className="p-2.5 rounded-[12px] bg-surface-subtle border border-line">
                <span className="block text-[12px] font-semibold text-ink-muted">{t.status.present}</span>
                <span className="font-display text-[20px] font-extrabold text-present-ink tabular-nums">
                  {todaySummary.present}
                </span>
              </div>
              <div className="p-2.5 rounded-[12px] bg-surface-subtle border border-line">
                <span className="block text-[12px] font-semibold text-ink-muted">{t.status.late}</span>
                <span className="font-display text-[20px] font-extrabold text-late-ink tabular-nums">
                  {todaySummary.late}
                </span>
              </div>
              <div className="p-2.5 rounded-[12px] bg-surface-subtle border border-line">
                <span className="block text-[12px] font-semibold text-ink-muted">{t.status.absent}</span>
                <span className="font-display text-[20px] font-extrabold text-absent-ink tabular-nums">
                  {todaySummary.absent}
                </span>
              </div>
              <div className="p-2.5 rounded-[12px] bg-surface-subtle border border-line">
                <span className="block text-[12px] font-semibold text-ink-muted">{t.status.leave}</span>
                <span className="font-display text-[20px] font-extrabold text-leave-ink tabular-nums">
                  {todaySummary.leave}
                </span>
              </div>
            </div>
          </div>
        </BentoCard>
      </div>

      {/* Unsubmitted Sessions Reminder Strip */}
      {unsubmittedSessions.length > 0 && (
        <BentoCard className="p-5 border-late/40 bg-late-soft space-y-3">
          <div className="flex items-center gap-2 text-late-ink">
            <Clock className="w-5 h-5 shrink-0 text-late" />
            <h2 className="font-display text-[18px] font-bold">
              {t.dashboard.unsubmittedReminders} ({unsubmittedSessions.length})
            </h2>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {unsubmittedSessions.slice(0, 6).map((s) => (
              <div
                key={s.id}
                className="p-3.5 rounded-[14px] bg-surface border border-line flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <p className="font-bold text-[15px] text-ink truncate">{s.className}</p>
                  <p className="text-[13px] text-ink-muted tabular-nums">
                    {s.date} · {s.startTime}
                  </p>
                </div>
                <Button size="sm" onClick={() => onNavigate('attendance', s.id)}>
                  {t.dashboard.openSession}
                </Button>
              </div>
            ))}
          </div>
        </BentoCard>
      )}

      {/* Other Scheduled Classes Today */}
      {otherTodaySlots.length > 0 && (
        <BentoCard className="p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <CalendarClock className="w-5 h-5 text-violet" />
              <h2 className="font-display text-[18px] font-bold text-ink">
                {t.dashboard.otherClassesToday}
              </h2>
            </div>
            <Button variant="secondary" size="sm" onClick={() => onNavigate('timetable')}>
              {t.dashboard.viewTimetable}
            </Button>
          </div>

          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
            {otherTodaySlots.map((slot) => {
              const existing =
                sessions.find(
                  (s) => s.classId === slot.classId && s.date === today && s.startTime === slot.startTime
                ) ?? null;
              const isLive = existing?.status === 'open';
              const stripEntries = buildRollStrip(slot.classId, existing);

              return (
                <BentoCard
                  key={slot.id}
                  variant={isLive ? 'live' : 'default'}
                  interactive
                  className="p-4 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`text-[14px] font-bold tabular-nums ${
                          isLive ? 'text-ink' : 'text-violet-ink'
                        }`}
                      >
                        {slot.startTime} – {slot.endTime}
                      </span>
                      {existing ? (
                        <StatusBadge status={isLive ? 'live' : existing.status} />
                      ) : (
                        <span className="text-[13px] font-medium text-ink-muted">
                          {t.common.room} {slot.roomCode}
                        </span>
                      )}
                    </div>
                    <div>
                      <p className="font-display font-bold text-[17px] text-ink">{slot.className}</p>
                      <p className="text-[14px] text-ink-muted">{slot.subjectName}</p>
                    </div>
                    <RollStrip entries={stripEntries} compact />
                  </div>
                  <Button
                    variant={isLive ? 'lime' : 'primary'}
                    size="sm"
                    disabled={busyId === slot.id}
                    onClick={() => onStartFromTimetable(slot)}
                    className="w-full"
                  >
                    <Play className="w-4 h-4" />
                    <span>{existing ? t.dashboard.resumeAttendance : t.dashboard.takeAttendance}</span>
                  </Button>
                </BentoCard>
              );
            })}
          </div>
        </BentoCard>
      )}

      {/* 7-Session Stacked Attendance Trend Chart */}
      <AttendanceTrendChart sessions={sessions} records={records} maxBars={7} />

      {/* Lower 12-Col Bento Analytics Row */}
      <div className="grid lg:grid-cols-12 gap-5">
        <BentoCard className="lg:col-span-7 p-5 space-y-4">
          <h3 className="font-display text-[18px] font-bold text-ink">{t.dashboard.classTrends}</h3>
          {classTrends.length === 0 ? (
            <EmptyState
              title={t.dashboard.noClassHistoryTitle}
              description={t.dashboard.noClassHistoryDesc}
            />
          ) : (
            <div className="space-y-4">
              {classTrends.map((ct) => (
                <div key={ct.classId} className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-[15px]">
                    <span className="font-semibold text-ink truncate">{ct.className}</span>
                    <span
                      className={`font-bold tabular-nums shrink-0 ${
                        ct.rate < threshold ? 'text-absent-ink' : 'text-ink'
                      }`}
                    >
                      {ct.rate}% ({ct.attended}/{ct.countable})
                    </span>
                  </div>
                  <SparklineBar
                    present={ct.present}
                    late={ct.late}
                    absent={ct.absent}
                    leave={ct.leave}
                    height={10}
                  />
                </div>
              ))}
            </div>
          )}
        </BentoCard>

        <BentoCard className="lg:col-span-5 p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <TrendingDown className="w-5 h-5 text-absent shrink-0" />
              <h3 className="font-display text-[18px] font-bold text-ink truncate">
                {t.dashboard.belowThreshold} (&lt; {threshold}%)
              </h3>
            </div>
            {role !== 'class_monitor' && (
              <Button variant="ghost" size="sm" onClick={() => onNavigate('students')}>
                <span>{t.nav.students}</span>
                <ArrowRight className="w-4 h-4" />
              </Button>
            )}
          </div>
          {belowThresholdStudents.length === 0 ? (
            <div className="p-6 text-center space-y-2">
              <CheckCircle2 className="w-8 h-8 mx-auto text-present" />
              <p className="text-[15px] font-semibold text-ink">
                {t.dashboard.allStudentsHealthy.replace('{threshold}', String(threshold))}
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {belowThresholdStudents.slice(0, 8).map((st) => (
                <div
                  key={st.email}
                  className="p-3.5 rounded-[14px] border border-absent/30 bg-absent-soft flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <AvatarChip name={st.name} seed={st.email} size="sm" />
                    <div className="min-w-0">
                      <p className="font-bold text-[15px] text-ink truncate">{st.name}</p>
                      <p className="text-[13px] text-ink-muted tabular-nums truncate">
                        {st.code || st.email} · {st.attended}/{st.countable}
                      </p>
                    </div>
                  </div>
                  <span className="font-display text-[19px] font-extrabold text-absent-ink tabular-nums shrink-0">
                    {st.rate}%
                  </span>
                </div>
              ))}
            </div>
          )}
        </BentoCard>
      </div>
    </>
  );
};
