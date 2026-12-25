import React, { useMemo, useState } from 'react';
import { Archive, Calendar, DoorOpen, Plus, Sparkles, Trash2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { useLanguage } from '../contexts/LanguageContext';
import { validateTimetableClashApi } from '../lib/api';
import { createSimpleDoc, deleteSimpleDoc, updateSimpleDoc } from '../lib/firestoreService';
import type { Semester } from '../types/models';
import {
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorBanner,
  Input,
  LoadingSkeleton,
  Modal,
  Select,
  StatusBadge,
  SuccessBanner,
} from '../components/ui/DesignSystem';

const DAYS = [
  { num: 1, label: 'Monday' },
  { num: 2, label: 'Tuesday' },
  { num: 3, label: 'Wednesday' },
  { num: 4, label: 'Thursday' },
  { num: 5, label: 'Friday' },
  { num: 6, label: 'Saturday' },
  { num: 7, label: 'Sunday' },
];

type SubTab = 'schedule' | 'terms' | 'rooms' | 'holidays';

export const TimetableView: React.FC = () => {
  const { profile, isDemoMode } = useAuth();
  const { data, loading, error, refresh, mutateDemo, serverTime } = useData();
  const { t } = useLanguage();

  const isAdmin = profile?.role === 'admin';
  const [subTab, setSubTab] = useState<SubTab>('schedule');
  const [showArchived, setShowArchived] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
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

  if (!profile) return null;

  const clearFeedback = () => {
    setActionError(null);
    setActionSuccess(null);
  };

  const handleAddSlot = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    const cls = data.classes.find((c) => c.id === slotForm.classId);
    const room = data.rooms.find((r) => r.id === slotForm.roomId);
    if (!cls || !room) {
      setActionError('Please choose both a class and a room.');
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
          setActionError('End time must be after start time.');
          setBusy(false);
          return;
        }
        const conflicts: string[] = [];
        for (const ex of data.timetableEntries) {
          if (ex.archived || ex.dayOfWeek !== candidate.dayOfWeek) continue;
          if (candidate.semesterId && ex.semesterId && ex.semesterId !== candidate.semesterId) continue;
          if (cS < toMin(ex.endTime) && cE > toMin(ex.startTime)) {
            if (ex.lecturerUid && ex.lecturerUid === candidate.lecturerUid) conflicts.push(`Lecturer clash with ${ex.className} (${ex.startTime}-${ex.endTime}).`);
            if (ex.roomId === candidate.roomId) conflicts.push(`Room ${room.code} already booked by ${ex.className} (${ex.startTime}-${ex.endTime}).`);
            if (ex.classId === candidate.classId) conflicts.push(`Class ${cls.name} already scheduled at ${ex.startTime}-${ex.endTime}.`);
          }
        }
        if (conflicts.length > 0) {
          setActionError(`Schedule clash blocked: ${conflicts.join(' ')}`);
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
          setActionError(`Schedule clash blocked: ${validation.clashes.map((c) => c.message).join(' ')}`);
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
      setActionSuccess(`Scheduled ${cls.name} in ${room.code} without clashes.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to save timetable slot.');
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
      setActionSuccess(`Semester "${archiveTarget.name}" archived safely. Historical attendance records remain intact.`);
      setArchiveTarget(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to archive semester.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setSubTab('schedule')}
            className={`min-h-[44px] px-4 py-2 rounded-[12px] text-[14px] font-semibold border transition-colors cursor-pointer ${
              subTab === 'schedule'
                ? 'bg-violet text-white border-violet'
                : 'bg-surface text-ink border-line hover:bg-surface-subtle'
            }`}
          >
            Weekly Timetable
          </button>
          <button
            type="button"
            onClick={() => setSubTab('holidays')}
            className={`min-h-[44px] px-4 py-2 rounded-[12px] text-[14px] font-semibold border transition-colors cursor-pointer ${
              subTab === 'holidays'
                ? 'bg-violet text-white border-violet'
                : 'bg-surface text-ink border-line hover:bg-surface-subtle'
            }`}
          >
            Holidays ({data.holidays.length})
          </button>
          {isAdmin && (
            <>
              <button
                type="button"
                onClick={() => setSubTab('terms')}
                className={`min-h-[44px] px-4 py-2 rounded-[12px] text-[14px] font-semibold border transition-colors cursor-pointer ${
                  subTab === 'terms'
                    ? 'bg-violet text-white border-violet'
                    : 'bg-surface text-ink border-line hover:bg-surface-subtle'
                }`}
              >
                Years & Semesters
              </button>
              <button
                type="button"
                onClick={() => setSubTab('rooms')}
                className={`min-h-[44px] px-4 py-2 rounded-[12px] text-[14px] font-semibold border transition-colors cursor-pointer ${
                  subTab === 'rooms'
                    ? 'bg-violet text-white border-violet'
                    : 'bg-surface text-ink border-line hover:bg-surface-subtle'
                }`}
              >
                Rooms ({data.rooms.length})
              </button>
            </>
          )}
        </div>

        {subTab === 'schedule' && (
          <div className="flex items-center gap-3">
            <label className="min-h-[44px] inline-flex items-center gap-2 text-[14px] font-medium text-ink cursor-pointer">
              <input
                type="checkbox"
                checked={showArchived}
                onChange={(e) => setShowArchived(e.target.checked)}
                className="w-4 h-4 accent-violet"
              />
              <span>Show archived</span>
            </label>
            {isAdmin && (
              <Button onClick={() => setSlotOpen(true)}>
                <Plus className="w-4 h-4" />
                <span>Add Timetable Slot</span>
              </Button>
            )}
          </div>
        )}
      </div>

      {error && <ErrorBanner message={error} onRetry={() => void refresh()} />}
      {actionError && <ErrorBanner message={actionError} />}
      {actionSuccess && <SuccessBanner message={actionSuccess} />}

      {loading ? (
        <LoadingSkeleton rows={4} />
      ) : (
        <>
          {subTab === 'schedule' && (
            visibleEntries.length === 0 ? (
              <EmptyState
                icon={<Calendar className="w-6 h-6" />}
                title="No timetable entries scheduled"
                description="Scheduled classes for your account appear here by day of the week."
              />
            ) : (
              <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
                {DAYS.map((day) => {
                  const slots = visibleEntries.filter((e) => e.dayOfWeek === day.num);
                  if (slots.length === 0) return null;
                  const isToday = serverTime.dayOfWeek === day.num;
                  return (
                    <Card
                      key={day.num}
                      className={`p-4 space-y-3 ${isToday ? 'border-violet border-2' : ''}`}
                    >
                      <div className="flex items-center justify-between">
                        <h2 className="text-[17px] font-bold">{day.label}</h2>
                        {isToday && (
                          <span className="text-[14px] font-bold text-violet-ink">Today</span>
                        )}
                      </div>
                      <div className="space-y-2.5">
                        {slots.map((slot) => (
                          <div
                            key={slot.id}
                            className="p-3.5 rounded-[12px] bg-surface-subtle border border-line space-y-1"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[14px] font-bold text-violet-ink tabular-nums">
                                {slot.startTime} – {slot.endTime}
                              </span>
                              <span className="text-[14px] font-semibold px-2.5 py-0.5 rounded-[8px] bg-surface border border-line text-ink">
                                Room {slot.roomCode}
                              </span>
                            </div>
                            <p className="font-bold text-[15px] text-ink">{slot.className}</p>
                            <p className="text-[14px] text-ink-muted">{slot.subjectName}</p>
                            <div className="flex items-center justify-between pt-1">
                              <span className="text-[14px] text-ink-muted">{slot.lecturerName}</span>
                              {slot.archived && <StatusBadge status="archived" />}
                            </div>
                          </div>
                        ))}
                      </div>
                    </Card>
                  );
                })}
              </div>
            )
          )}

          {subTab === 'holidays' && (
            <Card className="p-5 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-[18px] font-bold">College Holidays</h2>
                  <p className="text-[14px] text-ink-muted">
                    Attendance sessions on holidays require a stated reason before starting.
                  </p>
                </div>
                {isAdmin && (
                  <Button onClick={() => setHolOpen(true)}>
                    <Plus className="w-4 h-4" />
                    <span>Add Holiday</span>
                  </Button>
                )}
              </div>
              {data.holidays.length === 0 ? (
                <EmptyState icon={<Sparkles className="w-6 h-6" />} title="No holidays listed" description="Add public and college holidays to protect the academic calendar." />
              ) : (
                <div className="space-y-2.5">
                  {data.holidays.map((h) => (
                    <div
                      key={h.id}
                      className="p-4 rounded-[12px] border border-line bg-surface-subtle flex items-center justify-between gap-3"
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
                          aria-label={`Delete holiday ${h.name}`}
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
            </Card>
          )}

          {subTab === 'terms' && isAdmin && (
            <div className="grid lg:grid-cols-2 gap-6">
              <Card className="p-5 space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="text-[18px] font-bold">Academic Years</h2>
                  <Button size="sm" onClick={() => setYearOpen(true)}>
                    <Plus className="w-4 h-4" />
                    <span>Add Year</span>
                  </Button>
                </div>
                {data.academicYears.length === 0 ? (
                  <EmptyState
                    icon={<Calendar className="w-6 h-6" />}
                    title="No academic years yet"
                    description="Add an academic year before creating semesters."
                  />
                ) : (
                  <div className="space-y-2.5">
                    {data.academicYears.map((y) => (
                      <div key={y.id} className="p-4 rounded-[12px] border border-line bg-surface-subtle flex items-center justify-between">
                        <div>
                          <p className="font-bold text-[16px] text-ink">{y.name}</p>
                          <p className="text-[14px] text-ink-muted tabular-nums">
                            {y.startDate} to {y.endDate}
                          </p>
                        </div>
                        <StatusBadge status={y.archived ? 'archived' : 'active'} />
                      </div>
                    ))}
                  </div>
                )}
              </Card>

              <Card className="p-5 space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="text-[18px] font-bold">Semesters (Archive, Never Delete)</h2>
                  <Button size="sm" onClick={() => setSemOpen(true)}>
                    <Plus className="w-4 h-4" />
                    <span>Add Semester</span>
                  </Button>
                </div>
                {data.semesters.length === 0 ? (
                  <EmptyState
                    icon={<Archive className="w-6 h-6" />}
                    title="No semesters yet"
                    description="Add a semester under an academic year to organize classes and timetables."
                  />
                ) : (
                  <div className="space-y-2.5">
                    {data.semesters.map((s) => (
                      <div
                        key={s.id}
                        className="p-4 rounded-[12px] border border-line bg-surface-subtle flex flex-wrap items-center justify-between gap-3"
                      >
                        <div>
                          <p className="font-bold text-[16px] text-ink">{s.name}</p>
                          <p className="text-[14px] text-ink-muted tabular-nums">
                            {s.startDate} to {s.endDate}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <StatusBadge status={s.archived ? 'archived' : 'active'} />
                          {!s.archived && (
                            <Button variant="secondary" size="sm" onClick={() => setArchiveTarget(s)}>
                              <Archive className="w-4 h-4" />
                              <span>Archive</span>
                            </Button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            </div>
          )}

          {subTab === 'rooms' && isAdmin && (
            <Card className="p-5 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-[18px] font-bold">Classrooms & Labs</h2>
                <Button onClick={() => setRoomOpen(true)}>
                  <Plus className="w-4 h-4" />
                  <span>Add Room</span>
                </Button>
              </div>
              {data.rooms.length === 0 ? (
                <EmptyState icon={<DoorOpen className="w-6 h-6" />} title="No rooms yet" description="Add rooms to prevent double-booking on the weekly timetable." />
              ) : (
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {data.rooms.map((r) => (
                    <div key={r.id} className="p-4 rounded-[12px] border border-line bg-surface-subtle space-y-1">
                      <span className="text-[14px] font-bold text-violet-ink">{r.code}</span>
                      <p className="font-bold text-[16px] text-ink">{r.name}</p>
                      <p className="text-[14px] text-ink-muted">
                        {r.building} · Capacity {r.capacity}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          )}
        </>
      )}

      {/* Modals */}
      <Modal open={slotOpen} onClose={() => setSlotOpen(false)} title="Add Weekly Timetable Slot">
        <form onSubmit={(e) => void handleAddSlot(e)} className="space-y-4">
          <Select
            label="Class"
            required
            value={slotForm.classId}
            onChange={(e) => setSlotForm({ ...slotForm, classId: e.target.value })}
          >
            <option value="">Select class</option>
            {data.classes
              .filter((c) => !c.archived)
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code} — {c.name} ({c.lecturerName || 'No lecturer'})
                </option>
              ))}
          </Select>
          <Select
            label="Room"
            required
            value={slotForm.roomId}
            onChange={(e) => setSlotForm({ ...slotForm, roomId: e.target.value })}
          >
            <option value="">Select room</option>
            {data.rooms.map((r) => (
              <option key={r.id} value={r.id}>
                {r.code} — {r.name}
              </option>
            ))}
          </Select>
          <Select
            label="Day of Week"
            value={slotForm.dayOfWeek}
            onChange={(e) => setSlotForm({ ...slotForm, dayOfWeek: e.target.value })}
          >
            {DAYS.map((d) => (
              <option key={d.num} value={d.num}>
                {d.label}
              </option>
            ))}
          </Select>
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Start Time"
              type="time"
              required
              value={slotForm.startTime}
              onChange={(e) => setSlotForm({ ...slotForm, startTime: e.target.value })}
            />
            <Input
              label="End Time"
              type="time"
              required
              value={slotForm.endTime}
              onChange={(e) => setSlotForm({ ...slotForm, endTime: e.target.value })}
            />
          </div>
          <p className="text-[14px] text-ink-muted">
            Lecturer, room, and class schedule clashes are checked automatically before saving.
          </p>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setSlotOpen(false)}>
              {t.common.cancel}
            </Button>
            <Button type="submit" disabled={busy}>
              Save Slot
            </Button>
          </div>
        </form>
      </Modal>

      <Modal open={yearOpen} onClose={() => setYearOpen(false)} title="Add Academic Year">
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
          <Input label="Academic Year Name" required value={yearForm.name} onChange={(e) => setYearForm({ ...yearForm, name: e.target.value })} />
          <div className="grid grid-cols-2 gap-3">
            <Input label="Start Date" type="date" required value={yearForm.startDate} onChange={(e) => setYearForm({ ...yearForm, startDate: e.target.value })} />
            <Input label="End Date" type="date" required value={yearForm.endDate} onChange={(e) => setYearForm({ ...yearForm, endDate: e.target.value })} />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setYearOpen(false)}>{t.common.cancel}</Button>
            <Button type="submit" disabled={busy}>{t.common.create}</Button>
          </div>
        </form>
      </Modal>

      <Modal open={semOpen} onClose={() => setSemOpen(false)} title="Add Semester">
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
            label="Academic Year"
            required
            value={semForm.academicYearId}
            onChange={(e) => setSemForm({ ...semForm, academicYearId: e.target.value })}
          >
            <option value="">Select year</option>
            {data.academicYears.map((y) => (
              <option key={y.id} value={y.id}>
                {y.name}
              </option>
            ))}
          </Select>
          <Input label="Semester Name" required value={semForm.name} onChange={(e) => setSemForm({ ...semForm, name: e.target.value })} />
          <div className="grid grid-cols-2 gap-3">
            <Input label="Start Date" type="date" required value={semForm.startDate} onChange={(e) => setSemForm({ ...semForm, startDate: e.target.value })} />
            <Input label="End Date" type="date" required value={semForm.endDate} onChange={(e) => setSemForm({ ...semForm, endDate: e.target.value })} />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setSemOpen(false)}>{t.common.cancel}</Button>
            <Button type="submit" disabled={busy}>{t.common.create}</Button>
          </div>
        </form>
      </Modal>

      <Modal open={roomOpen} onClose={() => setRoomOpen(false)} title="Add Classroom / Lab">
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
          <Input label="Room Code" required placeholder="A201" value={roomForm.code} onChange={(e) => setRoomForm({ ...roomForm, code: e.target.value })} />
          <Input label="Room Name" required placeholder="Software Lab A201" value={roomForm.name} onChange={(e) => setRoomForm({ ...roomForm, name: e.target.value })} />
          <Input label="Building" required placeholder="Building A" value={roomForm.building} onChange={(e) => setRoomForm({ ...roomForm, building: e.target.value })} />
          <Input label="Capacity" type="number" min={5} value={roomForm.capacity} onChange={(e) => setRoomForm({ ...roomForm, capacity: e.target.value })} />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setRoomOpen(false)}>{t.common.cancel}</Button>
            <Button type="submit" disabled={busy}>{t.common.create}</Button>
          </div>
        </form>
      </Modal>

      <Modal open={holOpen} onClose={() => setHolOpen(false)} title="Add College Holiday">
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
          <Input label="Date" type="date" required value={holForm.date} onChange={(e) => setHolForm({ ...holForm, date: e.target.value })} />
          <Input label="Holiday Name" required placeholder="Khmer New Year" value={holForm.name} onChange={(e) => setHolForm({ ...holForm, name: e.target.value })} />
          <Input label="Description (Optional)" value={holForm.description} onChange={(e) => setHolForm({ ...holForm, description: e.target.value })} />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setHolOpen(false)}>{t.common.cancel}</Button>
            <Button type="submit" disabled={busy}>{t.common.create}</Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(archiveTarget)}
        title="Archive Semester"
        message={`Archive "${archiveTarget?.name}"? Its classes and timetable will move to archived status, while all attendance records remain preserved for reporting and auditing.`}
        confirmLabel="Archive Semester"
        busy={busy}
        onCancel={() => setArchiveTarget(null)}
        onConfirm={() => void handleArchiveSemester()}
      />
    </div>
  );
};
