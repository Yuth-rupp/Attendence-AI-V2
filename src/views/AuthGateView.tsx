import React, { useState } from 'react';
import {
  Ban,
  BookOpenCheck,
  FlaskConical,
  GraduationCap,
  Languages,
  LogOut,
  Moon,
  ShieldAlert,
  Sun,
  UserRound,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useTheme } from '../contexts/ThemeContext';
import { Button, Card, ErrorBanner } from '../components/ui/DesignSystem';

export const AuthGateView: React.FC = () => {
  const { accessState, authError, firebaseUser, signInWithGoogle, signOut, enterDemoMode } = useAuth();
  const { lang, setLang, t } = useLanguage();
  const { theme, toggleTheme } = useTheme();
  const [busy, setBusy] = useState(false);

  const handleGoogle = async () => {
    setBusy(true);
    try {
      await signInWithGoogle();
    } finally {
      setBusy(false);
    }
  };

  if (accessState === 'loading') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-paper p-6">
        <div className="flex flex-col items-center gap-4">
          <div className="w-12 h-12 rounded-[14px] bg-violet flex items-center justify-center text-white">
            <GraduationCap className="w-7 h-7" />
          </div>
          <p className="text-[16px] font-semibold text-ink">{t.common.loading}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-paper text-ink">
      <header className="flex items-center justify-between px-4 sm:px-8 py-4 max-w-5xl w-full mx-auto">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-[12px] bg-violet text-white flex items-center justify-center shrink-0">
            <GraduationCap className="w-6 h-6" />
          </div>
          <div>
            <span className="block font-display text-[18px] font-bold text-ink leading-tight">
              {t.appName}
            </span>
            <span className="block text-[14px] text-ink-muted">{t.tagline}</span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setLang(lang === 'en' ? 'km' : 'en')}
            aria-label={t.common.languageLabel}
          >
            <Languages className="w-4 h-4" />
            <span>{lang === 'en' ? 'ភាសាខ្មែរ' : 'English'}</span>
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? t.common.lightMode : t.common.darkMode}
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </Button>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-8">
        {accessState === 'denied' ? (
          <Card className="max-w-md w-full p-6 sm:p-8 space-y-4 text-center">
            <div className="w-14 h-14 mx-auto rounded-[16px] bg-late-soft text-late border border-late/30 flex items-center justify-center">
              <ShieldAlert className="w-7 h-7" />
            </div>
            <h1 className="font-display text-[22px] font-bold text-ink">
              {t.accessNotGrantedTitle}
            </h1>
            {firebaseUser?.email && (
              <p className="text-[14px] font-medium px-3 py-1.5 rounded-[10px] bg-surface-subtle text-ink inline-block border border-line">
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
          <div className="max-w-3xl w-full space-y-6">
            <div className="text-center space-y-2.5 max-w-2xl mx-auto">
              <h1 className="font-display text-[32px] sm:text-[38px] font-extrabold text-ink tracking-tight leading-tight">
                {t.appName} — {t.tagline}
              </h1>
              <p className="text-[16px] text-ink-muted leading-relaxed">
                {t.auth.productSummary}
              </p>
            </div>

            {authError && <ErrorBanner message={authError} />}

            <div className="grid md:grid-cols-2 gap-5 items-stretch">
              {/* College Google Sign-In */}
              <Card className="p-6 flex flex-col justify-between gap-5">
                <div className="space-y-2">
                  <div className="w-11 h-11 rounded-[12px] bg-violet-soft text-violet-ink border border-line flex items-center justify-center">
                    <GraduationCap className="w-6 h-6" />
                  </div>
                  <h2 className="font-display text-[20px] font-bold text-ink">
                    {t.auth.collegeSignInTitle}
                  </h2>
                  <p className="text-[15px] text-ink-muted leading-relaxed">
                    {t.auth.collegeSignInDesc}
                  </p>
                </div>

                <div className="space-y-3">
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
                  <p className="text-[14px] text-ink-muted leading-snug">
                    {t.auth.inviteOnlyNote}
                  </p>
                </div>
              </Card>

              {/* Try the Demo — Equally Prominent */}
              <Card className="p-6 border-violet/35 flex flex-col justify-between gap-5">
                <div className="space-y-2">
                  <div className="w-11 h-11 rounded-[12px] bg-violet-soft text-violet-ink border border-line flex items-center justify-center">
                    <FlaskConical className="w-6 h-6" />
                  </div>
                  <h2 className="font-display text-[20px] font-bold text-ink">
                    {t.auth.tryDemoTitle}
                  </h2>
                  <p className="text-[15px] text-ink-muted leading-relaxed">
                    {t.auth.tryDemoDesc}
                  </p>
                </div>

                <div className="space-y-2.5">
                  <Button
                    size="lg"
                    variant="primary"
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
              </Card>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
