import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  CalendarClock,
  CheckCircle2,
  Clock,
  FileCheck2,
  Play,
  QrCode,
  TrendingDown,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { useLanguage } from '../contexts/LanguageContext';
import { serverTimestamp } from 'firebase/firestore';
import { createSimpleDoc } from '../lib/firestoreService';
import type { AttendanceSession, NavTab, TimetableEntry } from '../types/models';
import {
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  LoadingSkeleton,
  Modal,
  RollStrip,
  type RollStripEntry,
  StatusBadge,
  Textarea,
} from '../components/ui/DesignSystem';

interface SubjectRateRow {
  classId: string;
  subjectName: string;
  className: string;
  attended: number;
  countable: number;
  leave: number;
  rate: number | null;
}

export const DashboardView: React.FC<{
  onNavigate: (tab: NavTab, sessionId?: string) => void;
}> = ({ onNavigate }) => {
  const { profile, isDemoMode } = useAuth();
  const { data, loading, error, refresh, mutateDemo, serverTime } = useData();
  const { t } = useLanguage();

  const [busyId, setBusyId] = useState<string | null>(null);
  const [holidaySlot, setHolidaySlot] = useState<TimetableEntry | null>(null);
  const [holidayReason, setHolidayReason] = useState('');
  const [dashError, setDashError] = useState<string | null>(null);

  const today = serverTime.date;
  const threshold = data.settings.lowAttendanceThreshold;
  const todayHoliday = useMemo(() => data.holidays.find((h) => h.date === today), [data.holidays, today]);

  const todayRecords = useMemo(() => data.records.filter((r) => r.date === today), [data.records, today]);
  const todaySummary = useMemo(() => {
    const present = todayRecords.filter((r) => r.status === 'present').length;
    const late = todayRecords.filter((r) => r.status === 'late').length;
    const absent = todayRecords.filter((r) => r.status === 'absent').length;
    const leave = todayRecords.filter((r) => r.status === 'leave').length;
    const countable = present + late + absent;
    const total = todayRecords.length;
    const rate = countable === 0 ? null : Math.round(((present + late) / countable) * 100);
    return { present, late, absent, leave, countable, total, rate };
  }, [todayRecords]);

  // Today's classes from weekly timetable
  const todaySchedule = useMemo(
    () =>
      data.timetableEntries
        .filter((e) => !e.archived && e.dayOfWeek === serverTime.dayOfWeek)
        .sort((a, b) => a.startTime.localeCompare(b.startTime)),
    [data.timetableEntries, serverTime.dayOfWeek]
  );

  // Determine the single primary focus class (current or next) for lecturers/staff
  const focusClass = useMemo<{
    slot: TimetableEntry | null;
    session: AttendanceSession | null;
    timingLabel: string;
    isLive: boolean;
  } | null>(() => {
    // 1. Live session today matching a timetable slot
    for (const slot of todaySchedule) {
      const sess = data.sessions.find(
        (s) => s.classId === slot.classId && s.date === today && s.startTime === slot.startTime
      );
      if (sess?.status === 'open') {
        return { slot, session: sess, timingLabel: t.dashboard.currentClass, isLive: true };
      }
    }

    // 2. Any ad-hoc live session opened today
    const adHocLive = data.sessions.find((s) => s.date === today && s.status === 'open');
    if (adHocLive) {
      return { slot: null, session: adHocLive, timingLabel: t.dashboard.currentClass, isLive: true };
    }

    // 3. Timetable slot currently in progress
    const currentSlot = todaySchedule.find(
      (slot) => slot.startTime <= serverTime.hm && serverTime.hm <= slot.endTime
    );
    if (currentSlot) {
      const sess =
        data.sessions.find(
          (s) => s.classId === currentSlot.classId && s.date === today && s.startTime === currentSlot.startTime
        ) ?? null;
      return {
        slot: currentSlot,
        session: sess,
        timingLabel: t.dashboard.currentClass,
        isLive: sess?.status === 'open',
      };
    }

    // 4. Next upcoming timetable slot today
    const nextSlot = todaySchedule.find((slot) => slot.startTime > serverTime.hm);
    if (nextSlot) {
      const sess =
        data.sessions.find(
          (s) => s.classId === nextSlot.classId && s.date === today && s.startTime === nextSlot.startTime
        ) ?? null;
      return {
        slot: nextSlot,
        session: sess,
        timingLabel: t.dashboard.nextClass,
        isLive: sess?.status === 'open',
      };
    }

    // 5. Most recent timetable slot earlier today
    if (todaySchedule.length > 0) {
      const lastSlot = todaySchedule[todaySchedule.length - 1];
      const sess =
        data.sessions.find(
          (s) => s.classId === lastSlot.classId && s.date === today && s.startTime === lastSlot.startTime
        ) ?? null;
      return {
        slot: lastSlot,
        session: sess,
        timingLabel: t.dashboard.todayFocusClass,
        isLive: sess?.status === 'open',
      };
    }

    return null;
  }, [
    data.sessions,
    serverTime.hm,
    t.dashboard.currentClass,
    t.dashboard.nextClass,
    t.dashboard.todayFocusClass,
    today,
    todaySchedule,
  ]);

  const otherTodaySlots = useMemo(
    () => todaySchedule.filter((slot) => slot.id !== focusClass?.slot?.id),
    [focusClass?.slot?.id, todaySchedule]
  );

  // Unsubmitted sessions reminder (draft or open)
  const unsubmittedSessions = useMemo(
    () => data.sessions.filter((s) => s.status === 'draft' || s.status === 'open'),
    [data.sessions]
  );

  // Attendance trend by class (excluding approved leave from denominator)
  const classTrends = useMemo(() => {
    const map = new Map<string, { classId: string; className: string; attended: number; countable: number }>();
    for (const r of data.records) {
      const cur = map.get(r.classId) ?? { classId: r.classId, className: r.className, attended: 0, countable: 0 };
      if (r.status !== 'leave') cur.countable++;
      if (r.status === 'present' || r.status === 'late') cur.attended++;
      map.set(r.classId, cur);
    }
    return Array.from(map.values())
      .filter((item) => item.countable > 0)
      .map((item) => ({
        ...item,
        rate: Math.round((item.attended / item.countable) * 100),
      }))
      .sort((a, b) => a.rate - b.rate);
  }, [data.records]);

  // Students below threshold (excluding approved leave from denominator)
  const belowThresholdStudents = useMemo(() => {
    const map = new Map<
      string,
      { email: string; name: string; code: string; attended: number; countable: number }
    >();
    for (const r of data.records) {
      const key = r.studentEmail.toLowerCase();
      const cur = map.get(key) ?? {
        email: key,
        name: r.studentName,
        code: r.studentCode,
        attended: 0,
        countable: 0,
      };
      if (r.status !== 'leave') cur.countable++;
      if (r.status === 'present' || r.status === 'late') cur.attended++;
      map.set(key, cur);
    }
    return Array.from(map.values())
      .filter((s) => s.countable > 0)
      .map((s) => ({ ...s, rate: Math.round((s.attended / s.countable) * 100) }))
      .filter((s) => s.rate < threshold)
      .sort((a, b) => a.rate - b.rate);
  }, [data.records, threshold]);

  // Student per-subject rates (excluding approved leave from countable total)
  const studentSubjectRates = useMemo<SubjectRateRow[]>(() => {
    if (profile?.role !== 'student') return [];
    const map = new Map<
      string,
      { classId: string; subjectName: string; className: string; attended: number; countable: number; leave: number }
    >();
    for (const r of data.records) {
      const key = r.classId;
      const cur = map.get(key) ?? {
        classId: r.classId,
        subjectName: r.subjectName || r.className,
        className: r.className,
        attended: 0,
        countable: 0,
        leave: 0,
      };
      if (r.status === 'leave') {
        cur.leave++;
      } else {
        cur.countable++;
        if (r.status === 'present' || r.status === 'late') cur.attended++;
      }
      map.set(key, cur);
    }
    return Array.from(map.values())
      .map((s) => ({
        ...s,
        rate: s.countable === 0 ? null : Math.round((s.attended / s.countable) * 100),
      }))
      .sort((a, b) => (a.rate ?? 101) - (b.rate ?? 101));
  }, [data.records, profile?.role]);

  if (!profile) return null;

  const buildRollStrip = (classId: string, existing: AttendanceSession | null): RollStripEntry[] => {
    const enrolledRoster =
      existing?.roster && existing.roster.length > 0
        ? existing.roster
        : data.enrolments
            .filter((e) => e.classId === classId && e.active)
            .map((e) => ({
              studentEmail: e.studentEmail,
              studentName: e.studentName,
            }));
    const existingRecs = existing ? data.records.filter((r) => r.sessionId === existing.id) : [];
    return enrolledRoster.map((st) => {
      const rec = existingRecs.find((r) => r.studentEmail.toLowerCase() === st.studentEmail.toLowerCase());
      return {
        id: st.studentEmail.toLowerCase(),
        label: st.studentName,
        status: rec?.status ?? 'unmarked',
      };
    });
  };

  const startFromTimetable = async (slot: TimetableEntry, reasonOverride?: string) => {
    setDashError(null);
    const existing = data.sessions.find(
      (s) => s.classId === slot.classId && s.date === today && s.startTime === slot.startTime
    );
    if (existing) {
      onNavigate('attendance', existing.id);
      return;
    }

    if (todayHoliday && !reasonOverride) {
      setHolidaySlot(slot);
      setHolidayReason('');
      return;
    }

    const cls = data.classes.find((c) => c.id === slot.classId);
    if (!cls) {
      setDashError('Class details not found for this timetable slot.');
      return;
    }

    const roster = data.enrolments
      .filter((e) => e.classId === cls.id && e.active)
      .map((e) => ({
        studentUid: e.studentUid,
        studentEmail: e.studentEmail.toLowerCase(),
        studentName: e.studentName,
        studentCode: e.studentCode,
      }));

    setBusyId(slot.id);
    try {
      const status = profile.role === 'class_monitor' ? 'draft' : 'open';
      const payload = {
        classId: cls.id,
        className: cls.name,
        subjectId: cls.subjectId,
        subjectName: cls.subjectName,
        departmentId: cls.departmentId,
        semesterId: cls.semesterId,
        date: today,
        startTime: slot.startTime,
        endTime: slot.endTime,
        roomId: slot.roomId,
        roomCode: slot.roomCode,
        lecturerUid: cls.lecturerUid,
        lecturerName: cls.lecturerName,
        substituteUid: '',
        substituteName: '',
        monitorUid: cls.monitorUid,
        status: status as 'draft' | 'open',
        isMakeup: false,
        holidayReason: reasonOverride ?? '',
        lateThresholdMinutes: Math.round(cls.lateThresholdMinutes),
        roster,
        openedAt: serverTime.iso,
        openedAtMs: serverTime.epochMs,
        ...(status === 'open' && !isDemoMode ? { openedAtTs: serverTimestamp() } : {}),
        version: 1,
      };
      let newId = '';
      if (isDemoMode) {
        newId = `sess-${Date.now()}`;
        mutateDemo((prev) => ({
          ...prev,
          sessions: [{ id: newId, ...payload, createdAt: serverTime.iso, updatedAt: serverTime.iso }, ...prev.sessions],
        }));
      } else {
        newId = await createSimpleDoc(profile, 'sessions', payload, 'ONE_TAP_START_SESSION');
        await refresh();
      }
      setHolidaySlot(null);
      onNavigate('attendance', newId);
    } catch (err) {
      setDashError(err instanceof Error ? err.message : 'Unable to start session.');
    } finally {
      setBusyId(null);
    }
  };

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

  if (loading) return <LoadingSkeleton rows={5} />;

  const kpiCards = (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
      <Card className="p-4 sm:p-5">
        <p className="text-[14px] font-semibold text-ink-muted">{t.dashboard.todayAttendance}</p>
        <p className="font-display text-[32px] font-extrabold text-violet-ink tabular-nums mt-1 leading-tight">
          {todaySummary.rate !== null ? `${todaySummary.rate}%` : '—'}
        </p>
        <p className="text-[14px] text-ink-muted tabular-nums">
          {todaySummary.total} {t.dashboard.recordsToday}
        </p>
      </Card>
      <Card className="p-4 sm:p-5">
        <p className="text-[14px] font-semibold text-ink-muted">{t.status.present}</p>
        <p className="font-display text-[32px] font-extrabold text-present-ink tabular-nums mt-1 leading-tight">
          {todaySummary.present}
        </p>
        <p className="text-[14px] text-ink-muted tabular-nums">
          {t.status.late}: {todaySummary.late}
        </p>
      </Card>
      <Card className="p-4 sm:p-5">
        <p className="text-[14px] font-semibold text-ink-muted">{t.status.absent}</p>
        <p className="font-display text-[32px] font-extrabold text-absent-ink tabular-nums mt-1 leading-tight">
          {todaySummary.absent}
        </p>
        <p className="text-[14px] text-ink-muted tabular-nums">
          {t.status.leave}: {todaySummary.leave}
        </p>
      </Card>
      <Card className="p-4 sm:p-5">
        <p className="text-[14px] font-semibold text-ink-muted">
          {profile.role === 'student' ? t.dashboard.pendingLeave : `< ${threshold}%`}
        </p>
        <p className="font-display text-[32px] font-extrabold text-late-ink tabular-nums mt-1 leading-tight">
          {profile.role === 'student'
            ? data.leaveRequests.filter((l) => l.status === 'pending').length
            : belowThresholdStudents.length}
        </p>
        <p className="text-[14px] text-ink-muted">
          {profile.role === 'student' ? t.dashboard.requestsAwaiting : t.dashboard.studentsNeedFollowUp}
        </p>
      </Card>
    </div>
  );

  return (
    <div className="space-y-6">
      {error && <ErrorBanner message={error} onRetry={() => void refresh()} />}
      {dashError && <ErrorBanner message={dashError} />}

      {todayHoliday && (
        <div className="p-4 rounded-[16px] bg-late-soft border border-late/35 flex items-center gap-3 text-late-ink">
          <AlertTriangle className="w-5 h-5 shrink-0 text-late" />
          <p className="text-[15px] font-semibold">
            {todayHoliday.name} ({todayHoliday.date}) — {t.attendance.holidayWarning}
          </p>
        </div>
      )}

      {profile.role === 'student' ? (
        /* ==================== STUDENT HOME ==================== */
        <>
          {/* 1. Primary Action: Large Scan to Check In */}
          <Card className="p-5 sm:p-6 border-violet/35 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1.5">
                <h2 className="font-display text-[22px] sm:text-[24px] font-extrabold text-ink leading-tight">
                  {t.dashboard.scanToCheckIn}
                </h2>
                <p className="text-[15px] text-ink-muted max-w-xl leading-relaxed">
                  {t.dashboard.studentScanDesc}
                </p>
              </div>
              <Button
                size="lg"
                onClick={() => onNavigate('checkin')}
                className="min-h-[56px] w-full sm:w-auto text-[17px] px-7 shrink-0"
              >
                <QrCode className="w-5 h-5" />
                <span>{t.dashboard.scanToCheckIn}</span>
              </Button>
            </div>

            <div className="flex flex-wrap gap-2 pt-3 border-t border-line">
              <Button variant="secondary" size="sm" onClick={() => onNavigate('leave')}>
                <FileCheck2 className="w-4 h-4" />
                <span>{t.leave.newRequest}</span>
              </Button>
              <Button variant="secondary" size="sm" onClick={() => onNavigate('timetable')}>
                <Calendar className="w-4 h-4" />
                <span>{t.nav.timetable}</span>
              </Button>
            </div>
          </Card>

          {/* 2. Attendance Per Subject + Miss Buffer */}
          <Card className="p-5 sm:p-6 space-y-4">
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
              <div className="space-y-3.5">
                {studentSubjectRates.map((s) => {
                  const isBelow = s.rate !== null && s.rate < threshold;
                  return (
                    <div
                      key={s.classId}
                      className="p-4 rounded-[12px] border border-line bg-surface-subtle space-y-2.5"
                    >
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-bold text-[16px] text-ink">{s.subjectName}</p>
                          {s.className !== s.subjectName && (
                            <p className="text-[14px] text-ink-muted">{s.className}</p>
                          )}
                        </div>
                        <div className="text-right tabular-nums">
                          <span
                            className={`font-display text-[20px] font-extrabold ${
                              s.rate === null
                                ? 'text-ink-muted'
                                : isBelow
                                  ? 'text-absent-ink'
                                  : 'text-present-ink'
                            }`}
                          >
                            {s.rate !== null ? `${s.rate}%` : '—'}
                          </span>
                          <span className="text-[14px] text-ink-muted ml-2">
                            ({s.attended}/{s.countable})
                          </span>
                        </div>
                      </div>

                      <div className="h-2.5 rounded-full bg-surface border border-line overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            s.rate === null ? 'bg-unmarked' : isBelow ? 'bg-absent' : 'bg-present'
                          }`}
                          style={{ width: `${s.rate ?? 0}%` }}
                        />
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        {renderMissBuffer(s.attended, s.countable)}
                        {s.leave > 0 && (
                          <span className="text-[14px] text-ink-muted tabular-nums">
                            {s.leave} {t.dashboard.approvedLeaveNote}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>

          {/* 3. Today's Summary Statistics */}
          <section className="space-y-3">
            <h2 className="font-display text-[18px] font-bold text-ink">{t.dashboard.statistics}</h2>
            {kpiCards}
          </section>
        </>
      ) : (
        /* ==================== LECTURER / STAFF HOME ==================== */
        <>
          {/* 1. Current or Next Class Hero with Large Take Attendance Button & Live RollStrip */}
          {focusClass ? (
            <Card
              className={`p-5 sm:p-6 space-y-4 ${
                focusClass.isLive
                  ? 'bg-lime/25 border-lime-border'
                  : 'border-violet/35 bg-surface'
              }`}
            >
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[14px] font-bold text-ink">
                      {focusClass.timingLabel}
                    </span>
                    {focusClass.session ? (
                      <StatusBadge
                        status={focusClass.isLive ? 'live' : focusClass.session.status}
                      />
                    ) : null}
                  </div>
                  <h2 className="font-display text-[24px] sm:text-[26px] font-extrabold text-ink leading-tight">
                    {focusClass.slot ? focusClass.slot.className : focusClass.session?.className}
                  </h2>
                  <p className="text-[15px] text-ink-muted">
                    {focusClass.slot ? focusClass.slot.subjectName : focusClass.session?.subjectName}
                  </p>
                  <p className="text-[14px] font-semibold text-ink tabular-nums">
                    {focusClass.slot
                      ? `${focusClass.slot.startTime} – ${focusClass.slot.endTime} · Room ${focusClass.slot.roomCode}`
                      : `${focusClass.session?.startTime} – ${focusClass.session?.endTime}${
                          focusClass.session?.roomCode ? ` · Room ${focusClass.session.roomCode}` : ''
                        }`}
                  </p>
                </div>

                <Button
                  variant={focusClass.isLive ? 'lime' : 'primary'}
                  size="lg"
                  disabled={focusClass.slot ? busyId === focusClass.slot.id : false}
                  onClick={() => {
                    if (focusClass.session) {
                      onNavigate('attendance', focusClass.session.id);
                    } else if (focusClass.slot) {
                      void startFromTimetable(focusClass.slot);
                    }
                  }}
                  className="min-h-[54px] w-full sm:w-auto text-[17px] px-7 shrink-0"
                >
                  <Play className="w-5 h-5" />
                  <span>
                    {focusClass.session
                      ? t.dashboard.resumeAttendance
                      : t.dashboard.takeAttendance}
                  </span>
                </Button>
              </div>

              <div className="pt-3 border-t border-line">
                <RollStrip
                  entries={buildRollStrip(
                    focusClass.slot ? focusClass.slot.classId : focusClass.session!.classId,
                    focusClass.session
                  )}
                  showLegend
                />
              </div>
            </Card>
          ) : (
            <Card className="p-5 sm:p-6">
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
            </Card>
          )}

          {/* Other Scheduled Classes Today */}
          {otherTodaySlots.length > 0 && (
            <Card className="p-5 space-y-4">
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
                    data.sessions.find(
                      (s) => s.classId === slot.classId && s.date === today && s.startTime === slot.startTime
                    ) ?? null;
                  const isLive = existing?.status === 'open';
                  const stripEntries = buildRollStrip(slot.classId, existing);

                  return (
                    <div
                      key={slot.id}
                      className={`p-4 rounded-[16px] border flex flex-col justify-between gap-3 ${
                        isLive ? 'bg-lime/25 border-lime-border' : 'bg-surface border-line'
                      }`}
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
                            <span className="text-[14px] font-medium text-ink-muted">Room {slot.roomCode}</span>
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
                        onClick={() => void startFromTimetable(slot)}
                        className="w-full"
                      >
                        <Play className="w-4 h-4" />
                        <span>{existing ? t.dashboard.resumeAttendance : t.dashboard.takeAttendance}</span>
                      </Button>
                    </div>
                  );
                })}
              </div>
            </Card>
          )}

          {/* 2. Unsubmitted Sessions (Draft or Open) */}
          {unsubmittedSessions.length > 0 && (
            <Card className="p-5 border-late/40 bg-late-soft space-y-3">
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
                    className="p-3.5 rounded-[12px] bg-surface border border-line flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-[15px] text-ink truncate">{s.className}</p>
                      <p className="text-[14px] text-ink-muted tabular-nums">
                        {s.date} · {s.startTime}
                      </p>
                    </div>
                    <Button size="sm" onClick={() => onNavigate('attendance', s.id)}>
                      {t.dashboard.openSession}
                    </Button>
                  </div>
                ))}
              </div>
            </Card>
          )}

          {/* 3. Statistics (KPIs, Class Trends, Students Below Threshold) */}
          <section className="space-y-4">
            <h2 className="font-display text-[18px] font-bold text-ink">{t.dashboard.statistics}</h2>
            {kpiCards}

            <div className="grid lg:grid-cols-2 gap-6">
              <Card className="p-5 space-y-4">
                <h3 className="font-display text-[18px] font-bold text-ink">{t.dashboard.classTrends}</h3>
                {classTrends.length === 0 ? (
                  <EmptyState
                    title="No class attendance history yet"
                    description="Class attendance trends populate automatically after sessions are submitted."
                  />
                ) : (
                  <div className="space-y-3.5">
                    {classTrends.map((ct) => (
                      <div key={ct.classId} className="space-y-1.5">
                        <div className="flex items-center justify-between text-[15px]">
                          <span className="font-semibold text-ink">{ct.className}</span>
                          <span className="font-bold text-ink tabular-nums">
                            {ct.rate}% ({ct.attended}/{ct.countable})
                          </span>
                        </div>
                        <div className="h-2.5 rounded-full bg-surface-subtle border border-line overflow-hidden">
                          <div
                            className={`h-full rounded-full ${ct.rate < threshold ? 'bg-late' : 'bg-violet'}`}
                            style={{ width: `${ct.rate}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </Card>

              <Card className="p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <TrendingDown className="w-5 h-5 text-absent" />
                    <h3 className="font-display text-[18px] font-bold text-ink">
                      {t.dashboard.belowThreshold} (&lt; {threshold}%)
                    </h3>
                  </div>
                  {profile.role !== 'class_monitor' && (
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
                      All tracked students are at or above {threshold}%.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {belowThresholdStudents.slice(0, 8).map((st) => (
                      <div
                        key={st.email}
                        className="p-3.5 rounded-[12px] border border-absent/30 bg-absent-soft flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <p className="font-bold text-[15px] text-ink truncate">{st.name}</p>
                          <p className="text-[14px] text-ink-muted tabular-nums">
                            {st.code || st.email} · {st.attended}/{st.countable}
                          </p>
                        </div>
                        <span className="font-display text-[19px] font-extrabold text-absent-ink tabular-nums shrink-0">
                          {st.rate}%
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            </div>
          </section>
        </>
      )}

      {/* Holiday Reason Modal for One-Tap Start */}
      <Modal
        open={Boolean(holidaySlot)}
        onClose={() => setHolidaySlot(null)}
        title="Holiday Session Confirmation"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!holidaySlot || holidayReason.trim().length < 5) return;
            void startFromTimetable(holidaySlot, holidayReason.trim());
          }}
          className="space-y-4"
        >
          <p className="text-[15px] text-ink-muted">
            Today is listed as <strong className="text-ink">{todayHoliday?.name}</strong>. Please state why{' '}
            <strong className="text-ink">{holidaySlot?.className}</strong> is being held today.
          </p>
          <Textarea
            label="Stated Reason (Required)"
            required
            value={holidayReason}
            onChange={(e) => setHolidayReason(e.target.value)}
            placeholder="e.g., Approved make-up lecture before semester exam"
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setHolidaySlot(null)}>
              {t.common.cancel}
            </Button>
            <Button type="submit" disabled={holidayReason.trim().length < 5}>
              {t.attendance.startSession}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
