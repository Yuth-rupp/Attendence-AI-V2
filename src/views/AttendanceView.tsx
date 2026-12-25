import React, { useCallback, useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  AlertTriangle,
  Ban,
  CheckCheck,
  Clock,
  CloudOff,
  Copy,
  Play,
  Plus,
  QrCode,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  UserCheck,
  Users,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { serverTimestamp } from 'firebase/firestore';
import {
  clearSessionQr,
  createNotification,
  createSimpleDoc,
  rotateSessionQr,
  updateSimpleDoc,
  upsertAttendanceRecordWithVersion,
} from '../lib/firestoreService';
import type {
  AttendanceSession,
  AttendanceStatus,
  OfflineAttendanceDraft,
} from '../types/models';
import {
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorBanner,
  Input,
  LoadingSkeleton,
  Modal,
  RollStrip,
  type RollStripEntry,
  Select,
  StatusBadge,
  SuccessBanner,
  Textarea,
} from '../components/ui/DesignSystem';

const DRAFT_PREFIX = 'smart_attendance_offline_draft_';

function loadOfflineDraft(sessionId: string): OfflineAttendanceDraft | null {
  try {
    const raw = localStorage.getItem(`${DRAFT_PREFIX}${sessionId}`);
    return raw ? (JSON.parse(raw) as OfflineAttendanceDraft) : null;
  } catch {
    return null;
  }
}

function saveOfflineDraft(draft: OfflineAttendanceDraft): void {
  localStorage.setItem(`${DRAFT_PREFIX}${draft.sessionId}`, JSON.stringify(draft));
}

function clearOfflineDraft(sessionId: string): void {
  localStorage.removeItem(`${DRAFT_PREFIX}${sessionId}`);
}

export const AttendanceView: React.FC<{ initialSessionId?: string | null }> = ({ initialSessionId }) => {
  const { profile, isDemoMode } = useAuth();
  const { data, loading, error, refresh, mutateDemo, serverTime } = useData();
  const { t } = useLanguage();
  const isOnline = useOnlineStatus();

  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(initialSessionId ?? null);
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  // Start Session Modal
  const [startOpen, setStartOpen] = useState(false);
  const [startForm, setStartForm] = useState({
    classId: '',
    date: serverTime.date,
    startTime: serverTime.hm,
    endTime: '10:00',
    isMakeup: false,
    holidayReason: '',
  });

  // Manual marking state: studentEmail -> status
  const [marks, setMarks] = useState<Record<string, AttendanceStatus>>({});
  const [undoMarksSnapshot, setUndoMarksSnapshot] = useState<{
    prev: Record<string, AttendanceStatus>;
    count: number;
  } | null>(null);
  const [recentMarkedEmail, setRecentMarkedEmail] = useState<string | null>(null);
  const [correctionReasons, setCorrectionReasons] = useState<Record<string, string>>({});
  const [offlineDraft, setOfflineDraft] = useState<OfflineAttendanceDraft | null>(null);

  // Confirmations & Modals
  const [submitConfirmOpen, setSubmitConfirmOpen] = useState(false);
  const [closeQrConfirmOpen, setCloseQrConfirmOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [subOpen, setSubOpen] = useState(false);
  const [subLecturerUid, setSubLecturerUid] = useState('');

  // Rotating 30s QR Code State
  const [qrOpen, setQrOpen] = useState(false);
  const [qrToken, setQrToken] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [qrSecondsLeft, setQrSecondsLeft] = useState(30);
  const [copiedToken, setCopiedToken] = useState(false);

  useEffect(() => {
    if (initialSessionId) setSelectedSessionId(initialSessionId);
  }, [initialSessionId]);

  const activeSession = useMemo(
    () => data.sessions.find((s) => s.id === selectedSessionId) ?? null,
    [data.sessions, selectedSessionId]
  );

  const sessionRecords = useMemo(
    () => (activeSession ? data.records.filter((r) => r.sessionId === activeSession.id) : []),
    [activeSession, data.records]
  );

  const roster = useMemo(() => {
    if (!activeSession) return [];
    if (activeSession.roster && activeSession.roster.length > 0) return activeSession.roster;
    // Fallback to class enrolments
    return data.enrolments
      .filter((e) => e.classId === activeSession.classId && e.active)
      .map((e) => ({
        studentUid: e.studentUid,
        studentEmail: e.studentEmail,
        studentName: e.studentName,
        studentCode: e.studentCode,
      }));
  }, [activeSession, data.enrolments]);

  // Load marks and any locally saved offline draft when active session changes
  useEffect(() => {
    if (!activeSession) {
      setMarks({});
      setCorrectionReasons({});
      setOfflineDraft(null);
      return;
    }
    const existingDraft = loadOfflineDraft(activeSession.id);
    setOfflineDraft(existingDraft);

    const nextMarks: Record<string, AttendanceStatus> = {};
    const nextReasons: Record<string, string> = {};
    for (const student of roster) {
      const email = student.studentEmail.toLowerCase();
      const rec = sessionRecords.find((r) => r.studentEmail.toLowerCase() === email);
      if (existingDraft && existingDraft.entries[email]) {
        nextMarks[email] = existingDraft.entries[email].status;
        if (existingDraft.entries[email].correctionReason) {
          nextReasons[email] = existingDraft.entries[email].correctionReason!;
        }
      } else if (rec) {
        nextMarks[email] = rec.status;
      }
    }
    setMarks(nextMarks);
    setCorrectionReasons(nextReasons);
    setUndoMarksSnapshot(null);
  }, [activeSession, roster, sessionRecords]);

  // Rotating 30-second QR code loop when QR panel is open
  const generateQr = useCallback(async (session: AttendanceSession) => {
    try {
      let qrPayload = '';
      if (isDemoMode) {
        const code = Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) =>
          b.toString(16).padStart(2, '0')
        ).join('');
        qrPayload = JSON.stringify({ sessionId: session.id, code });
      } else {
        const res = await rotateSessionQr(session.id);
        qrPayload = res.qrPayload;
      }
      setQrToken(qrPayload);
      const styles = getComputedStyle(document.documentElement);
      const qrDark = styles.getPropertyValue('--rc-qr-dark').trim() || 'rgb(23, 21, 59)';
      const qrLight = styles.getPropertyValue('--rc-qr-light').trim() || 'rgb(255, 255, 255)';
      const url = await QRCode.toDataURL(qrPayload, {
        width: 280,
        margin: 2,
        color: { dark: qrDark, light: qrLight },
      });
      setQrDataUrl(url);
      setQrSecondsLeft(30);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to rotate QR code.');
    }
  }, [isDemoMode]);

  useEffect(() => {
    if (!qrOpen || !activeSession || activeSession.status !== 'open') return;
    void generateQr(activeSession);
    const countdown = window.setInterval(() => {
      setQrSecondsLeft((prev) => {
        if (prev <= 1) {
          void generateQr(activeSession);
          return 30;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(countdown);
  }, [activeSession, generateQr, qrOpen]);

  const liveCounts = useMemo(() => {
    const counts = { present: 0, late: 0, absent: 0, leave: 0, unmarked: 0 };
    for (const st of roster) {
      const m = marks[st.studentEmail.toLowerCase()];
      if (m) counts[m]++;
      else counts.unmarked++;
    }
    return counts;
  }, [marks, roster]);

  if (!profile) return null;

  const isMonitor = profile.role === 'class_monitor';
  const canConfirmSession =
    activeSession &&
    (profile.role === 'admin' ||
      (profile.role === 'lecturer' &&
        (activeSession.lecturerUid === profile.uid || activeSession.substituteUid === profile.uid)));
  const canEditDraft =
    activeSession &&
    (canConfirmSession ||
      (isMonitor && activeSession.monitorUid === profile.uid && activeSession.status === 'draft'));
  const isPrimaryOwnerOrAdmin =
    activeSession && (profile.role === 'admin' || activeSession.lecturerUid === profile.uid);

  const selectedHoliday = data.holidays.find((h) => h.date === startForm.date);

  const filteredRoster = roster.filter((st) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      st.studentName.toLowerCase().includes(q) ||
      st.studentCode.toLowerCase().includes(q) ||
      st.studentEmail.toLowerCase().includes(q)
    );
  });

  const qrCheckedInCount = sessionRecords.filter((r) => r.method === 'qr').length;

  const handleMarkChange = (studentEmail: string, nextStatus: AttendanceStatus) => {
    const key = studentEmail.toLowerCase();
    const updatedMarks = { ...marks, [key]: nextStatus };
    setMarks(updatedMarks);
    setRecentMarkedEmail(key);
    window.setTimeout(() => {
      setRecentMarkedEmail((cur) => (cur === key ? null : cur));
    }, 260);

    // If offline or editing locally, persist immediately to device localStorage as "Not submitted"
    if (activeSession && !isOnline) {
      const entries: OfflineAttendanceDraft['entries'] = {};
      for (const st of roster) {
        const em = st.studentEmail.toLowerCase();
        if (!updatedMarks[em]) continue;
        const existingRec = sessionRecords.find((r) => r.studentEmail.toLowerCase() === em);
        entries[em] = {
          status: updatedMarks[em],
          baseRecordVersion: existingRec?.version ?? 0,
          correctionReason: correctionReasons[em] ?? '',
        };
      }
      const draft: OfflineAttendanceDraft = {
        sessionId: activeSession.id,
        baseSessionVersion: activeSession.version,
        savedAt: new Date().toISOString(),
        entries,
      };
      saveOfflineDraft(draft);
      setOfflineDraft(draft);
    }
  };

  const handleMarkAllPresent = () => {
    const prevSnapshot: Record<string, AttendanceStatus> = { ...marks };
    const next: Record<string, AttendanceStatus> = { ...marks };
    let changedCount = 0;
    for (const st of roster) {
      const em = st.studentEmail.toLowerCase();
      if (next[em] !== 'leave' && next[em] !== 'present') {
        next[em] = 'present';
        changedCount++;
      }
    }
    if (changedCount === 0) return;
    setActionSuccess(null);
    setUndoMarksSnapshot({ prev: prevSnapshot, count: changedCount });
    setMarks(next);
  };

  const handleUndoMarkAll = () => {
    if (!undoMarksSnapshot) return;
    setMarks(undoMarksSnapshot.prev);
    setUndoMarksSnapshot(null);
    setActionSuccess(t.attendance.markedAllRestored);
  };

  const handleSaveOfflineLocal = () => {
    if (!activeSession) return;
    const entries: OfflineAttendanceDraft['entries'] = {};
    for (const st of roster) {
      const em = st.studentEmail.toLowerCase();
      if (!marks[em]) continue;
      const existingRec = sessionRecords.find((r) => r.studentEmail.toLowerCase() === em);
      entries[em] = {
        status: marks[em],
        baseRecordVersion: existingRec?.version ?? 0,
        correctionReason: correctionReasons[em] ?? '',
      };
    }
    const draft: OfflineAttendanceDraft = {
      sessionId: activeSession.id,
      baseSessionVersion: activeSession.version,
      savedAt: new Date().toISOString(),
      entries,
    };
    saveOfflineDraft(draft);
    setOfflineDraft(draft);
    setActionSuccess('Draft saved on this device ("Not submitted"). Sync when ready.');
  };

  const handleStartSession = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionError(null);
    setActionSuccess(null);

    const cls = data.classes.find((c) => c.id === startForm.classId);
    if (!cls) {
      setActionError('Please select a class.');
      return;
    }

    // Block sessions on college holidays unless a stated reason is provided
    if (selectedHoliday && startForm.holidayReason.trim().length < 5) {
      setActionError(
        `Cannot start a session on holiday (${selectedHoliday.name}) without a stated reason (at least 5 characters).`
      );
      return;
    }

    const classRoster = data.enrolments
      .filter((en) => en.classId === cls.id && en.active)
      .map((en) => ({
        studentUid: en.studentUid,
        studentEmail: en.studentEmail.toLowerCase(),
        studentName: en.studentName,
        studentCode: en.studentCode,
      }));

    const room = data.rooms.find((r) => r.id === cls.roomId);
    const initialStatus = isMonitor ? 'draft' : 'open';

    setBusy(true);
    try {
      const payload = {
        classId: cls.id,
        className: cls.name,
        subjectId: cls.subjectId,
        subjectName: cls.subjectName,
        departmentId: cls.departmentId,
        semesterId: cls.semesterId,
        date: startForm.date,
        startTime: startForm.startTime,
        endTime: startForm.endTime,
        roomId: cls.roomId,
        roomCode: room?.code ?? '',
        lecturerUid: cls.lecturerUid,
        lecturerName: cls.lecturerName,
        substituteUid: '',
        substituteName: '',
        monitorUid: cls.monitorUid,
        status: initialStatus as AttendanceSession['status'],
        isMakeup: startForm.isMakeup,
        holidayReason: selectedHoliday ? startForm.holidayReason.trim() : '',
        lateThresholdMinutes: Math.round(cls.lateThresholdMinutes),
        roster: classRoster,
        openedAt: serverTime.iso,
        openedAtMs: serverTime.epochMs,
        ...(initialStatus === 'open' && !isDemoMode ? { openedAtTs: serverTimestamp() } : {}),
        version: 1,
      };

      let newId = '';
      if (isDemoMode) {
        newId = `sess-${Date.now()}`;
        mutateDemo((prev) => ({
          ...prev,
          sessions: [
            { id: newId, ...payload, createdAt: serverTime.iso, updatedAt: serverTime.iso },
            ...prev.sessions,
          ],
        }));
      } else {
        newId = await createSimpleDoc(profile, 'sessions', payload, 'START_SESSION');
        await refresh();
      }
      setStartOpen(false);
      setSelectedSessionId(newId);
      setActionSuccess(
        initialStatus === 'draft'
          ? `Draft session created for ${cls.name}. Your lecturer must confirm it.`
          : `Session opened for ${cls.name}.`
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to start attendance session.');
    } finally {
      setBusy(false);
    }
  };

  const handlePersistMarks = async (finalizeStatus?: 'draft' | 'submitted', autoAbsentUnchecked = false) => {
    if (!activeSession) return;
    setActionError(null);
    setActionSuccess(null);

    if (!isOnline) {
      handleSaveOfflineLocal();
      setSubmitConfirmOpen(false);
      setCloseQrConfirmOpen(false);
      return;
    }

    // If editing an already-submitted session, require a correction reason on any changed student
    if (activeSession.status === 'submitted') {
      for (const st of roster) {
        const em = st.studentEmail.toLowerCase();
        const existing = sessionRecords.find((r) => r.studentEmail.toLowerCase() === em);
        const nextStatus = marks[em];
        if (nextStatus && existing && existing.status !== nextStatus) {
          if ((correctionReasons[em] ?? '').trim().length < 3) {
            setActionError(
              `Correction reason (min 3 characters) is required for changing ${st.studentName} from ${existing.status} to ${nextStatus}.`
            );
            setSubmitConfirmOpen(false);
            return;
          }
        }
      }
    }

    setBusy(true);
    try {
      // Check offline draft conflict against session version
      if (offlineDraft && activeSession.version > offlineDraft.baseSessionVersion) {
        setActionError(t.attendance.conflictDetected);
        setBusy(false);
        return;
      }

      for (const st of roster) {
        const em = st.studentEmail.toLowerCase();
        const existing = sessionRecords.find((r) => r.studentEmail.toLowerCase() === em);
        let statusToSave = marks[em];
        let method: 'manual' | 'qr' | 'leave' | 'auto' = existing?.method ?? 'manual';

        if (!statusToSave && autoAbsentUnchecked) {
          statusToSave = 'absent';
          method = 'auto';
        }
        if (!statusToSave) continue;

        const changed = !existing || existing.status !== statusToSave;
        if (!changed && !autoAbsentUnchecked) continue;

        const expectedBaseVersion = offlineDraft?.entries[em]?.baseRecordVersion ?? existing?.version;

        if (isDemoMode) {
          const recId = `${activeSession.id}__${em}`;
          const nextRec = {
            id: recId,
            sessionId: activeSession.id,
            classId: activeSession.classId,
            className: activeSession.className,
            subjectId: activeSession.subjectId,
            subjectName: activeSession.subjectName,
            departmentId: activeSession.departmentId,
            date: activeSession.date,
            lecturerUid: activeSession.lecturerUid,
            substituteUid: activeSession.substituteUid,
            monitorUid: activeSession.monitorUid,
            studentUid: st.studentUid,
            studentEmail: em,
            studentName: st.studentName,
            studentCode: st.studentCode,
            status: statusToSave,
            method: existing?.method === 'qr' && existing.status === statusToSave ? 'qr' : method,
            checkedInAt: existing?.checkedInAt ?? serverTime.iso,
            markedByUid: profile.uid,
            correctionReason: correctionReasons[em] ?? '',
            version: (existing?.version ?? 0) + 1,
            updatedAt: serverTime.iso,
          };
          mutateDemo((prev) => ({
            ...prev,
            records: [nextRec, ...prev.records.filter((r) => r.id !== recId)],
          }));
        } else {
          await upsertAttendanceRecordWithVersion(profile, activeSession, existing, {
            studentUid: st.studentUid,
            studentEmail: em,
            studentName: st.studentName,
            studentCode: st.studentCode,
            status: statusToSave,
            method: existing?.method === 'qr' && existing.status === statusToSave ? 'qr' : method,
            correctionReason: correctionReasons[em] ?? '',
            expectedBaseVersion,
          });
        }
      }

      if (finalizeStatus === 'submitted' && canConfirmSession) {
        const nextVersion = activeSession.version + 1;
        if (isDemoMode) {
          mutateDemo((prev) => ({
            ...prev,
            sessions: prev.sessions.map((s) =>
              s.id === activeSession.id
                ? {
                    ...s,
                    status: 'submitted',
                    submittedAt: serverTime.iso,
                    submittedByUid: profile.uid,
                    version: nextVersion,
                    updatedAt: serverTime.iso,
                  }
                : s
            ),
          }));
        } else {
          await updateSimpleDoc(
            profile,
            'sessions',
            activeSession.id,
            `status=${activeSession.status}`,
            {
              status: 'submitted',
              submittedAt: serverTime.iso,
              submittedByUid: profile.uid,
              version: nextVersion,
            },
            'SUBMIT_SESSION'
          );
          // Notify students who fall below threshold after submission
          for (const st of roster) {
            if (!st.studentUid) continue;
            const studentRecs = data.records.filter((r) => r.studentEmail === st.studentEmail.toLowerCase());
            const total = studentRecs.length + 1;
            const attended =
              studentRecs.filter((r) => r.status === 'present' || r.status === 'late').length +
              (marks[st.studentEmail.toLowerCase()] === 'present' || marks[st.studentEmail.toLowerCase()] === 'late'
                ? 1
                : 0);
            const pct = Math.round((attended / Math.max(1, total)) * 100);
            if (pct < data.settings.lowAttendanceThreshold) {
              await createNotification(st.studentUid, {
                title: 'Low Attendance Alert',
                body: `Your attendance rate is ${pct}%, below the ${data.settings.lowAttendanceThreshold}% college threshold.`,
                kind: 'low_attendance',
                linkTab: 'dashboard',
              });
            }
          }
          await clearSessionQr(activeSession.id);
        }
        setQrOpen(false);
      }

      clearOfflineDraft(activeSession.id);
      setOfflineDraft(null);
      setUndoMarksSnapshot(null);
      if (!isDemoMode) await refresh();
      setSubmitConfirmOpen(false);
      setCloseQrConfirmOpen(false);
      setActionSuccess(
        finalizeStatus === 'submitted'
          ? 'Attendance session confirmed and submitted.'
          : 'Attendance marks saved.'
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to save attendance.');
    } finally {
      setBusy(false);
    }
  };

  const handleCancelSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSession || cancelReason.trim().length < 3) return;
    setBusy(true);
    try {
      if (isDemoMode) {
        mutateDemo((prev) => ({
          ...prev,
          sessions: prev.sessions.map((s) =>
            s.id === activeSession.id
              ? { ...s, status: 'cancelled', cancelReason: cancelReason.trim(), version: s.version + 1 }
              : s
          ),
        }));
      } else {
        await updateSimpleDoc(
          profile,
          'sessions',
          activeSession.id,
          `status=${activeSession.status}`,
          { status: 'cancelled', cancelReason: cancelReason.trim(), version: activeSession.version + 1 },
          'CANCEL_SESSION',
          cancelReason.trim()
        );
        await clearSessionQr(activeSession.id);
        await refresh();
      }
      setCancelOpen(false);
      setCancelReason('');
      setActionSuccess('Class session marked as cancelled.');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to cancel session.');
    } finally {
      setBusy(false);
    }
  };

  const handleAssignSubstitute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSession) return;
    const subUser = data.users.find((u) => u.uid === subLecturerUid);
    setBusy(true);
    try {
      if (isDemoMode) {
        mutateDemo((prev) => ({
          ...prev,
          sessions: prev.sessions.map((s) =>
            s.id === activeSession.id
              ? {
                  ...s,
                  substituteUid: subUser?.uid ?? '',
                  substituteName: subUser?.name ?? '',
                  version: s.version + 1,
                }
              : s
          ),
        }));
      } else {
        await updateSimpleDoc(
          profile,
          'sessions',
          activeSession.id,
          `substituteUid=${activeSession.substituteUid || 'none'}`,
          {
            substituteUid: subUser?.uid ?? '',
            substituteName: subUser?.name ?? '',
            version: activeSession.version + 1,
          },
          'ASSIGN_SUBSTITUTE'
        );
        if (subUser) {
          await createNotification(subUser.uid, {
            title: 'Substitute Session Assigned',
            body: `You have been granted single-session access to ${activeSession.className} on ${activeSession.date}.`,
            kind: 'session_reminder',
            linkTab: 'attendance',
          });
        }
        await refresh();
      }
      setSubOpen(false);
      setActionSuccess(
        subUser
          ? `${subUser.name} assigned as substitute for this session only.`
          : 'Substitute lecturer cleared.'
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to assign substitute.');
    } finally {
      setBusy(false);
    }
  };

  const availableLecturersForSub = data.users.filter(
    (u) => u.role === 'lecturer' && u.active && u.uid !== activeSession?.lecturerUid
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-[20px] font-bold">Attendance Sessions</h2>
          <p className="text-[14px] text-ink-muted">
            Run manual roll call or 30-second rotating QR check-in. All times follow Asia/Phnom_Penh.
          </p>
        </div>
        {(profile.role === 'admin' || profile.role === 'lecturer' || isMonitor) && (
          <Button
            onClick={() => {
              setStartForm({
                classId: data.classes[0]?.id ?? '',
                date: serverTime.date,
                startTime: serverTime.hm,
                endTime: '10:00',
                isMakeup: false,
                holidayReason: '',
              });
              setStartOpen(true);
            }}
          >
            <Plus className="w-4 h-4" />
            <span>{t.attendance.startSession}</span>
          </Button>
        )}
      </div>

      {error && <ErrorBanner message={error} onRetry={() => void refresh()} />}
      {actionError && <ErrorBanner message={actionError} />}
      {actionSuccess && <SuccessBanner message={actionSuccess} />}

      {loading ? (
        <LoadingSkeleton rows={5} />
      ) : (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          {/* Session List Sidebar (with compact RollStrip per session) */}
          <Card className="lg:col-span-4 p-4 space-y-3">
            <h3 className="font-display text-[17px] font-bold">Recent & Active Sessions ({data.sessions.length})</h3>
            {data.sessions.length === 0 ? (
              <EmptyState
                title="No sessions yet"
                description="Start a session from your assigned classes to begin taking attendance."
              />
            ) : (
              <div className="space-y-2 max-h-[65vh] overflow-y-auto pr-1">
                {data.sessions.map((s) => {
                  const hasDraft = Boolean(loadOfflineDraft(s.id));
                  const isSelected = activeSession?.id === s.id;
                  const sRoster =
                    s.roster && s.roster.length > 0
                      ? s.roster
                      : data.enrolments
                          .filter((e) => e.classId === s.classId && e.active)
                          .map((e) => ({ studentEmail: e.studentEmail, studentName: e.studentName }));
                  const sRecs = data.records.filter((r) => r.sessionId === s.id);
                  const historyStrip: RollStripEntry[] = sRoster.map((st) => {
                    const rec = sRecs.find((r) => r.studentEmail.toLowerCase() === st.studentEmail.toLowerCase());
                    return {
                      id: st.studentEmail.toLowerCase(),
                      label: st.studentName,
                      status: rec?.status ?? 'unmarked',
                    };
                  });

                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => {
                        setSelectedSessionId(s.id);
                        setQrOpen(false);
                        setActionError(null);
                      }}
                      className={`w-full text-left p-3.5 rounded-[12px] border transition-colors cursor-pointer space-y-2 ${
                        isSelected
                          ? 'border-violet bg-violet-soft'
                          : 'border-line bg-surface hover:bg-surface-subtle'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-bold text-[15px] text-ink">{s.className}</span>
                        <StatusBadge status={s.status === 'open' ? 'live' : s.status} />
                      </div>
                      <p className="text-[14px] text-ink-muted tabular-nums">
                        {s.date} · {s.startTime}–{s.endTime} {s.roomCode ? `· Room ${s.roomCode}` : ''}
                      </p>
                      <RollStrip entries={historyStrip} compact />
                      {(s.isMakeup || s.substituteUid || hasDraft) && (
                        <div className="flex flex-wrap gap-2 text-[14px]">
                          {s.isMakeup && (
                            <span className="font-semibold text-violet-ink">Make-up</span>
                          )}
                          {s.substituteUid && (
                            <span className="font-semibold text-late-ink">Sub: {s.substituteName}</span>
                          )}
                          {hasDraft && (
                            <span className="inline-flex items-center gap-1 font-bold text-late-ink">
                              <CloudOff className="w-3.5 h-3.5 text-late" />
                              {t.common.notSubmitted}
                            </span>
                          )}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </Card>

          {/* Active Session Workspace */}
          <div className="lg:col-span-8 space-y-4">
            {!activeSession ? (
              <EmptyState
                icon={<Play className="w-6 h-6" />}
                title="Select a session"
                description="Choose a session on the left or start a new session to run manual roll call or live QR check-in."
              />
            ) : (
              <>
                <Card className="p-5 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-display text-[21px] font-extrabold text-ink">{activeSession.className}</h3>
                        <StatusBadge status={activeSession.status === 'open' ? 'live' : activeSession.status} />
                      </div>
                      <p className="text-[15px] text-ink-muted">
                        {activeSession.subjectName} · {activeSession.date} ({activeSession.startTime}–{activeSession.endTime})
                      </p>
                      <p className="text-[14px] text-ink-muted tabular-nums">
                        Late after {activeSession.lateThresholdMinutes} min · Version v{activeSession.version}
                        {activeSession.substituteName ? ` · Substitute: ${activeSession.substituteName}` : ''}
                      </p>
                      {activeSession.holidayReason && (
                        <p className="text-[14px] text-late-ink font-medium mt-1">
                          Holiday reason: {activeSession.holidayReason}
                        </p>
                      )}
                      {activeSession.cancelReason && (
                        <p className="text-[14px] text-absent-ink font-medium mt-1">
                          Cancelled: {activeSession.cancelReason}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {canConfirmSession && activeSession.status === 'open' && (
                        <Button
                          variant={qrOpen ? 'secondary' : 'primary'}
                          size="sm"
                          onClick={() => setQrOpen((v) => !v)}
                        >
                          <QrCode className="w-4 h-4" />
                          <span>{qrOpen ? 'Hide QR Code' : t.attendance.openQrCheckIn}</span>
                        </Button>
                      )}
                      {isPrimaryOwnerOrAdmin && activeSession.status !== 'cancelled' && (
                        <>
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => {
                              setSubLecturerUid(activeSession.substituteUid || '');
                              setSubOpen(true);
                            }}
                          >
                            <UserCheck className="w-4 h-4" />
                            <span>Substitute</span>
                          </Button>
                          {activeSession.status !== 'submitted' && (
                            <Button variant="danger" size="sm" onClick={() => setCancelOpen(true)}>
                              <Ban className="w-4 h-4" />
                              <span>Cancel</span>
                            </Button>
                          )}
                        </>
                      )}
                    </div>
                  </div>

                  {/* Live Roll Strip — fills in real time as attendance is marked */}
                  <div className="pt-3 border-t border-line">
                    <RollStrip
                      entries={roster.map((st) => ({
                        id: st.studentEmail.toLowerCase(),
                        label: st.studentName,
                        status: marks[st.studentEmail.toLowerCase()] ?? 'unmarked',
                      }))}
                      showLegend
                      recentId={recentMarkedEmail}
                    />
                  </div>

                  {offlineDraft && (
                    <div className="p-3.5 rounded-[12px] bg-late-soft border border-late/35 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2 text-late-ink text-[14px] font-semibold">
                        <CloudOff className="w-5 h-5 shrink-0 text-late" />
                        <span>{t.attendance.draftSavedLocally}</span>
                      </div>
                      {isOnline && (
                        <Button size="sm" onClick={() => void handlePersistMarks()} disabled={busy}>
                          <RefreshCw className="w-4 h-4" />
                          <span>{t.attendance.syncDraft}</span>
                        </Button>
                      )}
                    </div>
                  )}

                  {/* Rotating 30s QR Code Panel */}
                  {qrOpen && activeSession.status === 'open' && (
                    <div className="p-5 rounded-[16px] bg-violet-soft border border-violet/30 grid md:grid-cols-2 gap-6 items-center">
                      <div className="flex flex-col items-center gap-3">
                        {qrDataUrl ? (
                          <img
                            src={qrDataUrl}
                            alt="Rotating attendance QR code"
                            className="w-60 h-60 rounded-[16px] border-2 border-line bg-white"
                          />
                        ) : (
                          <div className="w-60 h-60 rounded-[16px] bg-surface border border-line" />
                        )}
                        <div className="flex items-center gap-2 text-[15px] font-bold text-violet-ink tabular-nums">
                          <Clock className="w-4 h-4" />
                          <span>
                            {t.attendance.rotatesIn} {qrSecondsLeft}
                            {t.attendance.seconds}
                          </span>
                        </div>
                      </div>

                      <div className="space-y-4">
                        <div className="p-4 rounded-[12px] bg-surface border border-line">
                          <p className="text-[14px] font-semibold text-ink-muted">
                            {t.attendance.liveHeadcount}
                          </p>
                          <p className="font-display text-[34px] font-extrabold text-ink tabular-nums leading-tight">
                            {qrCheckedInCount} / {roster.length}
                          </p>
                          <p className="text-[14px] text-ink-muted">
                            Compare live QR check-ins with classroom headcount before closing.
                          </p>
                        </div>

                        <div className="flex flex-wrap gap-2">
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={async () => {
                              await navigator.clipboard.writeText(qrToken);
                              setCopiedToken(true);
                              window.setTimeout(() => setCopiedToken(false), 2000);
                            }}
                          >
                            <Copy className="w-4 h-4" />
                            <span>{copiedToken ? 'Payload Copied' : 'Copy QR Payload'}</span>
                          </Button>
                          <Button variant="secondary" size="sm" onClick={() => void refresh()}>
                            <RefreshCw className="w-4 h-4" />
                            <span>Refresh Count</span>
                          </Button>
                        </div>

                        <Button
                          variant="success"
                          className="w-full"
                          onClick={() => setCloseQrConfirmOpen(true)}
                          disabled={busy}
                        >
                          {t.attendance.closeAndFinalize}
                        </Button>
                      </div>
                    </div>
                  )}
                </Card>

                {/* Manual Roll Call List */}
                {activeSession.status !== 'cancelled' && (
                  <Card className="p-5 space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="relative flex-1 max-w-md">
                        <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-muted" />
                        <input
                          type="search"
                          value={search}
                          onChange={(e) => setSearch(e.target.value)}
                          placeholder={t.attendance.searchStudentPlaceholder}
                          className="w-full min-h-[44px] pl-10 pr-4 rounded-[12px] border border-line-strong bg-surface text-ink text-[15px] placeholder:text-ink-muted/70"
                        />
                      </div>
                      {canEditDraft && (
                        <Button variant="secondary" size="sm" onClick={handleMarkAllPresent}>
                          <CheckCheck className="w-4 h-4" />
                          <span>{t.attendance.markAllPresent}</span>
                        </Button>
                      )}
                    </div>

                    {undoMarksSnapshot && canEditDraft && (
                      <div
                        role="status"
                        className="p-3.5 rounded-[12px] bg-present-soft border border-present/35 flex flex-wrap items-center justify-between gap-3 rc-animate-confirm"
                      >
                        <span className="text-[14px] font-semibold text-present-ink">
                          {t.attendance.markedAllPresentNotice.replace(
                            '{count}',
                            String(undoMarksSnapshot.count)
                          )}
                        </span>
                        <Button variant="secondary" size="sm" onClick={handleUndoMarkAll}>
                          <RotateCcw className="w-4 h-4" />
                          <span>{t.attendance.undo}</span>
                        </Button>
                      </div>
                    )}

                    {roster.length === 0 ? (
                      <EmptyState
                        icon={<Users className="w-6 h-6" />}
                        title="No enrolled students"
                        description="Enrol students in this class from the Admin view to take attendance."
                      />
                    ) : filteredRoster.length === 0 ? (
                      <EmptyState
                        icon={<Search className="w-6 h-6" />}
                        title={t.attendance.noMatchingStudents}
                        description={t.attendance.noMatchingStudentsDesc}
                        action={
                          <Button variant="secondary" size="sm" onClick={() => setSearch('')}>
                            {t.attendance.clearSearch}
                          </Button>
                        }
                      />
                    ) : (
                      <div className="space-y-3">
                        {filteredRoster.map((st) => {
                          const em = st.studentEmail.toLowerCase();
                          const existing = sessionRecords.find((r) => r.studentEmail.toLowerCase() === em);
                          const currentStatus = marks[em];
                          const needsCorrectionReason =
                            activeSession.status === 'submitted' &&
                            existing &&
                            currentStatus &&
                            existing.status !== currentStatus;

                          return (
                            <div
                              key={em}
                              className="p-4 rounded-[12px] border border-line bg-surface space-y-3"
                            >
                              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                                <div>
                                  <p className="font-bold text-[16px] text-ink">
                                    {st.studentName}{' '}
                                    {st.studentCode && (
                                      <span className="text-[14px] font-normal text-ink-muted">
                                        ({st.studentCode})
                                      </span>
                                    )}
                                  </p>
                                  <p className="text-[14px] text-ink-muted">
                                    {existing?.method === 'qr' ? `Checked in via QR · ${existing.checkedInAt}` : st.studentEmail}
                                  </p>
                                </div>

                                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5" role="group" aria-label={`Status for ${st.studentName}`}>
                                  {(['present', 'late', 'absent', 'leave'] as AttendanceStatus[]).map((stVal) => {
                                    const active = currentStatus === stVal;
                                    const activeStyle: Record<AttendanceStatus, string> = {
                                      present: 'bg-present text-white border-present',
                                      late: 'bg-late text-white border-late',
                                      absent: 'bg-absent text-white border-absent',
                                      leave: 'bg-leave text-white border-leave',
                                    };
                                    return (
                                      <button
                                        key={stVal}
                                        type="button"
                                        disabled={!canEditDraft}
                                        onClick={() => handleMarkChange(em, stVal)}
                                        aria-pressed={active}
                                        className={`min-h-[44px] px-3 py-2 rounded-[12px] border text-[14px] font-semibold transition-colors cursor-pointer disabled:opacity-60 active:scale-[0.98] ${
                                          active
                                            ? activeStyle[stVal]
                                            : 'bg-surface border-line-strong text-ink hover:bg-surface-subtle'
                                        }`}
                                      >
                                        {t.status[stVal]}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>

                              {needsCorrectionReason && (
                                <Input
                                  label={t.attendance.correctionRequired}
                                  required
                                  placeholder="Explain why this submitted record is being corrected..."
                                  value={correctionReasons[em] ?? ''}
                                  onChange={(e) =>
                                    setCorrectionReasons((prev) => ({ ...prev, [em]: e.target.value }))
                                  }
                                />
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Sticky Submit Bar with Live Counts */}
                    {canEditDraft && roster.length > 0 && (
                      <div className="sticky bottom-[68px] lg:bottom-4 z-20 p-4 rounded-[16px] bg-bar-bg text-bar-ink border border-line-strong flex flex-col md:flex-row md:items-center justify-between gap-3">
                        <div className="flex flex-wrap gap-3 text-[14px] font-semibold tabular-nums">
                          <span className="text-lime">{t.status.present}: {liveCounts.present}</span>
                          <span className="text-bar-ink">{t.status.late}: {liveCounts.late}</span>
                          <span className="text-bar-ink">{t.status.absent}: {liveCounts.absent}</span>
                          <span className="text-bar-muted">{t.status.leave}: {liveCounts.leave}</span>
                          {liveCounts.unmarked > 0 && (
                            <span className="text-bar-muted">{t.status.unmarked}: {liveCounts.unmarked}</span>
                          )}
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <Button variant="secondary" size="sm" onClick={handleSaveOfflineLocal} disabled={busy}>
                            <Save className="w-4 h-4" />
                            <span>Save Local Draft</span>
                          </Button>
                          {isMonitor ? (
                            <Button
                              variant="primary"
                              size="sm"
                              disabled={busy}
                              onClick={() => void handlePersistMarks('draft')}
                            >
                              {t.attendance.saveDraft}
                            </Button>
                          ) : (
                            <Button
                              variant="success"
                              size="sm"
                              disabled={busy}
                              onClick={() => setSubmitConfirmOpen(true)}
                            >
                              {activeSession.status === 'submitted'
                                ? 'Save Audited Corrections'
                                : t.attendance.confirmAndSubmit}
                            </Button>
                          )}
                        </div>
                      </div>
                    )}
                  </Card>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* Start Session Modal */}
      <Modal open={startOpen} onClose={() => setStartOpen(false)} title={t.attendance.startSession}>
        <form onSubmit={(e) => void handleStartSession(e)} className="space-y-4">
          <Select
            label="Class"
            required
            value={startForm.classId}
            onChange={(e) => setStartForm({ ...startForm, classId: e.target.value })}
          >
            <option value="">Select class</option>
            {data.classes
              .filter((c) => !c.archived)
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code} — {c.name}
                </option>
              ))}
          </Select>

          <Input
            label="Session Date (Asia/Phnom_Penh)"
            type="date"
            required
            value={startForm.date}
            onChange={(e) => setStartForm({ ...startForm, date: e.target.value })}
          />

          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Start Time"
              type="time"
              required
              value={startForm.startTime}
              onChange={(e) => setStartForm({ ...startForm, startTime: e.target.value })}
            />
            <Input
              label="End Time"
              type="time"
              required
              value={startForm.endTime}
              onChange={(e) => setStartForm({ ...startForm, endTime: e.target.value })}
            />
          </div>

          <label className="flex items-center gap-2.5 text-[15px] font-medium cursor-pointer min-h-[44px]">
            <input
              type="checkbox"
              checked={startForm.isMakeup}
              onChange={(e) => setStartForm({ ...startForm, isMakeup: e.target.checked })}
              className="w-5 h-5 accent-violet"
            />
            <span>{t.attendance.makeupSession}</span>
          </label>

          {selectedHoliday && (
            <div className="p-4 rounded-[12px] bg-late-soft border border-late/35 space-y-2.5">
              <div className="flex items-start gap-2 text-late-ink text-[14px] font-semibold">
                <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5 text-late" />
                <span>
                  {selectedHoliday.name} ({selectedHoliday.date}) — {t.attendance.holidayWarning}
                </span>
              </div>
              <Textarea
                label="Reason for running session on a holiday (Required)"
                required
                value={startForm.holidayReason}
                onChange={(e) => setStartForm({ ...startForm, holidayReason: e.target.value })}
                placeholder="e.g., Approved make-up lab session before final exams"
              />
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setStartOpen(false)}>
              {t.common.cancel}
            </Button>
            <Button type="submit" disabled={busy}>
              {isMonitor ? 'Create Draft Session' : 'Open Session'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Cancel Class Modal */}
      <Modal open={cancelOpen} onClose={() => setCancelOpen(false)} title={t.attendance.cancelClass}>
        <form onSubmit={(e) => void handleCancelSession(e)} className="space-y-4">
          <Textarea
            label="Reason for cancellation (Required)"
            required
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
            placeholder="e.g., Lecturer attending academic conference; make-up scheduled for Friday."
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setCancelOpen(false)}>
              {t.common.cancel}
            </Button>
            <Button type="submit" variant="danger" disabled={busy}>
              Confirm Cancellation
            </Button>
          </div>
        </form>
      </Modal>

      {/* Assign Substitute Modal */}
      <Modal open={subOpen} onClose={() => setSubOpen(false)} title={t.attendance.assignSubstitute}>
        <form onSubmit={(e) => void handleAssignSubstitute(e)} className="space-y-4">
          <p className="text-[14px] text-ink-muted">
            The substitute lecturer receives temporary access ONLY to this specific session and cannot open or read
            other sessions in your class.
          </p>
          <Select
            label="Substitute Lecturer"
            value={subLecturerUid}
            onChange={(e) => setSubLecturerUid(e.target.value)}
          >
            <option value="">None (Primary lecturer only)</option>
            {availableLecturersForSub.map((l) => (
              <option key={l.uid} value={l.uid}>
                {l.name} ({l.email})
              </option>
            ))}
          </Select>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setSubOpen(false)}>
              {t.common.cancel}
            </Button>
            <Button type="submit" disabled={busy}>
              Save Substitute
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={submitConfirmOpen}
        title={t.attendance.confirmAndSubmit}
        message={`Submit attendance for ${activeSession?.className}? Present: ${liveCounts.present}, Late: ${liveCounts.late}, Absent: ${liveCounts.absent}, Leave: ${liveCounts.leave}. Any unmarked students (${liveCounts.unmarked}) will be marked Absent.`}
        confirmLabel="Confirm & Submit"
        busy={busy}
        onCancel={() => setSubmitConfirmOpen(false)}
        onConfirm={() => void handlePersistMarks('submitted', true)}
      />

      <ConfirmDialog
        open={closeQrConfirmOpen}
        title={t.attendance.closeAndFinalize}
        message={`Close QR check-in for ${activeSession?.className}? ${qrCheckedInCount} students checked in via QR. All unchecked students will automatically be marked Absent.`}
        confirmLabel="Close Session & Finalize"
        busy={busy}
        onCancel={() => setCloseQrConfirmOpen(false)}
        onConfirm={() => void handlePersistMarks('submitted', true)}
      />
    </div>
  );
};
