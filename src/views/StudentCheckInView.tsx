import React, { useEffect, useMemo, useRef, useState } from 'react';
import jsQR from 'jsqr';
import {
  AlertCircle,
  Camera,
  CameraOff,
  CheckCircle2,
  Clock,
  Keyboard,
  QrCode,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { useLanguage } from '../contexts/LanguageContext';
import { submitStudentQrCheckIn } from '../lib/firestoreService';
import {
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  Input,
  LoadingSkeleton,
  PaginationBar,
  StatusBadge,
} from '../components/ui/DesignSystem';

const PAGE_SIZE = 10;

type CheckInOutcome =
  | { kind: 'success'; className: string }
  | { kind: 'late'; className: string }
  | { kind: 'expired'; detail?: string }
  | { kind: 'camera_blocked' }
  | { kind: 'already' }
  | { kind: 'error'; detail: string };

export const StudentCheckInView: React.FC = () => {
  const { profile, isDemoMode } = useAuth();
  const { data, loading, error, refresh, mutateDemo, serverTime } = useData();
  const { t } = useLanguage();

  const [tokenInput, setTokenInput] = useState('');
  const [cameraActive, setCameraActive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<CheckInOutcome | null>(null);
  const [page, setPage] = useState(1);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const manualInputRef = useRef<HTMLInputElement | null>(null);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  useEffect(() => () => stopCamera(), []);

  const submitToken = async (rawToken: string) => {
    if (!profile || !rawToken.trim()) return;
    setOutcome(null);
    setBusy(true);
    try {
      let parsed: { sessionId?: unknown; code?: unknown };
      try {
        parsed = JSON.parse(rawToken.trim()) as { sessionId?: unknown; code?: unknown };
      } catch {
        throw new Error('Invalid QR code format. Expected JSON containing sessionId and code.');
      }
      if (typeof parsed.sessionId !== 'string' || typeof parsed.code !== 'string') {
        throw new Error('QR payload must include both sessionId and code.');
      }
      const sessionId = parsed.sessionId;
      const qrCode = parsed.code;

      if (isDemoMode) {
        const session = data.sessions.find((s) => s.id === sessionId);
        if (!session || session.status !== 'open') {
          throw new Error('Session is not currently open for QR check-in.');
        }
        const recId = `${session.id}__${profile.email.toLowerCase()}`;
        if (data.records.some((r) => r.id === recId)) {
          throw new Error('You have already checked in to this session.');
        }
        const openedAtMs = session.openedAtMs ?? Date.now();
        const status =
          Date.now() > openedAtMs + session.lateThresholdMinutes * 60_000 ? 'late' : 'present';
        mutateDemo((prev) => ({
          ...prev,
          records: [
            {
              id: recId,
              sessionId: session.id,
              classId: session.classId,
              className: session.className,
              subjectId: session.subjectId,
              subjectName: session.subjectName,
              departmentId: session.departmentId,
              date: session.date,
              lecturerUid: session.lecturerUid,
              substituteUid: session.substituteUid,
              monitorUid: session.monitorUid,
              studentUid: profile.uid,
              studentEmail: profile.email.toLowerCase(),
              studentName: profile.name,
              studentCode: profile.studentCode ?? '',
              status,
              method: 'qr',
              checkedInAt: serverTime.iso,
              markedByUid: profile.uid,
              qrCode,
              version: 1,
              updatedAt: serverTime.iso,
            },
            ...prev.records,
          ],
        }));
        setOutcome(
          status === 'late'
            ? { kind: 'late', className: session.className }
            : { kind: 'success', className: session.className }
        );
        setTokenInput('');
        stopCamera();
        return;
      }

      // Firestore rules enforce session open status, enrolment, private/qr code match & expiry,
      // exact record ID/UID/email, serverTimestamp(), exact field whitelist, and present/late calculation.
      const result = await submitStudentQrCheckIn(profile, sessionId, qrCode);

      await refresh();
      setOutcome(
        result.status === 'late'
          ? { kind: 'late', className: result.session.className }
          : { kind: 'success', className: result.session.className }
      );
      setTokenInput('');
      stopCamera();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to complete QR check-in.';
      if (/already checked in/i.test(msg)) {
        setOutcome({ kind: 'already' });
      } else if (
        /expired|rotate|mismatch|permission-denied|insufficient permissions|not currently open|invalid qr|invalid/i.test(
          msg
        )
      ) {
        setOutcome({ kind: 'expired', detail: msg });
      } else {
        setOutcome({ kind: 'error', detail: msg });
      }
    } finally {
      setBusy(false);
    }
  };

  const startCamera = async () => {
    setOutcome(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setOutcome({ kind: 'camera_blocked' });
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      setCameraActive(true);
      window.setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play();
        }
      }, 50);
    } catch {
      setOutcome({ kind: 'camera_blocked' });
    }
  };

  useEffect(() => {
    if (!cameraActive) return;
    let rafId = 0;
    const scanFrame = () => {
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (video && canvas && video.readyState === video.HAVE_ENOUGH_DATA && !busy) {
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const code = jsQR(imageData.data, imageData.width, imageData.height);
          if (code?.data) {
            stopCamera();
            void submitToken(code.data);
            return;
          }
        }
      }
      rafId = window.requestAnimationFrame(scanFrame);
    };
    rafId = window.requestAnimationFrame(scanFrame);
    return () => window.cancelAnimationFrame(rafId);
  }, [busy, cameraActive]);

  const stats = useMemo(() => {
    const present = data.records.filter((r) => r.status === 'present').length;
    const late = data.records.filter((r) => r.status === 'late').length;
    const absent = data.records.filter((r) => r.status === 'absent').length;
    const leave = data.records.filter((r) => r.status === 'leave').length;
    const countable = present + late + absent;
    const rate = countable === 0 ? null : Math.round(((present + late) / countable) * 100);
    return { countable, present, late, absent, leave, rate };
  }, [data.records]);

  const totalPages = Math.max(1, Math.ceil(data.records.length / PAGE_SIZE));
  const pagedRecords = data.records.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  if (!profile) return null;

  const renderOutcomeCard = () => {
    if (!outcome) return null;

    if (outcome.kind === 'success') {
      return (
        <div
          role="status"
          className="p-4 rounded-[16px] bg-present-soft border border-present/40 space-y-2 rc-animate-confirm"
        >
          <div className="flex items-start gap-3">
            <CheckCircle2 className="w-6 h-6 shrink-0 text-present mt-0.5" aria-hidden="true" />
            <div className="space-y-1">
              <p className="font-display text-[17px] font-bold text-present-ink">
                {t.checkin.stateSuccessTitle}
              </p>
              <p className="text-[14px] text-ink leading-relaxed">
                {t.checkin.stateSuccessNext.replace('{className}', outcome.className)}
              </p>
            </div>
          </div>
        </div>
      );
    }

    if (outcome.kind === 'late') {
      return (
        <div
          role="status"
          className="p-4 rounded-[16px] bg-late-soft border border-late/40 space-y-2 rc-animate-confirm"
        >
          <div className="flex items-start gap-3">
            <Clock className="w-6 h-6 shrink-0 text-late mt-0.5" aria-hidden="true" />
            <div className="space-y-1">
              <p className="font-display text-[17px] font-bold text-late-ink">
                {t.checkin.stateLateTitle}
              </p>
              <p className="text-[14px] text-ink leading-relaxed">
                {t.checkin.stateLateNext.replace('{className}', outcome.className)}
              </p>
            </div>
          </div>
        </div>
      );
    }

    if (outcome.kind === 'expired') {
      return (
        <div
          role="alert"
          className="p-4 rounded-[16px] bg-late-soft border border-late/40 space-y-3"
        >
          <div className="flex items-start gap-3">
            <RefreshCw className="w-6 h-6 shrink-0 text-late mt-0.5" aria-hidden="true" />
            <div className="space-y-1">
              <p className="font-display text-[17px] font-bold text-late-ink">
                {t.checkin.stateExpiredTitle}
              </p>
              <p className="text-[14px] text-ink leading-relaxed">{t.checkin.stateExpiredNext}</p>
            </div>
          </div>
          <Button size="sm" onClick={() => void startCamera()}>
            <Camera className="w-4 h-4" />
            <span>{t.checkin.scanAgain}</span>
          </Button>
        </div>
      );
    }

    if (outcome.kind === 'camera_blocked') {
      return (
        <div
          role="alert"
          className="p-4 rounded-[16px] bg-absent-soft border border-absent/35 space-y-3"
        >
          <div className="flex items-start gap-3">
            <CameraOff className="w-6 h-6 shrink-0 text-absent mt-0.5" aria-hidden="true" />
            <div className="space-y-1">
              <p className="font-display text-[17px] font-bold text-absent-ink">
                {t.checkin.stateCameraBlockedTitle}
              </p>
              <p className="text-[14px] text-ink leading-relaxed">
                {t.checkin.stateCameraBlockedNext}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" onClick={() => void startCamera()}>
              <Camera className="w-4 h-4" />
              <span>{t.checkin.tryCameraAgain}</span>
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => manualInputRef.current?.focus()}
            >
              <Keyboard className="w-4 h-4" />
              <span>{t.checkin.useManualCode}</span>
            </Button>
          </div>
        </div>
      );
    }

    if (outcome.kind === 'already') {
      return (
        <div
          role="status"
          className="p-4 rounded-[16px] bg-leave-soft border border-leave/35 space-y-1"
        >
          <div className="flex items-start gap-3">
            <CheckCircle2 className="w-6 h-6 shrink-0 text-leave mt-0.5" aria-hidden="true" />
            <div className="space-y-1">
              <p className="font-display text-[17px] font-bold text-leave-ink">
                {t.checkin.stateAlreadyTitle}
              </p>
              <p className="text-[14px] text-ink leading-relaxed">{t.checkin.stateAlreadyNext}</p>
            </div>
          </div>
        </div>
      );
    }

    return (
      <div
        role="alert"
        className="p-4 rounded-[16px] bg-absent-soft border border-absent/35 space-y-3"
      >
        <div className="flex items-start gap-3">
          <AlertCircle className="w-6 h-6 shrink-0 text-absent mt-0.5" aria-hidden="true" />
          <div className="space-y-1">
            <p className="font-display text-[17px] font-bold text-absent-ink">
              {t.checkin.stateErrorTitle}
            </p>
            <p className="text-[14px] text-ink leading-relaxed">{t.checkin.stateErrorNext}</p>
            {outcome.detail && (
              <p className="text-[14px] text-ink-muted">{outcome.detail}</p>
            )}
          </div>
        </div>
        <Button size="sm" variant="secondary" onClick={() => void startCamera()}>
          <Camera className="w-4 h-4" />
          <span>{t.checkin.scanAgain}</span>
        </Button>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <div className="grid lg:grid-cols-12 gap-6">
        <Card className="lg:col-span-7 p-5 space-y-5">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-[12px] bg-violet-soft text-violet-ink border border-line flex items-center justify-center shrink-0">
              <QrCode className="w-6 h-6" />
            </div>
            <div>
              <h2 className="font-display text-[20px] font-bold">{t.checkin.title}</h2>
              <p className="text-[15px] text-ink-muted">{t.checkin.subtitle}</p>
            </div>
          </div>

          {renderOutcomeCard()}

          <div className="space-y-3">
            {cameraActive ? (
              <div className="space-y-3">
                <div className="relative rounded-[16px] overflow-hidden bg-bar-bg aspect-video border border-line">
                  <video ref={videoRef} className="w-full h-full object-cover" playsInline muted />
                  <canvas ref={canvasRef} className="hidden" />
                </div>
                <Button variant="secondary" onClick={stopCamera} className="w-full">
                  <CameraOff className="w-4 h-4" />
                  <span>{t.checkin.stopCamera}</span>
                </Button>
              </div>
            ) : (
              <Button size="lg" onClick={() => void startCamera()} className="w-full">
                <Camera className="w-5 h-5" />
                <span>{t.checkin.startCamera}</span>
              </Button>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submitToken(tokenInput);
            }}
            className="pt-4 border-t border-line space-y-3"
          >
            <Input
              ref={manualInputRef}
              label={t.checkin.manualTokenLabel}
              placeholder='{"sessionId":"...","code":"..."}'
              value={tokenInput}
              onChange={(e) => setTokenInput(e.target.value)}
            />
            <Button type="submit" variant="success" disabled={busy || !tokenInput.trim()} className="w-full">
              <ShieldCheck className="w-4 h-4" />
              <span>{t.checkin.submitCheckIn}</span>
            </Button>
          </form>
        </Card>

        <Card className="lg:col-span-5 p-5 space-y-4">
          <h2 className="font-display text-[18px] font-bold">{t.checkin.overallRate}</h2>
          <div className="p-5 rounded-[16px] bg-violet-soft border border-violet/25">
            <p className="font-display text-[40px] font-extrabold text-violet-ink tabular-nums leading-none">
              {stats.rate !== null ? `${stats.rate}%` : '—'}
            </p>
            <p className="text-[14px] text-ink-muted mt-2 tabular-nums">
              {t.checkin.requiredThreshold}: {data.settings.lowAttendanceThreshold}%
            </p>
          </div>
          <div className="grid grid-cols-2 gap-3 text-[15px]">
            <div className="p-3.5 rounded-[12px] border border-line bg-surface">
              <span className="block text-[14px] text-ink-muted">{t.status.present}</span>
              <span className="font-display text-[24px] font-bold text-present-ink tabular-nums">{stats.present}</span>
            </div>
            <div className="p-3.5 rounded-[12px] border border-line bg-surface">
              <span className="block text-[14px] text-ink-muted">{t.status.late}</span>
              <span className="font-display text-[24px] font-bold text-late-ink tabular-nums">{stats.late}</span>
            </div>
            <div className="p-3.5 rounded-[12px] border border-line bg-surface">
              <span className="block text-[14px] text-ink-muted">{t.status.absent}</span>
              <span className="font-display text-[24px] font-bold text-absent-ink tabular-nums">{stats.absent}</span>
            </div>
            <div className="p-3.5 rounded-[12px] border border-line bg-surface">
              <span className="block text-[14px] text-ink-muted">{t.status.leave}</span>
              <span className="font-display text-[24px] font-bold text-leave-ink tabular-nums">{stats.leave}</span>
            </div>
          </div>
        </Card>
      </div>

      {/* Attendance History */}
      <Card className="p-5 space-y-4">
        <h2 className="font-display text-[18px] font-bold">{t.checkin.myHistory}</h2>
        {error && <ErrorBanner message={error} onRetry={() => void refresh()} />}
        {loading ? (
          <LoadingSkeleton rows={4} />
        ) : pagedRecords.length === 0 ? (
          <EmptyState
            icon={<QrCode className="w-6 h-6" />}
            title={t.checkin.noHistoryTitle}
            description={t.checkin.noHistoryDesc}
          />
        ) : (
          <>
            <div className="space-y-2.5">
              {pagedRecords.map((rec) => (
                <div
                  key={rec.id}
                  className="p-4 rounded-[12px] border border-line bg-surface flex flex-wrap items-center justify-between gap-3"
                >
                  <div>
                    <p className="font-bold text-[16px] text-ink">
                      {rec.className} — {rec.subjectName}
                    </p>
                    <p className="text-[14px] text-ink-muted tabular-nums">
                      {rec.date} · {rec.method.toUpperCase()}
                    </p>
                  </div>
                  <StatusBadge status={rec.status} />
                </div>
              ))}
            </div>
            <PaginationBar page={page} totalPages={totalPages} totalItems={data.records.length} onPageChange={setPage} />
          </>
        )}
      </Card>
    </div>
  );
};
