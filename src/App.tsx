import React, { Suspense, lazy, useState } from 'react';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { DataProvider } from './contexts/DataContext';
import { LanguageProvider } from './contexts/LanguageContext';
import { ThemeProvider } from './contexts/ThemeContext';
import { AppShell } from './components/layout/AppShell';
import { ErrorBoundary, LoadingSkeleton, ToastProvider } from './components/ui/DesignSystem';
import type { NavTab } from './types/models';

const AdminView = lazy(() => import('./views/AdminView').then((m) => ({ default: m.AdminView })));
const AttendanceView = lazy(() => import('./views/AttendanceView').then((m) => ({ default: m.AttendanceView })));
const AuthGateView = lazy(() => import('./views/AuthGateView').then((m) => ({ default: m.AuthGateView })));
const DashboardView = lazy(() => import('./views/DashboardView').then((m) => ({ default: m.DashboardView })));
const LeaveView = lazy(() => import('./views/LeaveView').then((m) => ({ default: m.LeaveView })));
const AuditLogView = lazy(() =>
  import('./views/NotificationsAuditSettingsViews').then((m) => ({ default: m.AuditLogView }))
);
const NotificationsView = lazy(() =>
  import('./views/NotificationsAuditSettingsViews').then((m) => ({ default: m.NotificationsView }))
);
const SettingsView = lazy(() =>
  import('./views/NotificationsAuditSettingsViews').then((m) => ({ default: m.SettingsView }))
);
const ReportsView = lazy(() => import('./views/ReportsView').then((m) => ({ default: m.ReportsView })));
const StudentCheckInView = lazy(() =>
  import('./views/StudentCheckInView').then((m) => ({ default: m.StudentCheckInView }))
);
const StudentProfileView = lazy(() =>
  import('./views/StudentProfileView').then((m) => ({ default: m.StudentProfileView }))
);
const TimetableView = lazy(() => import('./views/TimetableView').then((m) => ({ default: m.TimetableView })));

const ViewFallback: React.FC = () => (
  <div className="p-4 sm:p-6 max-w-5xl mx-auto">
    <LoadingSkeleton rows={5} />
  </div>
);

const AuthenticatedApp: React.FC = () => {
  const { accessState, profile } = useAuth();
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [focusedSessionId, setFocusedSessionId] = useState<string | null>(null);

  if (accessState !== 'authorized' || !profile) {
    return (
      <Suspense fallback={<ViewFallback />}>
        <AuthGateView />
      </Suspense>
    );
  }

  const handleNavigate = (tab: NavTab, sessionId?: string) => {
    if (sessionId) setFocusedSessionId(sessionId);
    setActiveTab(tab);
  };

  return (
    <AppShell activeTab={activeTab} onSelectTab={(tab) => setActiveTab(tab)}>
      <Suspense fallback={<ViewFallback />}>
        {activeTab === 'dashboard' && <DashboardView onNavigate={handleNavigate} />}
        {activeTab === 'attendance' && <AttendanceView initialSessionId={focusedSessionId} />}
        {activeTab === 'checkin' && <StudentCheckInView />}
        {activeTab === 'timetable' && <TimetableView />}
        {activeTab === 'leave' && <LeaveView />}
        {activeTab === 'reports' && <ReportsView />}
        {activeTab === 'students' && <StudentProfileView />}
        {activeTab === 'admin' && <AdminView />}
        {activeTab === 'audit' && <AuditLogView />}
        {activeTab === 'notifications' && <NotificationsView onNavigate={(tab) => setActiveTab(tab)} />}
        {activeTab === 'settings' && <SettingsView />}
      </Suspense>
    </AppShell>
  );
};

export function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <LanguageProvider>
          <ToastProvider>
            <AuthProvider>
              <DataProvider>
                <AuthenticatedApp />
              </DataProvider>
            </AuthProvider>
          </ToastProvider>
        </LanguageProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

export default App;
