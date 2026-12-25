import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Bell,
  CalendarDays,
  CheckSquare,
  ClipboardList,
  Download,
  FileCheck2,
  FlaskConical,
  GraduationCap,
  HelpCircle,
  Languages,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  MoreHorizontal,
  QrCode,
  Settings,
  ShieldCheck,
  Sun,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useData } from '../../contexts/DataContext';
import { useLanguage } from '../../contexts/LanguageContext';
import { useTheme } from '../../contexts/ThemeContext';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import type { NavTab, UserRole } from '../../types/models';
import { Button, OfflineIndicator, RoleGuideModal } from '../ui/DesignSystem';

interface NavItem {
  id: NavTab;
  labelKey: keyof typeof import('../../i18n/translations').translations.en.nav;
  icon: React.FC<{ className?: string }>;
  roles: UserRole[];
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', labelKey: 'dashboard', icon: LayoutDashboard, roles: ['admin', 'hod', 'lecturer', 'class_monitor', 'student'] },
  { id: 'attendance', labelKey: 'attendance', icon: CheckSquare, roles: ['admin', 'hod', 'lecturer', 'class_monitor'] },
  { id: 'checkin', labelKey: 'checkin', icon: QrCode, roles: ['student'] },
  { id: 'timetable', labelKey: 'timetable', icon: CalendarDays, roles: ['admin', 'hod', 'lecturer', 'class_monitor', 'student'] },
  { id: 'leave', labelKey: 'leave', icon: FileCheck2, roles: ['admin', 'hod', 'lecturer', 'student'] },
  { id: 'reports', labelKey: 'reports', icon: BarChart3, roles: ['admin', 'hod', 'lecturer'] },
  { id: 'students', labelKey: 'students', icon: Users, roles: ['admin', 'hod', 'lecturer'] },
  { id: 'admin', labelKey: 'admin', icon: ShieldCheck, roles: ['admin'] },
  { id: 'audit', labelKey: 'audit', icon: ClipboardList, roles: ['admin'] },
  { id: 'notifications', labelKey: 'notifications', icon: Bell, roles: ['admin', 'hod', 'lecturer', 'class_monitor', 'student'] },
  { id: 'settings', labelKey: 'settings', icon: Settings, roles: ['admin', 'hod', 'lecturer', 'class_monitor', 'student'] },
];

// Exactly 4 primary bottom-nav items per role; all remaining role pages live in the "More" sheet.
const MOBILE_PRIMARY_TABS: Record<UserRole, NavTab[]> = {
  admin: ['dashboard', 'attendance', 'timetable', 'admin'],
  hod: ['dashboard', 'attendance', 'timetable', 'leave'],
  lecturer: ['dashboard', 'attendance', 'timetable', 'leave'],
  class_monitor: ['dashboard', 'attendance', 'timetable', 'settings'],
  student: ['dashboard', 'checkin', 'timetable', 'leave'],
};

function formatShortDate(dateIso: string, hm: string, lang: 'en' | 'km'): string {
  try {
    const parsed = new Date(`${dateIso}T12:00:00+07:00`);
    if (Number.isNaN(parsed.getTime())) return `${dateIso} · ${hm}`;
    const formatted = new Intl.DateTimeFormat(lang === 'km' ? 'km-KH' : 'en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      timeZone: 'Asia/Phnom_Penh',
    }).format(parsed);
    return `${formatted} · ${hm}`;
  } catch {
    return `${dateIso} · ${hm}`;
  }
}

export const AppShell: React.FC<{
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  children: React.ReactNode;
}> = ({ activeTab, onSelectTab, children }) => {
  const { profile, signOut, isDemoMode, switchDemoRole, exitDemoMode, updateOwnPreferences } = useAuth();
  const { data, serverTime } = useData();
  const { lang, setLang, t } = useLanguage();
  const { theme, toggleTheme } = useTheme();
  const { canInstall, install } = usePWAInstall();

  const [guideOpen, setGuideOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const visibleNav = useMemo(
    () => (profile ? NAV_ITEMS.filter((item) => item.roles.includes(profile.role)) : []),
    [profile]
  );

  const { primaryMobileNav, overflowMobileNav } = useMemo(() => {
    if (!profile) return { primaryMobileNav: [] as NavItem[], overflowMobileNav: [] as NavItem[] };
    const primaryOrder = MOBILE_PRIMARY_TABS[profile.role];
    const primary = primaryOrder
      .map((id) => visibleNav.find((item) => item.id === id))
      .filter((item): item is NavItem => Boolean(item));
    const primarySet = new Set(primary.map((item) => item.id));
    const overflow = visibleNav.filter((item) => !primarySet.has(item.id));
    return { primaryMobileNav: primary, overflowMobileNav: overflow };
  }, [profile, visibleNav]);

  const unreadCount = useMemo(() => data.notifications.filter((n) => !n.read).length, [data.notifications]);

  const shortDateText = useMemo(
    () => formatShortDate(serverTime.date, serverTime.hm, lang),
    [serverTime.date, serverTime.hm, lang]
  );

  useEffect(() => {
    if (!menuOpen && !moreOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
        setMoreOpen(false);
      }
    };
    const onPointerDown = (e: MouseEvent) => {
      if (menuOpen && menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onPointerDown);
    };
  }, [menuOpen, moreOpen]);

  if (!profile) return null;

  const activeItem = visibleNav.find((n) => n.id === activeTab) ?? visibleNav[0];
  const isOverflowActive = overflowMobileNav.some((item) => item.id === activeTab);

  const handleCloseGuide = () => {
    setGuideOpen(false);
    if (!profile.guideDismissed) {
      void updateOwnPreferences({ guideDismissed: true });
    }
  };

  const handleSelectNav = (tab: NavTab) => {
    onSelectTab(tab);
    setMoreOpen(false);
    setMenuOpen(false);
  };

  return (
    <div className="min-h-screen flex flex-col bg-paper text-ink">
      <OfflineIndicator />

      {/* Slim one-line Demo Mode bar (non-sticky so sticky chrome stays compact on 390px) */}
      {isDemoMode && (
        <div
          role="region"
          aria-label={t.demoModeBanner}
          title={t.demoModeBanner}
          className="bg-bar-bg text-bar-ink min-h-[44px] px-3 sm:px-6 flex items-center justify-between gap-2 border-b border-line-strong"
        >
          <div className="flex items-center gap-1.5 min-w-0 text-[14px]">
            <FlaskConical className="w-4 h-4 text-lime shrink-0" aria-hidden="true" />
            <span className="font-bold whitespace-nowrap">{t.demoModeShort}</span>
            <span className="hidden md:inline text-bar-muted whitespace-nowrap truncate">
              · {t.demoModeShortDesc}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <select
              id="demo-role-select"
              aria-label={t.demoRoleSwitch}
              value={profile.role}
              onChange={(e) => {
                const nextRole = e.target.value as UserRole;
                switchDemoRole(nextRole);
                handleSelectNav('dashboard');
              }}
              className="min-h-[44px] max-w-[165px] sm:max-w-[210px] px-2 bg-white/10 hover:bg-white/15 text-bar-ink border-x border-white/15 text-[14px] font-semibold cursor-pointer"
            >
              <option value="admin" className="bg-surface text-ink">
                {t.roles.admin}
              </option>
              <option value="hod" className="bg-surface text-ink">
                {t.roles.hod}
              </option>
              <option value="lecturer" className="bg-surface text-ink">
                {t.roles.lecturer}
              </option>
              <option value="class_monitor" className="bg-surface text-ink">
                {t.roles.class_monitor}
              </option>
              <option value="student" className="bg-surface text-ink">
                {t.roles.student}
              </option>
            </select>
            <button
              type="button"
              onClick={exitDemoMode}
              className="min-h-[44px] px-2.5 sm:px-3 text-bar-ink hover:bg-white/15 rounded-[8px] text-[14px] font-semibold whitespace-nowrap cursor-pointer"
            >
              <span className="sm:hidden">{t.exitDemoShort}</span>
              <span className="hidden sm:inline">{t.exitDemo}</span>
            </button>
          </div>
        </div>
      )}

      <div className="flex-1 flex min-h-0">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:flex lg:flex-col lg:w-64 shrink-0 bg-surface border-r border-line">
          <div className="p-5 flex items-center gap-3 border-b border-line">
            <div className="w-10 h-10 rounded-[12px] bg-violet text-white flex items-center justify-center shrink-0">
              <GraduationCap className="w-6 h-6" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="font-display text-[18px] font-extrabold text-ink truncate leading-tight">{t.appName}</p>
              <p className="text-[14px] text-ink-muted truncate">{t.roles[profile.role]}</p>
            </div>
          </div>

          <nav aria-label="Primary navigation" className="flex-1 p-3 space-y-1 overflow-y-auto">
            {visibleNav.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectNav(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`w-full min-h-[44px] flex items-center justify-between px-3.5 py-2.5 rounded-[12px] text-[15px] font-semibold transition-colors cursor-pointer ${
                    isActive ? 'bg-violet text-white' : 'text-ink hover:bg-surface-subtle'
                  }`}
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <Icon className="w-5 h-5 shrink-0" />
                    <span className="truncate">{t.nav[item.labelKey]}</span>
                  </span>
                  {item.id === 'notifications' && unreadCount > 0 && (
                    <span
                      className={`px-2 py-0.5 rounded-[8px] text-[14px] font-bold tabular-nums ${
                        isActive ? 'bg-white text-violet' : 'bg-absent text-white'
                      }`}
                    >
                      {unreadCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className="p-4 border-t border-line space-y-3">
            <div className="px-2">
              <p className="text-[14px] font-bold text-ink truncate">{profile.name}</p>
              <p className="text-[14px] text-ink-muted truncate">{profile.email}</p>
            </div>
            <Button variant="secondary" size="sm" onClick={() => void signOut()} className="w-full">
              <LogOut className="w-4 h-4" />
              <span>{t.signOut}</span>
            </Button>
          </div>
        </aside>

        {/* Main Content Column */}
        <div className="flex-1 flex flex-col min-w-0">
          {/* One compact header: page title + short one-line date, notifications, and menu (language, theme, help) */}
          <header className="sticky top-0 z-30 bg-surface border-b border-line px-3 sm:px-6 min-h-[56px] py-1.5 flex items-center justify-between gap-2">
            <div className="min-w-0 flex-1">
              <h1 className="font-display text-[18px] sm:text-[20px] font-extrabold text-ink truncate leading-snug">
                {activeItem ? t.nav[activeItem.labelKey] : t.appName}
              </h1>
              <p className="text-[14px] text-ink-muted leading-snug whitespace-nowrap truncate tabular-nums">
                {shortDateText}
              </p>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => handleSelectNav('notifications')}
                aria-label={t.nav.notifications}
                aria-current={activeTab === 'notifications' ? 'page' : undefined}
                className={`relative min-w-[44px] min-h-[44px] flex items-center justify-center rounded-[12px] border transition-colors cursor-pointer ${
                  activeTab === 'notifications'
                    ? 'bg-violet text-white border-violet'
                    : 'bg-surface text-ink border-line-strong hover:bg-surface-subtle'
                }`}
              >
                <Bell className="w-5 h-5" aria-hidden="true" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[20px] h-5 px-1 rounded-[8px] bg-absent text-white text-[14px] font-bold flex items-center justify-center leading-none tabular-nums">
                    {unreadCount}
                  </span>
                )}
              </button>

              <div className="relative" ref={menuRef}>
                <button
                  type="button"
                  onClick={() => setMenuOpen((prev) => !prev)}
                  aria-label={t.common.menu}
                  aria-expanded={menuOpen}
                  aria-haspopup="menu"
                  className={`min-w-[44px] min-h-[44px] flex items-center justify-center rounded-[12px] border transition-colors cursor-pointer ${
                    menuOpen
                      ? 'bg-violet-soft text-violet-ink border-violet'
                      : 'bg-surface text-ink border-line-strong hover:bg-surface-subtle'
                  }`}
                >
                  {menuOpen ? <X className="w-5 h-5" aria-hidden="true" /> : <Menu className="w-5 h-5" aria-hidden="true" />}
                </button>

                {menuOpen && (
                  <div
                    role="menu"
                    aria-label={t.common.menu}
                    className="absolute right-0 mt-2 w-64 bg-surface border border-line-strong rounded-[16px] p-1.5 z-40 space-y-1"
                  >
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setLang(lang === 'en' ? 'km' : 'en');
                        setMenuOpen(false);
                      }}
                      className="w-full min-h-[44px] px-3 py-2 rounded-[12px] flex items-center justify-between gap-2 text-[14px] font-semibold text-ink hover:bg-surface-subtle cursor-pointer"
                    >
                      <span className="flex items-center gap-2.5">
                        <Languages className="w-4 h-4 text-ink-muted shrink-0" aria-hidden="true" />
                        <span>{t.common.languageLabel}</span>
                      </span>
                      <span className="text-violet-ink font-bold">{lang === 'en' ? 'ភាសាខ្មែរ' : 'English'}</span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        toggleTheme();
                        setMenuOpen(false);
                      }}
                      className="w-full min-h-[44px] px-3 py-2 rounded-[12px] flex items-center justify-between gap-2 text-[14px] font-semibold text-ink hover:bg-surface-subtle cursor-pointer"
                    >
                      <span className="flex items-center gap-2.5">
                        {theme === 'dark' ? (
                          <Sun className="w-4 h-4 text-ink-muted shrink-0" aria-hidden="true" />
                        ) : (
                          <Moon className="w-4 h-4 text-ink-muted shrink-0" aria-hidden="true" />
                        )}
                        <span>{t.common.themeLabel}</span>
                      </span>
                      <span className="text-ink-muted">
                        {theme === 'dark' ? t.common.lightMode : t.common.darkMode}
                      </span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        setGuideOpen(true);
                      }}
                      className="w-full min-h-[44px] px-3 py-2 rounded-[12px] flex items-center gap-2.5 text-[14px] font-semibold text-ink hover:bg-surface-subtle cursor-pointer"
                    >
                      <HelpCircle className="w-4 h-4 text-ink-muted shrink-0" aria-hidden="true" />
                      <span>{t.common.helpGuide}</span>
                    </button>

                    {canInstall && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setMenuOpen(false);
                          void install();
                        }}
                        className="w-full min-h-[44px] px-3 py-2 rounded-[12px] flex items-center gap-2.5 text-[14px] font-semibold text-violet-ink hover:bg-violet-soft cursor-pointer"
                      >
                        <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>{t.common.installApp}</span>
                      </button>
                    )}

                    <div className="pt-1 mt-1 border-t border-line lg:hidden">
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setMenuOpen(false);
                          void signOut();
                        }}
                        className="w-full min-h-[44px] px-3 py-2 rounded-[12px] flex items-center gap-2.5 text-[14px] font-semibold text-absent-ink hover:bg-absent-soft cursor-pointer"
                      >
                        <LogOut className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>{t.signOut}</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </header>

          <main className="flex-1 p-4 sm:p-6 lg:p-8 pb-24 lg:pb-8 max-w-7xl w-full mx-auto">
            {children}
          </main>
        </div>
      </div>

      {/* Mobile Bottom Navigation: 4 primary items + "More" (labels never cut off in EN or KM) */}
      <nav
        aria-label="Mobile bottom navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-surface border-t border-line px-1 pt-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] grid grid-cols-5 items-stretch"
      >
        {primaryMobileNav.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelectNav(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`relative min-h-[54px] flex flex-col items-center justify-center gap-0.5 px-0.5 rounded-[12px] transition-colors cursor-pointer ${
                isActive ? 'text-violet-ink font-bold' : 'text-ink-muted font-medium hover:text-ink'
              }`}
            >
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute top-0 inset-x-4 h-[2.5px] rounded-full bg-violet"
                />
              )}
              <Icon className="w-5 h-5 shrink-0" aria-hidden="true" />
              <span className="text-[14px] leading-[1.25] whitespace-nowrap">
                {t.navShort[item.labelKey]}
              </span>
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => setMoreOpen((prev) => !prev)}
          aria-expanded={moreOpen}
          aria-haspopup="dialog"
          aria-label={t.navShort.more}
          className={`relative min-h-[54px] flex flex-col items-center justify-center gap-0.5 px-0.5 rounded-[12px] transition-colors cursor-pointer ${
            isOverflowActive || moreOpen ? 'text-violet-ink font-bold' : 'text-ink-muted font-medium hover:text-ink'
          }`}
        >
          {(isOverflowActive || moreOpen) && (
            <span
              aria-hidden="true"
              className="absolute top-0 inset-x-4 h-[2.5px] rounded-full bg-violet"
            />
          )}
          <MoreHorizontal className="w-5 h-5 shrink-0" aria-hidden="true" />
          <span className="text-[14px] leading-[1.25] whitespace-nowrap">{t.navShort.more}</span>
        </button>
      </nav>

      {/* Mobile "More" Drawer Sheet — reaches every remaining page for the user's role */}
      {moreOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden bg-ink/50 flex items-end"
          role="dialog"
          aria-modal="true"
          aria-label={t.common.morePages}
          onClick={(e) => {
            if (e.target === e.currentTarget) setMoreOpen(false);
          }}
        >
          <div className="w-full bg-surface border-t border-line rounded-t-[20px] p-4 pb-[max(1rem,env(safe-area-inset-bottom))] max-h-[80vh] overflow-y-auto space-y-3">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-line">
              <h2 className="font-display text-[18px] font-bold text-ink">{t.common.morePages}</h2>
              <button
                type="button"
                onClick={() => setMoreOpen(false)}
                aria-label={t.common.close}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-[12px] text-ink-muted hover:bg-surface-subtle cursor-pointer"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="space-y-1">
              {overflowMobileNav.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectNav(item.id)}
                    aria-current={isActive ? 'page' : undefined}
                    className={`w-full min-h-[48px] px-3.5 py-2.5 rounded-[12px] flex items-center justify-between gap-3 text-[15px] font-semibold transition-colors cursor-pointer ${
                      isActive ? 'bg-violet text-white' : 'text-ink hover:bg-surface-subtle'
                    }`}
                  >
                    <span className="flex items-center gap-3 min-w-0">
                      <Icon className="w-5 h-5 shrink-0" aria-hidden="true" />
                      <span>{t.nav[item.labelKey]}</span>
                    </span>
                    {item.id === 'notifications' && unreadCount > 0 && (
                      <span
                        className={`px-2 py-0.5 rounded-[8px] text-[14px] font-bold tabular-nums ${
                          isActive ? 'bg-white text-violet' : 'bg-absent text-white'
                        }`}
                      >
                        {unreadCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="pt-3 border-t border-line flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[14px] font-bold text-ink truncate">{profile.name}</p>
                <p className="text-[14px] text-ink-muted truncate">{t.roles[profile.role]}</p>
              </div>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setMoreOpen(false);
                  void signOut();
                }}
              >
                <LogOut className="w-4 h-4" />
                <span>{t.signOut}</span>
              </Button>
            </div>
          </div>
        </div>
      )}

      <RoleGuideModal open={guideOpen} role={profile.role} onClose={handleCloseGuide} />
    </div>
  );
};
