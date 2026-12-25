import React, { useMemo, useState } from 'react';
import { Bell, ClipboardList, Languages, Moon, Search, Shield, Sun } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useTheme } from '../contexts/ThemeContext';
import { markNotificationRead, saveSystemSettings } from '../lib/firestoreService';
import type { NavTab } from '../types/models';
import {
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  Input,
  LoadingSkeleton,
  PaginationBar,
  SuccessBanner,
  Textarea,
} from '../components/ui/DesignSystem';

export const NotificationsView: React.FC<{ onNavigate: (tab: NavTab) => void }> = ({ onNavigate }) => {
  const { isDemoMode } = useAuth();
  const { data, loading, error, refresh, mutateDemo } = useData();
  const { t } = useLanguage();

  const handleMarkRead = async (id: string) => {
    if (isDemoMode) {
      mutateDemo((p) => ({
        ...p,
        notifications: p.notifications.map((n) => (n.id === id ? { ...n, read: true } : n)),
      }));
      return;
    }
    await markNotificationRead(id);
    await refresh();
  };

  if (loading) return <LoadingSkeleton rows={4} />;

  return (
    <div className="space-y-4">
      {error && <ErrorBanner message={error} onRetry={() => void refresh()} />}
      {data.notifications.length === 0 ? (
        <EmptyState
          icon={<Bell className="w-6 h-6" />}
          title="No alerts yet"
          description="Approvals, low-attendance warnings, and unsubmitted session reminders will appear here."
        />
      ) : (
        <div className="space-y-3">
          {data.notifications.map((n) => (
            <Card
              key={n.id}
              className={`p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                !n.read ? 'border-violet/45 bg-violet-soft/45' : 'opacity-85'
              }`}
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-bold text-[16px] text-ink">{n.title}</p>
                  {!n.read && (
                    <span className="inline-flex items-center px-2 py-0.5 rounded-[8px] text-[14px] font-semibold bg-violet text-white">
                      {t.common.unread}
                    </span>
                  )}
                </div>
                <p className="text-[15px] text-ink-muted">{n.body}</p>
                <p className="text-[14px] text-ink-muted tabular-nums">{n.createdAt}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {n.linkTab && (
                  <Button variant="secondary" size="sm" onClick={() => onNavigate(n.linkTab!)}>
                    Open
                  </Button>
                )}
                {!n.read && (
                  <Button size="sm" onClick={() => void handleMarkRead(n.id)}>
                    Mark Read
                  </Button>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
};

const AUDIT_PAGE_SIZE = 15;

export const AuditLogView: React.FC = () => {
  const { profile } = useAuth();
  const { data, loading, error, refresh } = useData();
  const { t } = useLanguage();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.auditLogs.filter(
      (log) =>
        !q ||
        log.action.toLowerCase().includes(q) ||
        log.actorEmail.toLowerCase().includes(q) ||
        log.targetCollection.toLowerCase().includes(q) ||
        (log.reason ?? '').toLowerCase().includes(q)
    );
  }, [data.auditLogs, search]);

  if (!profile || profile.role !== 'admin') {
    return <ErrorBanner message="Audit logs are restricted to Administrators." />;
  }

  const totalPages = Math.max(1, Math.ceil(filtered.length / AUDIT_PAGE_SIZE));
  const paged = filtered.slice((page - 1) * AUDIT_PAGE_SIZE, page * AUDIT_PAGE_SIZE);

  return (
    <div className="space-y-5">
      <Card className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-[20px] font-bold">Immutable Audit Log</h2>
          <p className="text-[14px] text-ink-muted">
            Append-only history of user changes, session submissions, corrections, leave approvals, and exports.
          </p>
        </div>
        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-muted" />
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search actor, action, reason..."
            className="w-full min-h-[44px] pl-10 pr-3 rounded-[12px] border border-line-strong bg-surface text-ink text-[15px] placeholder:text-ink-muted/70"
          />
        </div>
      </Card>

      {error && <ErrorBanner message={error} onRetry={() => void refresh()} />}
      {loading ? (
        <LoadingSkeleton rows={5} />
      ) : paged.length === 0 ? (
        <EmptyState
          icon={<ClipboardList className="w-6 h-6" />}
          title="No audit entries found"
          description={
            search.trim()
              ? 'No audit entries match your search filter.'
              : 'Audited events will appear here automatically.'
          }
          action={
            search.trim() ? (
              <Button variant="secondary" size="sm" onClick={() => setSearch('')}>
                {t.attendance.clearSearch}
              </Button>
            ) : undefined
          }
        />
      ) : (
        <Card className="p-4 sm:p-5 space-y-3">
          {paged.map((log) => (
            <div
              key={log.id}
              className="p-3.5 rounded-[12px] border border-line bg-surface-subtle space-y-1.5 text-[14px]"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-violet-ink">{log.action}</span>
                <span className="text-[14px] text-ink-muted tabular-nums">{log.createdAt}</span>
              </div>
              <p className="text-ink-muted">
                <strong className="text-ink">{log.actorEmail}</strong> ({log.actorRole}) → <code className="text-ink">{log.targetCollection}/{log.targetId}</code>
              </p>
              {(log.oldValue || log.newValue) && (
                <p className="text-[14px] text-ink-muted break-all">
                  {log.oldValue ? `Old: ${log.oldValue} · ` : ''}
                  {log.newValue ? `New: ${log.newValue}` : ''}
                </p>
              )}
              {log.reason && <p className="text-[14px] font-semibold text-late-ink">Reason: {log.reason}</p>}
            </div>
          ))}
          <PaginationBar page={page} totalPages={totalPages} totalItems={filtered.length} onPageChange={setPage} />
        </Card>
      )}
    </div>
  );
};

export const SettingsView: React.FC = () => {
  const { profile, isDemoMode, updateOwnPreferences } = useAuth();
  const { data, refresh, mutateDemo, serverTime } = useData();
  const { lang, setLang, t } = useLanguage();
  const { theme, toggleTheme } = useTheme();

  const [displayName, setDisplayName] = useState(profile?.name ?? '');
  const [threshold, setThreshold] = useState(String(data.settings.lowAttendanceThreshold));
  const [retentionDays, setRetentionDays] = useState(String(data.settings.retentionDays));
  const [privacyEn, setPrivacyEn] = useState(data.settings.privacyNoticeEn);
  const [privacyKm, setPrivacyKm] = useState(data.settings.privacyNoticeKm);
  const [busy, setBusy] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  if (!profile) return null;

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrMsg(null);
    setSavedMsg(null);
    if (displayName.trim().length < 2) {
      setErrMsg('Display name must be at least 2 characters.');
      return;
    }
    setBusy(true);
    try {
      await updateOwnPreferences({ name: displayName.trim(), preferredLanguage: lang, theme });
      setSavedMsg('Profile preferences updated.');
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Unable to save profile.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveSystemSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrMsg(null);
    setSavedMsg(null);
    const nextSettings = {
      lowAttendanceThreshold: Math.max(50, Math.min(100, Number(threshold) || 80)),
      retentionDays: Math.max(90, Math.min(3650, Number(retentionDays) || 1095)),
      privacyNoticeEn: privacyEn.trim(),
      privacyNoticeKm: privacyKm.trim(),
      updatedAt: serverTime.iso,
      updatedByUid: profile.uid,
    };
    setBusy(true);
    try {
      if (isDemoMode) {
        mutateDemo((p) => ({ ...p, settings: nextSettings }));
      } else {
        await saveSystemSettings(profile, nextSettings, data.settings);
        await refresh();
      }
      setSavedMsg('College threshold, retention period, and privacy notice updated.');
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Unable to save system settings.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      {errMsg && <ErrorBanner message={errMsg} />}
      {savedMsg && <SuccessBanner message={savedMsg} />}

      <div className="grid md:grid-cols-2 gap-6">
        <Card className="p-5 space-y-4">
          <h2 className="text-[18px] font-bold">{t.settings.profileTitle}</h2>
          <form onSubmit={(e) => void handleSaveProfile(e)} className="space-y-4">
            <Input label="Display Name" value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
            <Input label="Verified Email" value={profile.email} disabled />
            <Input label="Assigned Role" value={t.roles[profile.role]} disabled />
            <Button type="submit" disabled={busy}>
              {t.common.save}
            </Button>
          </form>
        </Card>

        <Card className="p-5 space-y-4">
          <h2 className="text-[18px] font-bold">{t.settings.preferencesTitle}</h2>
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-3 p-3.5 rounded-[12px] border border-line bg-surface-subtle">
              <div>
                <p className="font-semibold text-[15px] text-ink">Language / ភាសា</p>
                <p className="text-[14px] text-ink-muted">{lang === 'en' ? 'English' : 'ភាសាខ្មែរ (Khmer)'}</p>
              </div>
              <Button variant="secondary" size="sm" onClick={() => setLang(lang === 'en' ? 'km' : 'en')}>
                <Languages className="w-4 h-4" />
                <span>{lang === 'en' ? 'Switch to ខ្មែរ' : 'Switch to EN'}</span>
              </Button>
            </div>

            <div className="flex items-center justify-between gap-3 p-3.5 rounded-[12px] border border-line bg-surface-subtle">
              <div>
                <p className="font-semibold text-[15px] text-ink">Theme</p>
                <p className="text-[14px] text-ink-muted">{theme === 'dark' ? t.common.darkMode : t.common.lightMode}</p>
              </div>
              <Button variant="secondary" size="sm" onClick={toggleTheme}>
                {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
                <span>{theme === 'dark' ? t.common.lightMode : t.common.darkMode}</span>
              </Button>
            </div>
          </div>
        </Card>
      </div>

      {/* Plain-Language Privacy Notice & Data Retention */}
      <Card className="p-5 space-y-4">
        <div className="flex items-center gap-2.5">
          <Shield className="w-5 h-5 text-violet-ink" />
          <h2 className="text-[18px] font-bold">{t.settings.privacyTitle}</h2>
        </div>
        <p className="text-[15px] text-ink-muted leading-relaxed">
          {lang === 'km' ? data.settings.privacyNoticeKm : data.settings.privacyNoticeEn}
        </p>
        <div className="flex flex-wrap gap-6 pt-2 text-[14px] font-semibold text-ink-muted">
          <span>
            {t.settings.thresholdLabel}: <strong className="text-ink tabular-nums">{data.settings.lowAttendanceThreshold}%</strong>
          </span>
          <span>
            {t.settings.retentionLabel}:{' '}
            <strong className="text-ink tabular-nums">
              {data.settings.retentionDays} {t.settings.days}
            </strong>
          </span>
        </div>

        {profile.role === 'admin' && (
          <form
            onSubmit={(e) => void handleSaveSystemSettings(e)}
            className="pt-4 mt-4 border-t border-line space-y-4"
          >
            <h3 className="text-[16px] font-bold">Administrator Policy Configuration</h3>
            <div className="grid sm:grid-cols-2 gap-4">
              <Input
                label="Low Attendance Alert Threshold (%)"
                type="number"
                min={50}
                max={100}
                value={threshold}
                onChange={(e) => setThreshold(e.target.value)}
              />
              <Input
                label="Data Retention Period (Days)"
                type="number"
                min={90}
                max={3650}
                value={retentionDays}
                onChange={(e) => setRetentionDays(e.target.value)}
              />
            </div>
            <Textarea
              label="Privacy Notice (English)"
              value={privacyEn}
              onChange={(e) => setPrivacyEn(e.target.value)}
            />
            <Textarea
              label="Privacy Notice (Khmer / ភាសាខ្មែរ)"
              value={privacyKm}
              onChange={(e) => setPrivacyKm(e.target.value)}
            />
            <Button type="submit" disabled={busy}>
              Save Institutional Policy
            </Button>
          </form>
        )}
      </Card>
    </div>
  );
};
