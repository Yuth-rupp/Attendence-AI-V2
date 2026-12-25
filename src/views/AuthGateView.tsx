import React, { useState } from 'react';
import {
  Ban,
  BookOpenCheck,
  CalendarCheck2,
  FlaskConical,
  GraduationCap,
  Languages,
  LogOut,
  Moon,
  QrCode,
  ShieldAlert,
  Sun,
  UserRound,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useTheme } from '../contexts/ThemeContext';
import type { AttendanceStatus, UserRole } from '../types/models';
import {
  BentoCard,
  Button,
  Card,
  ErrorBanner,
  RollStrip,
  type RollStripEntry,
  StatusBadge,
  triggerHaptic,
} from '../components/ui/DesignSystem';

const INITIAL_PREVIEW_ENTRIES: RollStripEntry[] = [
  { id: 'p1', label: 'Dara Sok', status: 'present' },
  { id: 'p2', label: 'Sreyneath Lim', status: 'present' },
  { id: 'p3', label: 'Vanna Meas', status: 'present' },
  { id: 'p4', label: 'Bora Kem', status: 'late' },
  { id: 'p5', label: 'Sophea Chann', status: 'present' },
  { id: 'p6', label: 'Rithy Phan', status: 'present' },
  { id: 'p7', label: 'Kanya Ouk', status: 'leave' },
  { id: 'p8', label: 'Visal Nhem', status: 'present' },
  { id: 'p9', label: 'Maly Ros', status: 'absent' },
  { id: 'p10', label: 'Sovann Pich', status: 'present' },
  { id: 'p11', label: 'Chantra Ly', status: 'unmarked' },
  { id: 'p12', label: 'Piseth Heng', status: 'unmarked' },
];

const CYCLE_ORDER: Array<AttendanceStatus | 'unmarked'> = ['present', 'late', 'absent', 'leave'];

export const AuthGateView: React.FC = () => {
  const { accessState, authError, firebaseUser, signInWithGoogle, signOut, enterDemoMode } = useAuth();
  const { lang, setLang, t } = useLanguage();
  const { theme, toggleTheme } = useTheme();
  const [busy, setBusy] = useState(false);
  const [previewEntries, setPreviewEntries] = useState<RollStripEntry[]>(INITIAL_PREVIEW_ENTRIES);
  const [recentPreviewId, setRecentPreviewId] = useState<string | null>(null);

  const handleGoogle = async () => {
    setBusy(true);
    try {
      await signInWithGoogle();
    } finally {
      setBusy(false);
    }
  };

  const handleTogglePreviewBlock = (id: string) => {
    triggerHaptic(10);
    setPreviewEntries((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        const idx = CYCLE_ORDER.indexOf(item.status ?? 'unmarked');
        const nextStatus = CYCLE_ORDER[(idx + 1) % CYCLE_ORDER.length];
        return { ...item, status: nextStatus };
      })
    );
    setRecentPreviewId(id);
    window.setTimeout(() => {
      setRecentPreviewId((cur) => (cur === id ? null : cur));
    }, 240);
  };

  if (accessState === 'loading') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-paper p-6">
        <div className="flex flex-col items-center gap-4">
          <div className="w-12 h-12 rounded-[16px] bg-violet flex items-center justify-center text-white rc-shadow-card">
            <GraduationCap className="w-7 h-7" />
          </div>
          <p className="text-[16px] font-semibold text-ink">{t.common.loading}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-paper text-ink rc-bg-grid">
      <header className="flex items-center justify-between px-4 sm:px-8 py-4 max-w-6xl w-full mx-auto">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-[14px] bg-violet text-white flex items-center justify-center shrink-0 rc-shadow-card">
            <GraduationCap className="w-6 h-6" />
          </div>
          <div>
            <span className="block font-display text-[19px] font-extrabold text-ink leading-tight">
              {t.appName}
            </span>
            <span className="block text-[13px] font-medium text-ink-muted">{t.tagline}</span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setLang(lang === 'en' ? 'km' : 'en')}
            aria-label={t.common.languageLabel}
            className="rounded-full"
          >
            <Languages className="w-4 h-4" />
            <span>{lang === 'en' ? 'ភាសាខ្មែរ' : 'English'}</span>
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? t.common.lightMode : t.common.darkMode}
            className="rounded-full"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </Button>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 sm:px-8 py-6 sm:py-10">
        {accessState === 'denied' ? (
          <Card className="max-w-md w-full p-6 sm:p-8 space-y-4 text-center">
            <div className="w-14 h-14 mx-auto rounded-[16px] bg-late-soft text-late border border-late/30 flex items-center justify-center">
              <ShieldAlert className="w-7 h-7" />
            </div>
            <h1 className="font-display text-[22px] font-bold text-ink">
              {t.accessNotGrantedTitle}
            </h1>
            {firebaseUser?.email && (
              <p className="text-[14px] font-medium px-3 py-1.5 rounded-full bg-surface-subtle text-ink inline-block border border-line">
                {firebaseUser.email}
              </p>
            )}
            <p className="text-[15px] text-ink-muted leading-relaxed">
              {t.accessNotGrantedBody}
            </p>
            {authError && <ErrorBanner message={authError} />}
            <div className="pt-2">
              <Button variant="secondary" onClick={() => void signOut()} className="w-full">
                <LogOut className="w-4 h-4" />
                <span>{t.signOut}</span>
              </Button>
            </div>
          </Card>
        ) : accessState === 'deactivated' ? (
          <Card className="max-w-md w-full p-6 sm:p-8 space-y-4 text-center">
            <div className="w-14 h-14 mx-auto rounded-[16px] bg-absent-soft text-absent border border-absent/30 flex items-center justify-center">
              <Ban className="w-7 h-7" />
            </div>
            <h1 className="font-display text-[22px] font-bold text-ink">
              {t.accountDeactivatedTitle}
            </h1>
            <p className="text-[15px] text-ink-muted leading-relaxed">
              {t.accountDeactivatedBody}
            </p>
            <Button variant="secondary" onClick={() => void signOut()} className="w-full">
              <LogOut className="w-4 h-4" />
              <span>{t.signOut}</span>
            </Button>
          </Card>
        ) : (
          <div className="max-w-6xl w-full space-y-5">
            {authError && <ErrorBanner message={authError} />}

            <div className="grid lg:grid-cols-12 gap-6 items-start">
              {/* Left Column: Asymmetric Bento Hero + Interactive RollStrip + Feature Micro-Tiles */}
              <div className="lg:col-span-7 space-y-5">
                <div className="space-y-3">
                  <div className="inline-flex items-center gap-2">
                    <StatusBadge status="live" />
                    <span className="text-[14px] font-semibold text-ink-muted">{t.appName}</span>
                  </div>
                  <h1 className="font-display text-[36px] sm:text-[46px] font-extrabold text-ink leading-[1.08]">
                    {t.tagline}
                  </h1>
                  <p className="text-[16px] sm:text-[17px] text-ink-muted leading-relaxed max-w-2xl">
                    {t.auth.productSummary}
                  </p>
                </div>

                {/* Interactive Mini RollStrip Preview Bento Tile */}
                <BentoCard variant="live" className="p-5 space-y-3.5 rc-hero-glow">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-display text-[17px] font-extrabold text-ink">
                        {t.auth.livePreviewTitle}
                      </p>
                      <p className="text-[13px] font-medium text-ink-muted">
                        {t.auth.livePreviewHint}
                      </p>
                    </div>
                    <StatusBadge status="live" />
                  </div>
                  <RollStrip
                    entries={previewEntries}
                    showLegend
                    recentId={recentPreviewId}
                    onSelectEntry={handleTogglePreviewBlock}
                  />
                </BentoCard>

                {/* 3 Feature Bento Micro-Tiles */}
                <div className="grid sm:grid-cols-3 gap-3.5">
                  <BentoCard className="p-4 space-y-2">
                    <div className="w-9 h-9 rounded-[11px] bg-violet-soft text-violet-ink flex items-center justify-center border border-violet/20">
                      <QrCode className="w-5 h-5" aria-hidden="true" />
                    </div>
                    <p className="font-display text-[15px] font-bold text-ink">
                      {t.auth.featureQrTitle}
                    </p>
                    <p className="text-[13px] text-ink-muted leading-snug">
                      {t.auth.featureQrDesc}
                    </p>
                  </BentoCard>

                  <BentoCard className="p-4 space-y-2">
                    <div className="w-9 h-9 rounded-[11px] bg-present-soft text-present-ink flex items-center justify-center border border-present/25">
                      <Languages className="w-5 h-5" aria-hidden="true" />
                    </div>
                    <p className="font-display text-[15px] font-bold text-ink">
                      {t.auth.featureBilingualTitle}
                    </p>
                    <p className="text-[13px] text-ink-muted leading-snug">
                      {t.auth.featureBilingualDesc}
                    </p>
                  </BentoCard>

                  <BentoCard className="p-4 space-y-2">
                    <div className="w-9 h-9 rounded-[11px] bg-leave-soft text-leave-ink flex items-center justify-center border border-leave/25">
                      <CalendarCheck2 className="w-5 h-5" aria-hidden="true" />
                    </div>
                    <p className="font-display text-[15px] font-bold text-ink">
                      {t.auth.featureTimetableTitle}
                    </p>
                    <p className="text-[13px] text-ink-muted leading-snug">
                      {t.auth.featureTimetableDesc}
                    </p>
                  </BentoCard>
                </div>
              </div>

              {/* Right Column: Elevated College Sign-In + Prominent Live Demo */}
              <div className="lg:col-span-5 space-y-4">
                <BentoCard variant="hero" className="p-6 space-y-4">
                  <div className="flex items-start gap-3">
                    <div className="w-11 h-11 rounded-[14px] bg-violet text-white flex items-center justify-center shrink-0 rc-shadow-card">
                      <GraduationCap className="w-6 h-6" />
                    </div>
                    <div className="space-y-1">
                      <h2 className="font-display text-[20px] font-bold text-ink leading-tight">
                        {t.auth.collegeSignInTitle}
                      </h2>
                      <p className="text-[14px] text-ink-muted leading-relaxed">
                        {t.auth.collegeSignInDesc}
                      </p>
                    </div>
                  </div>

                  <Button
                    size="lg"
                    onClick={() => void handleGoogle()}
                    disabled={busy}
                    className="w-full"
                  >
                    <svg className="w-5 h-5" viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        fill="currentColor"
                        d="M21.35 11.1h-9.18v2.92h5.27c-.23 1.24-.94 2.29-2 3v2.49h3.24c1.9-1.75 2.99-4.33 2.99-7.4 0-.34-.03-.68-.08-1.01z"
                      />
                      <path
                        fill="currentColor"
                        d="M12.17 22c2.7 0 4.97-.9 6.63-2.44l-3.24-2.49c-.9.6-2.05.96-3.39.96-2.61 0-4.82-1.76-5.61-4.13H3.21v2.58A10 10 0 0 0 12.17 22z"
                      />
                      <path
                        fill="currentColor"
                        d="M6.56 13.9a5.98 5.98 0 0 1 0-3.8V7.52H3.21a10 10 0 0 0 0 8.96l3.35-2.58z"
                      />
                      <path
                        fill="currentColor"
                        d="M12.17 5.97c1.47 0 2.79.51 3.83 1.5l2.87-2.87C17.13 2.98 14.87 2 12.17 2a10 10 0 0 0-8.96 5.52l3.35 2.58c.79-2.37 3-4.13 5.61-4.13z"
                      />
                    </svg>
                    <span>{busy ? t.signingIn : t.signInWithGoogle}</span>
                  </Button>

                  <p className="text-[13px] text-ink-muted leading-snug">
                    {t.auth.inviteOnlyNote}
                  </p>
                </BentoCard>

                {/* Try the Live Demo — Equally Prominent */}
                <BentoCard variant="hero" className="p-6 space-y-4">
                  <div className="flex items-start gap-3">
                    <div className="w-11 h-11 rounded-[14px] bg-lime text-lime-ink border border-lime-border flex items-center justify-center shrink-0">
                      <FlaskConical className="w-6 h-6" />
                    </div>
                    <div className="space-y-1">
                      <h2 className="font-display text-[20px] font-bold text-ink leading-tight">
                        {t.auth.tryDemoTitle}
                      </h2>
                      <p className="text-[14px] text-ink-muted leading-relaxed">
                        {t.auth.tryDemoDesc}
                      </p>
                    </div>
                  </div>

                  <div className="grid sm:grid-cols-2 gap-2.5">
                    <Button
                      size="lg"
                      variant="lime"
                      onClick={() => enterDemoMode('lecturer')}
                      className="w-full"
                    >
                      <BookOpenCheck className="w-5 h-5" />
                      <span>{t.auth.enterAsLecturer}</span>
                    </Button>
                    <Button
                      size="lg"
                      variant="secondary"
                      onClick={() => enterDemoMode('student')}
                      className="w-full"
                    >
                      <UserRound className="w-5 h-5" />
                      <span>{t.auth.enterAsStudent}</span>
                    </Button>
                  </div>

                  <div className="pt-2 border-t border-line flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[13px] font-medium text-ink-muted">
                      {t.auth.moreRolesLabel}
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {(['admin', 'hod', 'class_monitor'] as UserRole[]).map((role) => (
                        <button
                          key={role}
                          type="button"
                          onClick={() => enterDemoMode(role)}
                          className="min-h-[36px] px-3 py-1 rounded-full bg-surface-subtle hover:bg-violet-soft hover:text-violet-ink border border-line text-[13px] font-semibold text-ink transition-colors cursor-pointer active:scale-[0.97]"
                        >
                          {t.roles[role]}
                        </button>
                      ))}
                    </div>
                  </div>
                </BentoCard>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
