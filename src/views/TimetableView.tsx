import React, { useMemo, useState } from 'react';
import { Archive, Calendar, Clock, DoorOpen, Plus, Sparkles, Trash2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { useLanguage } from '../contexts/LanguageContext';
import { validateTimetableClashApi } from '../lib/api';
import { createSimpleDoc, deleteSimpleDoc, updateSimpleDoc } from '../lib/firestoreService';
import type { Semester, TimetableEntry } from '../types/models';
import {
  BentoCard,
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorBanner,
  Input,
  LoadingSkeleton,
  Modal,
  SegmentedControl,
  Select,
  StatusBadge,
  useToast,
} from '../components/ui/DesignSystem';

type DayNum = 1 | 2 | 3 | 4 | 5 | 6 | 7;
const DAY_NUMS: DayNum[] = [1, 2, 3, 4, 5, 6, 7];

type SubTab = 'schedule' | 'terms' | 'rooms' | 'holidays';

export const TimetableView: React.FC = () => {
  const { profile, isDemoMode } = useAuth();
  const { data, loading, error, refresh, mutateDemo, serverTime } = useData();
  const { t } = useLanguage();
  const { pushToast } = useToast();

  const isAdmin = profile?.role === 'admin';
  const [subTab, setSubTab] = useState<SubTab>('schedule');
  const [selectedMobileDay, setSelectedMobileDay] = useState<DayNum>(
    (serverTime.dayOfWeek >= 1 && serverTime.dayOfWeek <= 7 ? serverTime.dayOfWeek : 1) as DayNum
  );
  const [showArchived, setShowArchived] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Timetable modal
  const [slotOpen, setSlotOpen] = useState(false);
  const [slotForm, setSlotForm] = useState({
    classId: '',
    roomId: '',
    dayOfWeek: '1',
    startTime: '08:00',
    endTime: '10:00',
  });

  // Academic Year / Semester modals
  const [yearOpen, setYearOpen] = useState(false);
  const [yearForm, setYearForm] = useState({ name: '2025-2026', startDate: '2025-10-01', endDate: '2026-08-31' });
  const [semOpen, setSemOpen] = useState(false);
  const [semForm, setSemForm] = useState({
    academicYearId: '',
    name: 'Semester 1',
    startDate: '2025-10-01',
    endDate: '2026-02-28',
  });
  const [archiveTarget, setArchiveTarget] = useState<Semester | null>(null);

  // Room modal
  const [roomOpen, setRoomOpen] = useState(false);
  const [roomForm, setRoomForm] = useState({ code: '', name: '', building: '', capacity: '40' });

  // Holiday modal
  const [holOpen, setHolOpen] = useState(false);
  const [holForm, setHolForm] = useState({ date: serverTime.date, name: '', description: '' });

  const visibleEntries = useMemo(
    () =>
      data.timetableEntries
        .filter((e) => (showArchived ? true : !e.archived))
        .sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.startTime.localeCompare(b.startTime)),
    [data.timetableEntries, showArchived]
  );

  const entriesByDay = useMemo(() => {
    const map = new Map<DayNum, TimetableEntry[]>();
    for (const d of DAY_NUMS) map.set(d, []);
    for (const entry of visibleEntries) {
      const d = entry.dayOfWeek as DayNum;
      const list = map.get(d);
      if (list) list.push(entry);
    }
    return map;
  }, [visibleEntries]);

  if (!profile) return null;

  const clearFeedback = () => {
    setActionError(null);
  };

  const tabOptions = [
    { value: 'schedule' as SubTab, label: t.timetable.weeklyTab },
    { value: 'holidays' as SubTab, label: t.timetable.holidaysTab, count: data.holidays.length },
    ...(isAdmin
      ? [
          { value: 'terms' as SubTab, label: t.timetable.termsTab },
          { value: 'rooms' as SubTab, label: t.timetable.roomsTab, count: data.rooms.length },
        ]
      : []),
  ];

  const handleAddSlot = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    const cls = data.classes.find((c) => c.id === slotForm.classId);
    const room = data.rooms.find((r) => r.id === slotForm.roomId);
    if (!cls || !room) {
      setActionError(t.timetable.chooseClassRoomError);
      return;
    }

    const candidate = {
      classId: cls.id,
      lecturerUid: cls.lecturerUid,
      roomId: room.id,
      dayOfWeek: Number(slotForm.dayOfWeek),
      startTime: slotForm.startTime,
      endTime: slotForm.endTime,
      semesterId: cls.semesterId,
    };

    setBusy(true);
    try {
      // Check clashes via Express API (or local mirror in isolated demo mode)
      if (isDemoMode) {
        const toMin = (s: string) => {
          const [h, m] = s.split(':').map(Number);
          return h * 60 + m;
        };
        const cS = toMin(candidate.startTime);
        const cE = toMin(candidate.endTime);
        if (cE <= cS) {
          setActionError(t.timetable.endTimeError);
          setBusy(false);
          return;
        }
        const conflicts: string[] = [];
        for (const ex of data.timetableEntries) {
          if (ex.archived || ex.dayOfWeek !== candidate.dayOfWeek) continue;
          if (candidate.semesterId && ex.semesterId && ex.semesterId !== candidate.semesterId) continue;
          if (cS < toMin(ex.endTime) && cE > toMin(ex.startTime)) {
            if (ex.lecturerUid && ex.lecturerUid === candidate.lecturerUid) {
              conflicts.push(`${ex.lecturerName || t.admin.lecturerLabel}: ${ex.className} (${ex.startTime}-${ex.endTime})`);
            }
            if (ex.roomId === candidate.roomId) {
              conflicts.push(`${t.common.room} ${room.code}: ${ex.className} (${ex.startTime}-${ex.endTime})`);
            }
            if (ex.classId === candidate.classId) {
              conflicts.push(`${cls.name}: ${ex.startTime}-${ex.endTime}`);
            }
          }
        }
        if (conflicts.length > 0) {
          setActionError(conflicts.join(' · '));
          setBusy(false);
          return;
        }
        mutateDemo((prev) => ({
          ...prev,
          timetableEntries: [
            ...prev.timetableEntries,
            {
              id: `tt-${Date.now()}`,
              classId: cls.id,
              className: cls.name,
              subjectName: cls.subjectName,
              departmentId: cls.departmentId,
              semesterId: cls.semesterId,
              lecturerUid: cls.lecturerUid,
              lecturerName: cls.lecturerName,
              roomId: room.id,
              roomCode: room.code,
              dayOfWeek: candidate.dayOfWeek,
              startTime: candidate.startTime,
              endTime: candidate.endTime,
              archived: false,
              createdAt: serverTime.iso,
              updatedAt: serverTime.iso,
            },
          ],
        }));
      } else {
        const validation = await validateTimetableClashApi({
          candidate,
          existing: data.timetableEntries.map((ex) => ({
            id: ex.id,
            classId: ex.classId,
            lecturerUid: ex.lecturerUid,
            roomId: ex.roomId,
            dayOfWeek: ex.dayOfWeek,
            startTime: ex.startTime,
            endTime: ex.endTime,
            semesterId: ex.semesterId,
            archived: ex.archived,
          })),
        });
        if (!validation.valid) {
          setActionError(validation.clashes.map((c) => c.message).join(' '));
          setBusy(false);
          return;
        }
        await createSimpleDoc(
          profile,
          'timetableEntries',
          {
            classId: cls.id,
            className: cls.name,
            subjectName: cls.subjectName,
            departmentId: cls.departmentId,
            semesterId: cls.semesterId,
            lecturerUid: cls.lecturerUid,
            lecturerName: cls.lecturerName,
            roomId: room.id,
            roomCode: room.code,
            dayOfWeek: candidate.dayOfWeek,
            startTime: candidate.startTime,
            endTime: candidate.endTime,
            archived: false,
          },
          'CREATE_TIMETABLE_SLOT'
        );
        await refresh();
      }
      setSlotOpen(false);
      pushToast({
        message: t.timetable.slotScheduledSuccess
          .replace('{className}', cls.name)
          .replace('{roomCode}', room.code),
        tone: 'success',
      });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : t.common.somethingWentWrong);
    } finally {
      setBusy(false);
    }
  };

  const handleArchiveSemester = async () => {
    if (!archiveTarget) return;
    clearFeedback();
    setBusy(true);
    try {
      if (isDemoMode) {
        mutateDemo((prev) => ({
          ...prev,
          semesters: prev.semesters.map((s) =>
            s.id === archiveTarget.id ? { ...s, archived: true, active: false, archivedAt: serverTime.iso } : s
          ),
          classes: prev.classes.map((c) => (c.semesterId === archiveTarget.id ? { ...c, archived: true } : c)),
          timetableEntries: prev.timetableEntries.map((tt) =>
            tt.semesterId === archiveTarget.id ? { ...tt, archived: true } : tt
          ),
        }));
      } else {
        await updateSimpleDoc(
          profile,
          'semesters',
          archiveTarget.id,
          `active=${archiveTarget.active}`,
          { archived: true, active: false, archivedAt: serverTime.iso },
          'ARCHIVE_SEMESTER'
        );
        // Archive associated classes & timetable entries without deleting attendance history
        for (const c of data.classes.filter((x) => x.semesterId === archiveTarget.id && !x.archived)) {
          await updateSimpleDoc(profile, 'classes', c.id, 'archived=false', { archived: true }, 'ARCHIVE_CLASS');
        }
        for (const tt of data.timetableEntries.filter((x) => x.semesterId === archiveTarget.id && !x.archived)) {
          await updateSimpleDoc(profile, 'timetableEntries', tt.id, 'archived=false', { archived: true }, 'ARCHIVE_TIMETABLE');
        }
        await refresh();
      }
      pushToast({
        message: t.timetable.archiveSuccess.replace('{name}', archiveTarget.name),
        tone: 'success',
      });
      setArchiveTarget(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : t.common.somethingWentWrong);
    } finally {
      setBusy(false);
    }
  };

  const renderSlotCard = (slot: TimetableEntry, isToday: boolean) => (
    <div
      key={slot.id}
      className={`p-3.5 rounded-[14px] border space-y-1.5 transition-colors ${
        isToday
          ? 'bg-violet-soft/60 border-violet/25'
          : 'bg-surface-subtle border-line'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[14px] font-bold text-violet-ink tabular-nums">
          <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          {slot.startTime} – {slot.endTime}
        </span>
        <span className="text-[13px] font-semibold px-2.5 py-0.5 rounded-full bg-surface border border-line text-ink">
          {t.common.room} {slot.roomCode}
        </span>
      </div>
      <p className="font-bold text-[15px] text-ink">{slot.className}</p>
      <p className="text-[14px] text-ink-muted">{slot.subjectName}</p>
      <div className="flex items-center justify-between pt-1">
        <span className="text-[14px] text-ink-muted">{slot.lecturerName}</span>
        {slot.archived && <StatusBadge status="archived" />}
      </div>
    </div>
  );

  const mobileDaySlots = entriesByDay.get(selectedMobileDay) ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl
          options={tabOptions}
          value={subTab}
          onChange={setSubTab}
          ariaLabel={t.nav.timetable}
        />

        {subTab === 'schedule' && (
          <div className="flex flex-wrap items-center gap-3">
            <label className="min-h-[44px] inline-flex items-center gap-2 text-[14px] font-medium text-ink cursor-pointer">
              <input
                type="checkbox"
                checked={showArchived}
                onChange={(e) => setShowArchived(e.target.checked)}
                className="w-4 h-4 accent-violet"
              />
              <span>{t.timetable.showArchived}</span>
            </label>
            {isAdmin && (
              <Button onClick={() => setSlotOpen(true)}>
                <Plus className="w-4 h-4" />
                <span>{t.timetable.addSlot}</span>
              </Button>
            )}
          </div>
        )}
      </div>

      {error && <ErrorBanner message={error} onRetry={() => void refresh()} />}
      {actionError && <ErrorBanner message={actionError} />}

      {loading ? (
        <LoadingSkeleton rows={4} />
      ) : (
        <>
          {subTab === 'schedule' && (
            visibleEntries.length === 0 ? (
              <EmptyState
                icon={<Calendar className="w-6 h-6" />}
                title={t.timetable.noEntriesTitle}
                description={t.timetable.noEntriesDesc}
              />
            ) : (
              <>
                {/* Mobile Day-Pill Selector (<md) */}
                <div className="md:hidden space-y-4">
                  <div
                    role="tablist"
                    aria-label={t.timetable.dayOfWeek}
                    className="flex items-center gap-1.5 overflow-x-auto pb-1 -mx-1 px-1"
                  >
                    {DAY_NUMS.map((dayNum) => {
                      const active = selectedMobileDay === dayNum;
                      const isToday = serverTime.dayOfWeek === dayNum;
                      const count = (entriesByDay.get(dayNum) ?? []).length;
                      return (
                        <button
                          key={dayNum}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => setSelectedMobileDay(dayNum)}
                          className={`min-h-[44px] min-w-[54px] px-3 py-2 rounded-full text-[14px] font-bold border transition-all flex flex-col items-center justify-center gap-0.5 shrink-0 cursor-pointer active:scale-[0.97] ${
                            active
                              ? 'bg-violet text-white border-violet rc-shadow-card'
                              : isToday
                                ? 'bg-violet-soft text-violet-ink border-violet/40'
                                : 'bg-surface text-ink border-line hover:bg-surface-subtle'
                          }`}
                        >
                          <span>{t.daysShort[dayNum]}</span>
                          <span
                            aria-hidden="true"
                            className={`w-1.5 h-1.5 rounded-full ${
                              count > 0
                                ? active
                                  ? 'bg-lime'
                                  : 'bg-violet'
                                : 'bg-transparent'
                            }`}
                          />
                        </button>
                      );
                    })}
                  </div>

                  <BentoCard
                    variant={serverTime.dayOfWeek === selectedMobileDay ? 'hero' : 'default'}
                    className="p-4 space-y-3"
                  >
                    <div className="flex items-center justify-between">
                      <h2 className="font-display text-[18px] font-bold">{t.days[selectedMobileDay]}</h2>
                      {serverTime.dayOfWeek === selectedMobileDay && (
                        <span className="px-2.5 py-0.5 rounded-full bg-violet-soft text-violet-ink text-[13px] font-bold border border-violet/25">
                          {t.common.today}
                        </span>
                      )}
                    </div>
                    {mobileDaySlots.length === 0 ? (
                      <p className="text-[15px] text-ink-muted py-4 text-center">
                        {t.timetable.noClassesOnDay.replace('{day}', t.days[selectedMobileDay])}
                      </p>
                    ) : (
                      <div className="space-y-2.5">
                        {mobileDaySlots.map((slot) =>
                          renderSlotCard(slot, serverTime.dayOfWeek === selectedMobileDay)
                        )}
                      </div>
                    )}
                  </BentoCard>
                </div>

                {/* Desktop Weekly Grid (md+) */}
                <div className="hidden md:grid md:grid-cols-2 xl:grid-cols-3 gap-4">
                  {DAY_NUMS.map((dayNum) => {
                    const slots = entriesByDay.get(dayNum) ?? [];
                    if (slots.length === 0) return null;
                    const isToday = serverTime.dayOfWeek === dayNum;
                    return (
                      <BentoCard
                        key={dayNum}
                        variant={isToday ? 'hero' : 'default'}
                        className={`p-4 space-y-3 ${isToday ? 'border-2 border-violet' : ''}`}
                      >
                        <div className="flex items-center justify-between">
                          <h2 className="font-display text-[18px] font-bold">{t.days[dayNum]}</h2>
                          {isToday && (
                            <span className="px-2.5 py-0.5 rounded-full bg-violet-soft text-violet-ink text-[13px] font-bold border border-violet/25">
                              {t.common.today}
                            </span>
                          )}
                        </div>
                        <div className="space-y-2.5">
                          {slots.map((slot) => renderSlotCard(slot, isToday))}
                        </div>
                      </BentoCard>
                    );
                  })}
                </div>
              </>
            )
          )}

          {subTab === 'holidays' && (
            <BentoCard className="p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-[19px] font-bold">{t.timetable.holidaysTitle}</h2>
                  <p className="text-[14px] text-ink-muted">{t.timetable.holidaysDesc}</p>
                </div>
                {isAdmin && (
                  <Button onClick={() => setHolOpen(true)}>
                    <Plus className="w-4 h-4" />
                    <span>{t.timetable.addHoliday}</span>
                  </Button>
                )}
              </div>
              {data.holidays.length === 0 ? (
                <EmptyState
                  icon={<Sparkles className="w-6 h-6" />}
                  title={t.timetable.noHolidaysTitle}
                  description={t.timetable.noHolidaysDesc}
                />
              ) : (
                <div className="space-y-2.5">
                  {data.holidays.map((h) => (
                    <div
                      key={h.id}
                      className="p-4 rounded-[14px] border border-line bg-surface-subtle flex items-center justify-between gap-3"
                    >
                      <div>
                        <p className="font-bold text-[16px] text-ink">{h.name}</p>
                        <p className="text-[14px] text-ink-muted tabular-nums">
                          {h.date} {h.description ? `· ${h.description}` : ''}
                        </p>
                      </div>
                      {isAdmin && (
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-label={`${h.name}`}
                          onClick={async () => {
                            if (isDemoMode) {
                              mutateDemo((p) => ({ ...p, holidays: p.holidays.filter((x) => x.id !== h.id) }));
                            } else {
                              await deleteSimpleDoc(profile, 'holidays', h.id, 'DELETE_HOLIDAY');
                              await refresh();
                            }
                          }}
                        >
                          <Trash2 className="w-4 h-4 text-absent-ink" />
                        </Button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </BentoCard>
          )}

          {subTab === 'terms' && isAdmin && (
            <div className="grid lg:grid-cols-2 gap-6">
              <BentoCard className="p-5 space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="font-display text-[19px] font-bold">{t.timetable.academicYearsTitle}</h2>
                  <Button size="sm" onClick={() => setYearOpen(true)}>
                    <Plus className="w-4 h-4" />
                    <span>{t.timetable.addYear}</span>
                  </Button>
                </div>
                {data.academicYears.length === 0 ? (
                  <EmptyState
                    icon={<Calendar className="w-6 h-6" />}
                    title={t.timetable.noYearsTitle}
                    description={t.timetable.noYearsDesc}
                  />
                ) : (
                  <div className="space-y-2.5">
                    {data.academicYears.map((y) => (
                      <div
                        key={y.id}
                        className="p-4 rounded-[14px] border border-line bg-surface-subtle flex items-center justify-between gap-3"
                      >
                        <div>
                          <p className="font-bold text-[16px] text-ink">{y.name}</p>
                          <p className="text-[14px] text-ink-muted tabular-nums">
                            {y.startDate} {t.common.to} {y.endDate}
                          </p>
                        </div>
                        <StatusBadge status={y.archived ? 'archived' : 'active'} />
                      </div>
                    ))}
                  </div>
                )}
              </BentoCard>

              <BentoCard className="p-5 space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="font-display text-[19px] font-bold">{t.timetable.semestersTitle}</h2>
                  <Button size="sm" onClick={() => setSemOpen(true)}>
                    <Plus className="w-4 h-4" />
                    <span>{t.timetable.addSemester}</span>
                  </Button>
                </div>
                {data.semesters.length === 0 ? (
                  <EmptyState
                    icon={<Archive className="w-6 h-6" />}
                    title={t.timetable.noSemestersTitle}
                    description={t.timetable.noSemestersDesc}
                  />
                ) : (
                  <div className="space-y-2.5">
                    {data.semesters.map((s) => (
                      <div
                        key={s.id}
                        className="p-4 rounded-[14px] border border-line bg-surface-subtle flex flex-wrap items-center justify-between gap-3"
                      >
                        <div>
                          <p className="font-bold text-[16px] text-ink">{s.name}</p>
                          <p className="text-[14px] text-ink-muted tabular-nums">
                            {s.startDate} {t.common.to} {s.endDate}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <StatusBadge status={s.archived ? 'archived' : 'active'} />
                          {!s.archived && (
                            <Button variant="secondary" size="sm" onClick={() => setArchiveTarget(s)}>
                              <Archive className="w-4 h-4" />
                              <span>{t.timetable.archiveBtn}</span>
                            </Button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </BentoCard>
            </div>
          )}

          {subTab === 'rooms' && isAdmin && (
            <BentoCard className="p-5 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <h2 className="font-display text-[19px] font-bold">{t.timetable.roomsTitle}</h2>
                <Button onClick={() => setRoomOpen(true)}>
                  <Plus className="w-4 h-4" />
                  <span>{t.timetable.addRoom}</span>
                </Button>
              </div>
              {data.rooms.length === 0 ? (
                <EmptyState
                  icon={<DoorOpen className="w-6 h-6" />}
                  title={t.timetable.noRoomsTitle}
                  description={t.timetable.noRoomsDesc}
                />
              ) : (
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {data.rooms.map((r) => (
                    <div key={r.id} className="p-4 rounded-[14px] border border-line bg-surface-subtle space-y-1">
                      <span className="text-[14px] font-bold text-violet-ink">{r.code}</span>
                      <p className="font-bold text-[16px] text-ink">{r.name}</p>
                      <p className="text-[14px] text-ink-muted tabular-nums">
                        {r.building} · {t.timetable.capacity} {r.capacity}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </BentoCard>
          )}
        </>
      )}

      {/* Modals */}
      <Modal open={slotOpen} onClose={() => setSlotOpen(false)} title={t.timetable.addSlotModalTitle}>
        <form onSubmit={(e) => void handleAddSlot(e)} className="space-y-4">
          <Select
            label={t.attendance.classLabel}
            required
            value={slotForm.classId}
            onChange={(e) => setSlotForm({ ...slotForm, classId: e.target.value })}
          >
            <option value="">{t.attendance.selectClass}</option>
            {data.classes
              .filter((c) => !c.archived)
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code} — {c.name} ({c.lecturerName || t.timetable.noLecturer})
                </option>
              ))}
          </Select>
          <Select
            label={t.common.room}
            required
            value={slotForm.roomId}
            onChange={(e) => setSlotForm({ ...slotForm, roomId: e.target.value })}
          >
            <option value="">{t.timetable.selectRoom}</option>
            {data.rooms.map((r) => (
              <option key={r.id} value={r.id}>
                {r.code} — {r.name}
              </option>
            ))}
          </Select>
          <Select
            label={t.timetable.dayOfWeek}
            value={slotForm.dayOfWeek}
            onChange={(e) => setSlotForm({ ...slotForm, dayOfWeek: e.target.value })}
          >
            {DAY_NUMS.map((dayNum) => (
              <option key={dayNum} value={dayNum}>
                {t.days[dayNum]}
              </option>
            ))}
          </Select>
          <div className="grid grid-cols-2 gap-3">
            <Input
              label={t.attendance.startTimeLabel}
              type="time"
              required
              value={slotForm.startTime}
              onChange={(e) => setSlotForm({ ...slotForm, startTime: e.target.value })}
            />
            <Input
              label={t.attendance.endTimeLabel}
              type="time"
              required
              value={slotForm.endTime}
              onChange={(e) => setSlotForm({ ...slotForm, endTime: e.target.value })}
            />
          </div>
          <p className="text-[14px] text-ink-muted">{t.timetable.clashCheckNote}</p>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setSlotOpen(false)}>
              {t.common.cancel}
            </Button>
            <Button type="submit" disabled={busy}>
              {t.timetable.saveSlot}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal open={yearOpen} onClose={() => setYearOpen(false)} title={t.timetable.addYearModalTitle}>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            try {
              const payload = { ...yearForm, active: true, archived: false };
              if (isDemoMode) {
                mutateDemo((p) => ({
                  ...p,
                  academicYears: [...p.academicYears, { id: `ay-${Date.now()}`, ...payload, createdAt: serverTime.iso }],
                }));
              } else {
                await createSimpleDoc(profile, 'academicYears', payload, 'CREATE_ACADEMIC_YEAR');
                await refresh();
              }
              setYearOpen(false);
            } finally {
              setBusy(false);
            }
          }}
          className="space-y-4"
        >
          <Input
            label={t.timetable.yearNameLabel}
            required
            value={yearForm.name}
            onChange={(e) => setYearForm({ ...yearForm, name: e.target.value })}
          />
          <div className="grid grid-cols-2 gap-3">
            <Input
              label={t.timetable.startDateLabel}
              type="date"
              required
              value={yearForm.startDate}
              onChange={(e) => setYearForm({ ...yearForm, startDate: e.target.value })}
            />
            <Input
              label={t.timetable.endDateLabel}
              type="date"
              required
              value={yearForm.endDate}
              onChange={(e) => setYearForm({ ...yearForm, endDate: e.target.value })}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setYearOpen(false)}>
              {t.common.cancel}
            </Button>
            <Button type="submit" disabled={busy}>
              {t.common.create}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal open={semOpen} onClose={() => setSemOpen(false)} title={t.timetable.addSemesterModalTitle}>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            try {
              const payload = { ...semForm, active: true, archived: false };
              if (isDemoMode) {
                mutateDemo((p) => ({
                  ...p,
                  semesters: [...p.semesters, { id: `sem-${Date.now()}`, ...payload, createdAt: serverTime.iso }],
                }));
              } else {
                await createSimpleDoc(profile, 'semesters', payload, 'CREATE_SEMESTER');
                await refresh();
              }
              setSemOpen(false);
            } finally {
              setBusy(false);
            }
          }}
          className="space-y-4"
        >
          <Select
            label={t.timetable.academicYearLabel}
            required
            value={semForm.academicYearId}
            onChange={(e) => setSemForm({ ...semForm, academicYearId: e.target.value })}
          >
            <option value="">{t.timetable.selectYear}</option>
            {data.academicYears.map((y) => (
              <option key={y.id} value={y.id}>
                {y.name}
              </option>
            ))}
          </Select>
          <Input
            label={t.timetable.semesterNameLabel}
            required
            value={semForm.name}
            onChange={(e) => setSemForm({ ...semForm, name: e.target.value })}
          />
          <div className="grid grid-cols-2 gap-3">
            <Input
              label={t.timetable.startDateLabel}
              type="date"
              required
              value={semForm.startDate}
              onChange={(e) => setSemForm({ ...semForm, startDate: e.target.value })}
            />
            <Input
              label={t.timetable.endDateLabel}
              type="date"
              required
              value={semForm.endDate}
              onChange={(e) => setSemForm({ ...semForm, endDate: e.target.value })}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setSemOpen(false)}>
              {t.common.cancel}
            </Button>
            <Button type="submit" disabled={busy}>
              {t.common.create}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal open={roomOpen} onClose={() => setRoomOpen(false)} title={t.timetable.addRoomModalTitle}>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            try {
              const payload = {
                code: roomForm.code.trim().toUpperCase(),
                name: roomForm.name.trim(),
                building: roomForm.building.trim(),
                capacity: Number(roomForm.capacity) || 40,
                active: true,
              };
              if (isDemoMode) {
                mutateDemo((p) => ({
                  ...p,
                  rooms: [...p.rooms, { id: `room-${Date.now()}`, ...payload, createdAt: serverTime.iso }],
                }));
              } else {
                await createSimpleDoc(profile, 'rooms', payload, 'CREATE_ROOM');
                await refresh();
              }
              setRoomOpen(false);
            } finally {
              setBusy(false);
            }
          }}
          className="space-y-4"
        >
          <Input
            label={t.timetable.roomCodeLabel}
            required
            placeholder="A201"
            value={roomForm.code}
            onChange={(e) => setRoomForm({ ...roomForm, code: e.target.value })}
          />
          <Input
            label={t.timetable.roomNameLabel}
            required
            placeholder="Software Lab A201"
            value={roomForm.name}
            onChange={(e) => setRoomForm({ ...roomForm, name: e.target.value })}
          />
          <Input
            label={t.timetable.buildingLabel}
            required
            placeholder="Building A"
            value={roomForm.building}
            onChange={(e) => setRoomForm({ ...roomForm, building: e.target.value })}
          />
          <Input
            label={t.timetable.capacity}
            type="number"
            min={5}
            value={roomForm.capacity}
            onChange={(e) => setRoomForm({ ...roomForm, capacity: e.target.value })}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setRoomOpen(false)}>
              {t.common.cancel}
            </Button>
            <Button type="submit" disabled={busy}>
              {t.common.create}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal open={holOpen} onClose={() => setHolOpen(false)} title={t.timetable.addHolidayModalTitle}>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            try {
              const payload = { ...holForm };
              if (isDemoMode) {
                mutateDemo((p) => ({
                  ...p,
                  holidays: [...p.holidays, { id: `hol-${Date.now()}`, ...payload, createdAt: serverTime.iso }],
                }));
              } else {
                await createSimpleDoc(profile, 'holidays', payload, 'CREATE_HOLIDAY');
                await refresh();
              }
              setHolOpen(false);
            } finally {
              setBusy(false);
            }
          }}
          className="space-y-4"
        >
          <Input
            label={t.common.date}
            type="date"
            required
            value={holForm.date}
            onChange={(e) => setHolForm({ ...holForm, date: e.target.value })}
          />
          <Input
            label={t.timetable.holidayNameLabel}
            required
            placeholder="Khmer New Year"
            value={holForm.name}
            onChange={(e) => setHolForm({ ...holForm, name: e.target.value })}
          />
          <Input
            label={t.timetable.descriptionOptional}
            value={holForm.description}
            onChange={(e) => setHolForm({ ...holForm, description: e.target.value })}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setHolOpen(false)}>
              {t.common.cancel}
            </Button>
            <Button type="submit" disabled={busy}>
              {t.common.create}
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(archiveTarget)}
        title={t.timetable.archiveModalTitle}
        message={t.timetable.archiveConfirmMsg.replace('{name}', archiveTarget?.name ?? '')}
        confirmLabel={t.timetable.archiveModalTitle}
        busy={busy}
        onCancel={() => setArchiveTarget(null)}
        onConfirm={() => void handleArchiveSemester()}
      />
    </div>
  );
};
