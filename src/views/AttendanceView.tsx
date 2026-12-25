import React, { useCallback, useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  Ban,
  CloudOff,
  Play,
  Plus,
  QrCode,
  Radio,
  RefreshCw,
  UserCheck,
} from 'lucide-react';
import { serverTimestamp } from 'firebase/firestore';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import {
  clearSessionQr,
  createNotification,
  createSimpleDoc,
  rotateSessionQr,
  subscribeToSessionRecords,
  updateSimpleDoc,
  upsertAttendanceRecordWithVersion,
} from '../lib/firestoreService';
import type {
  AttendanceRecord,
  AttendanceSession,
  AttendanceStatus,
  OfflineAttendanceDraft,
} from '../types/models';
import {
  BentoCard,
  Button,
  EmptyState,
  ErrorBanner,
  LoadingSkeleton,
  RollStrip,
  type RollStripEntry,
  StatusBadge,
  SuccessBanner,
  triggerHaptic,
  useToast,
} from '../components/ui/DesignSystem';
import { SessionPicker } from '../components/attendance/SessionPicker';
import { ManualRollCallList } from '../components/attendance/ManualRollCallList';
import { LiveQrProjectorModal } from '../components/attendance/LiveQrProjectorModal';
import {
  SessionActionsModals,
  type StartSessionFormState,
} from '../components/attendance/SessionActionsModals';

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
  const { pushToast } = useToast();
  const isOnline = useOnlineStatus();

  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(initialSessionId ?? null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  // Real-time live session records stream (non-demo open sessions)
  const [liveSessionRecords, setLiveSessionRecords] = useState<AttendanceRecord[] | null>(null);
  const [liveSyncActive, setLiveSyncActive] = useState(false);

  // Start Session Modal
  const [startOpen, setStartOpen] = useState(false);
  const [startForm, setStartForm] = useState<StartSessionFormState>({
    classId: '',
    date: serverTime.date,
    startTime: serverTime.hm,
    endTime: '10:00',
    isMakeup: false,
    holidayReason: '',
  });

  // Manual marking state: studentEmail -> status
  const [marks, setMarks] = useState<Record<string, AttendanceStatus>>({});
  const [recentMarkedEmail, setRecentMarkedEmail] = useState<string | null>(null);
  const [highlightedEmail, setHighlightedEmail] = useState<string | null>(null);
  const [correctionReasons, setCorrectionReasons] = useState<Record<string, string>>({});
  const [offlineDraft, setOfflineDraft] = useState<OfflineAttendanceDraft | null>(null);

  // Confirmations & Modals
  const [submitConfirmOpen, setSubmitConfirmOpen] = useState(false);
  const [closeQrConfirmOpen, setCloseQrConfirmOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [subOpen, setSubOpen] = useState(false);
  const [subLecturerUid, setSubLecturerUid] = useState('');

  // Rotating 30s QR Code Projector State
  const [qrOpen, setQrOpen] = useState(false);
  const [qrToken, setQrToken] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [qrSecondsLeft, setQrSecondsLeft] = useState(30);

  useEffect(() => {
    if (initialSessionId) setSelectedSessionId(initialSessionId);
  }, [initialSessionId]);

  const activeSession = useMemo(
    () => data.sessions.find((s) => s.id === selectedSessionId) ?? null,
    [data.sessions, selectedSessionId]
  );

  // Subscribe in real time to live open sessions in Firestore (Demo Mode stays synced via DataContext)
  useEffect(() => {
    if (!activeSession || !profile || isDemoMode || activeSession.status !== 'open') {
      setLiveSessionRecords(null);
      setLiveSyncActive(false);
      return;
    }

    setLiveSyncActive(true);
    const unsubscribe = subscribeToSessionRecords(
      activeSession,
      profile,
      (records) => {
        setLiveSessionRecords(records);
      },
      () => {
        setLiveSyncActive(false);
      }
    );

    return () => {
      unsubscribe();
      setLiveSyncActive(false);
    };
  }, [activeSession, isDemoMode, profile]);

  const sessionRecords = useMemo(() => {
    if (!activeSession) return [];
    if (liveSessionRecords !== null) return liveSessionRecords;
    return data.records.filter((r) => r.sessionId === activeSession.id);
  }, [activeSession, data.records, liveSessionRecords]);

  const roster = useMemo(() => {
    if (!activeSession) return [];
    if (activeSession.roster && activeSession.roster.length > 0) return activeSession.roster;
    return data.enrolments
      .filter((e) => e.classId === activeSession.classId && e.active)
      .map((e) => ({
        studentUid: e.studentUid,
        studentEmail: e.studentEmail,
        studentName: e.studentName,
        studentCode: e.studentCode,
      }));
  }, [activeSession, data.enrolments]);

  // Hydrate marks on session switch & merge incoming live QR check-ins without erasing unsaved local edits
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSession?.id]);

  // Reflect real-time live check-in records seamlessly into `marks`
  useEffect(() => {
    if (!activeSession || sessionRecords.length === 0) return;
    setMarks((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const rec of sessionRecords) {
        const em = rec.studentEmail.toLowerCase();
        if (!next[em] || (rec.method === 'qr' && next[em] !== rec.status)) {
          next[em] = rec.status;
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [activeSession, sessionRecords]);

  // Rotating 30-second QR code loop when projector modal is open
  const generateQr = useCallback(
    async (session: AttendanceSession) => {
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
          width: 340,
          margin: 2,
          color: { dark: qrDark, light: qrLight },
        });
        setQrDataUrl(url);
        setQrSecondsLeft(30);
      } catch (err) {
        setActionError(err instanceof Error ? err.message : t.common.somethingWentWrong);
      }
    },
    [isDemoMode, t.common.somethingWentWrong]
  );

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

  const rollStripEntries = useMemo<RollStripEntry[]>(
    () =>
      roster.map((st) => ({
        id: st.studentEmail.toLowerCase(),
        label: st.studentName,
        status: marks[st.studentEmail.toLowerCase()] ?? 'unmarked',
      })),
    [marks, roster]
  );

  const qrRecentCheckIns = useMemo(
    () =>
      sessionRecords
        .filter((r) => r.method === 'qr')
        .sort((a, b) => (b.checkedInAt || b.updatedAt || '').localeCompare(a.checkedInAt || a.updatedAt || '')),
    [sessionRecords]
  );

  if (!profile) return null;

  const isMonitor = profile.role === 'class_monitor';
  const canConfirmSession = Boolean(
    activeSession &&
      (profile.role === 'admin' ||
        (profile.role === 'lecturer' &&
          (activeSession.lecturerUid === profile.uid || activeSession.substituteUid === profile.uid)))
  );
  const canEditDraft = Boolean(
    activeSession &&
      (canConfirmSession ||
        (isMonitor && activeSession.monitorUid === profile.uid && activeSession.status === 'draft'))
  );
  const isPrimaryOwnerOrAdmin = Boolean(
    activeSession && (profile.role === 'admin' || activeSession.lecturerUid === profile.uid)
  );

  const selectedHoliday = data.holidays.find((h) => h.date === startForm.date);
  const qrCheckedInCount = qrRecentCheckIns.length;

  const handleJumpToStudent = (email: string) => {
    const el = document.getElementById(`roll-row-${encodeURIComponent(email)}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    setHighlightedEmail(email);
    window.setTimeout(() => {
      setHighlightedEmail((cur) => (cur === email ? null : cur));
    }, 1400);
  };

  const handleMarkChange = (studentEmail: string, nextStatus: AttendanceStatus) => {
    triggerHaptic(12);
    const key = studentEmail.toLowerCase();
    const updatedMarks = { ...marks, [key]: nextStatus };
    setMarks(updatedMarks);
    setRecentMarkedEmail(key);
    window.setTimeout(() => {
      setRecentMarkedEmail((cur) => (cur === key ? null : cur));
    }, 260);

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
    triggerHaptic(16);
    setActionSuccess(null);
    setMarks(next);
    pushToast({
      message: t.attendance.markedAllPresentNotice.replace('{count}', String(changedCount)),
      tone: 'success',
      actionLabel: t.attendance.undo,
      onAction: () => {
        setMarks(prevSnapshot);
        pushToast({ message: t.attendance.markedAllRestored, tone: 'info' });
      },
    });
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
    pushToast({ message: t.attendance.draftSavedToast, tone: 'info' });
  };

  const handleStartSession = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionError(null);
    setActionSuccess(null);

    const cls = data.classes.find((c) => c.id === startForm.classId);
    if (!cls) {
      setActionError(t.attendance.selectClassError);
      return;
    }

    if (selectedHoliday && startForm.holidayReason.trim().length < 5) {
      setActionError(t.attendance.holidayReasonError.replace('{name}', selectedHoliday.name));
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
        (initialStatus === 'draft'
          ? t.attendance.draftCreatedSuccess
          : t.attendance.sessionOpenedSuccess
        ).replace('{className}', cls.name)
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : t.common.somethingWentWrong);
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

    if (activeSession.status === 'submitted') {
      for (const st of roster) {
        const em = st.studentEmail.toLowerCase();
        const existing = sessionRecords.find((r) => r.studentEmail.toLowerCase() === em);
        const nextStatus = marks[em];
        if (nextStatus && existing && existing.status !== nextStatus) {
          if ((correctionReasons[em] ?? '').trim().length < 3) {
            setActionError(
              t.attendance.correctionMinError
                .replace('{name}', st.studentName)
                .replace('{from}', t.status[existing.status])
                .replace('{to}', t.status[nextStatus])
            );
            setSubmitConfirmOpen(false);
            return;
          }
        }
      }
    }

    setBusy(true);
    try {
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
          for (const st of roster) {
            if (!st.studentUid) continue;
            const studentRecs = data.records.filter(
              (r) => r.studentEmail === st.studentEmail.toLowerCase() && r.status !== 'leave'
            );
            const curMark = marks[st.studentEmail.toLowerCase()];
            const countable = studentRecs.length + (curMark !== 'leave' ? 1 : 0);
            const attended =
              studentRecs.filter((r) => r.status === 'present' || r.status === 'late').length +
              (curMark === 'present' || curMark === 'late' ? 1 : 0);
            const pct = Math.round((attended / Math.max(1, countable)) * 100);
            if (countable > 0 && pct < data.settings.lowAttendanceThreshold) {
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
      if (!isDemoMode) await refresh();
      setSubmitConfirmOpen(false);
      setCloseQrConfirmOpen(false);
      triggerHaptic(18);
      setActionSuccess(
        finalizeStatus === 'submitted'
          ? t.attendance.sessionSubmittedSuccess
          : t.attendance.marksSavedSuccess
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : t.common.somethingWentWrong);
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
      setActionSuccess(t.attendance.sessionCancelledSuccess);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : t.common.somethingWentWrong);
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
          ? t.attendance.substituteAssignedSuccess.replace('{name}', subUser.name)
          : t.attendance.substituteClearedSuccess
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : t.common.somethingWentWrong);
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
          <h2 className="font-display text-[22px] font-extrabold text-ink">{t.attendance.pageTitle}</h2>
          <p className="text-[14px] text-ink-muted">{t.attendance.pageSubtitle}</p>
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
          <SessionPicker
            sessions={data.sessions}
            activeSessionId={activeSession?.id ?? null}
            enrolments={data.enrolments}
            records={
              liveSessionRecords && activeSession
                ? [...liveSessionRecords, ...data.records.filter((r) => r.sessionId !== activeSession.id)]
                : data.records
            }
            hasOfflineDraft={(id) => Boolean(loadOfflineDraft(id))}
            onSelect={(id) => {
              setSelectedSessionId(id);
              setQrOpen(false);
              setActionError(null);
            }}
          />

          <div className="lg:col-span-8 space-y-4">
            {!activeSession ? (
              <EmptyState
                icon={<Play className="w-6 h-6" />}
                title={t.attendance.selectSessionTitle}
                description={t.attendance.selectSessionDesc}
              />
            ) : (
              <>
                <BentoCard
                  variant={activeSession.status === 'open' ? 'live' : 'hero'}
                  className="p-5 space-y-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-display text-[22px] font-extrabold text-ink">
                          {activeSession.className}
                        </h3>
                        <StatusBadge status={activeSession.status === 'open' ? 'live' : activeSession.status} />
                        {liveSyncActive && (
                          <span className="inline-flex items-center gap-1 text-[13px] font-semibold text-present-ink">
                            <Radio className="w-3.5 h-3.5 text-present" aria-hidden="true" />
                            {t.attendance.liveSyncActive}
                          </span>
                        )}
                      </div>
                      <p className="text-[15px] text-ink-muted">
                        {activeSession.subjectName} · {activeSession.date} ({activeSession.startTime}–
                        {activeSession.endTime})
                      </p>
                      <p className="text-[13px] text-ink-muted tabular-nums">
                        {t.attendance.lateAfter} {activeSession.lateThresholdMinutes} {t.attendance.minutes} ·{' '}
                        {t.attendance.version} v{activeSession.version}
                        {activeSession.substituteName
                          ? ` · ${t.attendance.substituteShort}: ${activeSession.substituteName}`
                          : ''}
                      </p>
                      {activeSession.holidayReason && (
                        <p className="text-[14px] text-late-ink font-medium mt-1">
                          {t.attendance.holidayReasonPrefix}: {activeSession.holidayReason}
                        </p>
                      )}
                      {activeSession.cancelReason && (
                        <p className="text-[14px] text-absent-ink font-medium mt-1">
                          {t.attendance.cancelledPrefix}: {activeSession.cancelReason}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {canConfirmSession && activeSession.status === 'open' && (
                        <Button variant="lime" size="sm" onClick={() => setQrOpen(true)}>
                          <QrCode className="w-4 h-4" />
                          <span>{t.attendance.openQrCheckIn}</span>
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
                            <span>{t.attendance.substituteShort}</span>
                          </Button>
                          {activeSession.status !== 'submitted' && (
                            <Button variant="danger" size="sm" onClick={() => setCancelOpen(true)}>
                              <Ban className="w-4 h-4" />
                              <span>{t.common.cancel}</span>
                            </Button>
                          )}
                        </>
                      )}
                    </div>
                  </div>

                  {/* Interactive Live RollStrip — click any block to jump to that student row */}
                  <div className="pt-3 border-t border-line space-y-1.5">
                    <RollStrip
                      entries={rollStripEntries}
                      showLegend
                      recentId={recentMarkedEmail}
                      onSelectEntry={handleJumpToStudent}
                    />
                    {roster.length > 0 && (
                      <p className="text-[12px] text-ink-muted">{t.rollStrip.clickToJump}</p>
                    )}
                  </div>

                  {offlineDraft && (
                    <div className="p-3.5 rounded-[14px] bg-late-soft border border-late/35 flex flex-wrap items-center justify-between gap-3">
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
                </BentoCard>

                {activeSession.status !== 'cancelled' && (
                  <ManualRollCallList
                    session={activeSession}
                    roster={roster}
                    sessionRecords={sessionRecords}
                    marks={marks}
                    correctionReasons={correctionReasons}
                    liveCounts={liveCounts}
                    rollStripEntries={rollStripEntries}
                    recentMarkedEmail={recentMarkedEmail}
                    highlightedEmail={highlightedEmail}
                    canEditDraft={canEditDraft}
                    isMonitor={isMonitor}
                    busy={busy}
                    onMarkChange={handleMarkChange}
                    onCorrectionReasonChange={(em, val) =>
                      setCorrectionReasons((prev) => ({ ...prev, [em]: val }))
                    }
                    onMarkAllPresent={handleMarkAllPresent}
                    onSaveLocalDraft={handleSaveOfflineLocal}
                    onSaveMonitorDraft={() => void handlePersistMarks('draft')}
                    onOpenSubmitConfirm={() => setSubmitConfirmOpen(true)}
                    onSelectStripStudent={handleJumpToStudent}
                  />
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* Full-Screen High-Contrast Classroom QR Projector Modal */}
      <LiveQrProjectorModal
        open={qrOpen && activeSession?.status === 'open'}
        session={activeSession}
        qrDataUrl={qrDataUrl}
        qrSecondsLeft={qrSecondsLeft}
        qrCheckedInCount={qrCheckedInCount}
        rosterCount={roster.length}
        rollStripEntries={rollStripEntries}
        recentCheckIns={qrRecentCheckIns}
        liveSyncActive={liveSyncActive || isDemoMode}
        busy={busy}
        onClose={() => setQrOpen(false)}
        onCopyPayload={async () => {
          if (!qrToken) return;
          await navigator.clipboard.writeText(qrToken);
          pushToast({ message: t.attendance.payloadCopied, tone: 'success' });
        }}
        onRefresh={() => void refresh()}
        onRequestCloseSession={() => setCloseQrConfirmOpen(true)}
      />

      <SessionActionsModals
        classes={data.classes}
        selectedHoliday={selectedHoliday}
        activeSession={activeSession}
        availableLecturersForSub={availableLecturersForSub}
        liveCounts={liveCounts}
        qrCheckedInCount={qrCheckedInCount}
        isMonitor={isMonitor}
        busy={busy}
        startOpen={startOpen}
        startForm={startForm}
        onStartFormChange={setStartForm}
        onCloseStart={() => setStartOpen(false)}
        onSubmitStart={(e) => void handleStartSession(e)}
        cancelOpen={cancelOpen}
        cancelReason={cancelReason}
        onCancelReasonChange={setCancelReason}
        onCloseCancel={() => setCancelOpen(false)}
        onSubmitCancel={(e) => void handleCancelSession(e)}
        subOpen={subOpen}
        subLecturerUid={subLecturerUid}
        onSubLecturerUidChange={setSubLecturerUid}
        onCloseSub={() => setSubOpen(false)}
        onSubmitSub={(e) => void handleAssignSubstitute(e)}
        submitConfirmOpen={submitConfirmOpen}
        onCloseSubmitConfirm={() => setSubmitConfirmOpen(false)}
        onConfirmSubmit={() => void handlePersistMarks('submitted', true)}
        closeQrConfirmOpen={closeQrConfirmOpen}
        onCloseQrConfirm={() => setCloseQrConfirmOpen(false)}
        onConfirmCloseQr={() => void handlePersistMarks('submitted', true)}
      />
    </div>
  );
};
