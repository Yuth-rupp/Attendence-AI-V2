import React, { useMemo, useState } from 'react';
import { RotateCcw, Search, UserPlus } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useData } from '../../contexts/DataContext';
import { useLanguage } from '../../contexts/LanguageContext';
import { saveInvite, updateUserAccount } from '../../lib/firestoreService';
import type { UserProfile, UserRole } from '../../types/models';
import {
  BentoCard,
  Button,
  ConfirmDialog,
  EmptyState,
  Input,
  Modal,
  PaginationBar,
  Select,
  StatusBadge,
  useToast,
} from '../ui/DesignSystem';

const PAGE_SIZE = 10;

export const UsersInvitesPanel: React.FC<{
  onError: (msg: string | null) => void;
}> = ({ onError }) => {
  const { profile, isDemoMode } = useAuth();
  const { data, refresh, mutateDemo, serverTime } = useData();
  const { t } = useLanguage();
  const { pushToast } = useToast();

  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('all');
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(false);

  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteForm, setInviteForm] = useState({
    email: '',
    name: '',
    role: 'student' as UserRole,
    departmentId: '',
    studentCode: '',
  });
  const [confirmUser, setConfirmUser] = useState<UserProfile | null>(null);

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.users.filter((u) => {
      if (roleFilter !== 'all' && u.role !== roleFilter) return false;
      if (!q) return true;
      return (
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        (u.studentCode ?? '').toLowerCase().includes(q)
      );
    });
  }, [data.users, roleFilter, search]);

  const pendingInvites = useMemo(
    () => data.invites.filter((i) => !i.linkedUid),
    [data.invites]
  );

  if (!profile) return null;

  const hasFilters = search.trim() !== '' || roleFilter !== 'all';
  const totalUserPages = Math.max(1, Math.ceil(filteredUsers.length / PAGE_SIZE));
  const pagedUsers = filteredUsers.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const resetFilters = () => {
    setSearch('');
    setRoleFilter('all');
    setPage(1);
  };

  const handleCreateInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    onError(null);
    if (!inviteForm.email.includes('@') || inviteForm.name.trim().length < 2) {
      onError(t.settings.displayNameMinError);
      return;
    }
    setBusy(true);
    try {
      const email = inviteForm.email.trim().toLowerCase();
      if (isDemoMode) {
        mutateDemo((prev) => ({
          ...prev,
          invites: [
            {
              id: email,
              email,
              name: inviteForm.name.trim(),
              role: inviteForm.role,
              departmentId: inviteForm.departmentId,
              studentCode: inviteForm.studentCode.trim(),
              active: true,
              linkedUid: '',
              createdByUid: profile.uid,
              createdAt: serverTime.iso,
              updatedAt: serverTime.iso,
            },
            ...prev.invites.filter((i) => i.email !== email),
          ],
        }));
      } else {
        await saveInvite(profile, {
          email,
          name: inviteForm.name.trim(),
          role: inviteForm.role,
          departmentId: inviteForm.departmentId,
          studentCode: inviteForm.studentCode.trim(),
          active: true,
        });
        await refresh();
      }
      const roleLabel = t.roles[inviteForm.role];
      setInviteForm({ email: '', name: '', role: 'student', departmentId: '', studentCode: '' });
      setInviteOpen(false);
      pushToast({
        message: t.admin.inviteAddedSuccess.replace('{email}', email).replace('{role}', roleLabel),
        tone: 'success',
      });
    } catch (err) {
      onError(err instanceof Error ? err.message : t.common.somethingWentWrong);
    } finally {
      setBusy(false);
    }
  };

  const handleToggleUserActive = async () => {
    if (!confirmUser) return;
    onError(null);
    setBusy(true);
    try {
      const nextActive = !confirmUser.active;
      if (isDemoMode) {
        mutateDemo((prev) => ({
          ...prev,
          users: prev.users.map((u) => (u.uid === confirmUser.uid ? { ...u, active: nextActive } : u)),
        }));
      } else {
        await updateUserAccount(profile, confirmUser, { active: nextActive });
        await refresh();
      }
      pushToast({
        message: (nextActive ? t.admin.userActivatedSuccess : t.admin.userDeactivatedSuccess).replace(
          '{name}',
          confirmUser.name
        ),
        tone: nextActive ? 'success' : 'warning',
      });
      setConfirmUser(null);
    } catch (err) {
      onError(err instanceof Error ? err.message : t.common.somethingWentWrong);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <BentoCard className="p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row gap-3 flex-1">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-muted" />
            <input
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder={t.admin.searchUsersPlaceholder}
              className="w-full min-h-[44px] pl-10 pr-4 rounded-[12px] border border-line-strong bg-surface text-ink text-[15px] placeholder:text-ink-muted/70"
            />
          </div>
          <Select
            aria-label={t.admin.filterByRole}
            value={roleFilter}
            onChange={(e) => {
              setRoleFilter(e.target.value);
              setPage(1);
            }}
            className="sm:w-52"
          >
            <option value="all">{t.admin.allRoles}</option>
            <option value="admin">{t.roles.admin}</option>
            <option value="hod">{t.roles.hod}</option>
            <option value="lecturer">{t.roles.lecturer}</option>
            <option value="class_monitor">{t.roles.class_monitor}</option>
            <option value="student">{t.roles.student}</option>
          </Select>
        </div>
        <Button onClick={() => setInviteOpen(true)}>
          <UserPlus className="w-4 h-4" />
          <span>{t.admin.addUserByEmail}</span>
        </Button>
      </BentoCard>

      <BentoCard className="p-4 sm:p-5 space-y-4">
        <h2 className="font-display text-[19px] font-bold tabular-nums">
          {t.admin.linkedAccounts} ({filteredUsers.length})
        </h2>
        {pagedUsers.length === 0 ? (
          <EmptyState
            title={t.admin.noLinkedUsersTitle}
            description={t.admin.noLinkedUsersDesc}
            action={
              hasFilters ? (
                <Button variant="secondary" size="sm" onClick={resetFilters}>
                  <RotateCcw className="w-4 h-4" />
                  <span>{t.common.clearFilters}</span>
                </Button>
              ) : undefined
            }
          />
        ) : (
          <>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-line text-[14px] font-semibold text-ink-muted">
                    <th className="py-3 pr-4">{t.admin.colNameId}</th>
                    <th className="py-3 pr-4">{t.admin.colEmail}</th>
                    <th className="py-3 pr-4">{t.admin.colRole}</th>
                    <th className="py-3 pr-4">{t.admin.colDepartment}</th>
                    <th className="py-3 pr-4">{t.admin.colStatus}</th>
                    <th className="py-3 text-right">{t.admin.colAction}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line text-[15px]">
                  {pagedUsers.map((u) => {
                    const dept = data.departments.find((d) => d.id === u.departmentId);
                    return (
                      <tr key={u.uid} className="hover:bg-surface-subtle/60 transition-colors">
                        <td className="py-3.5 pr-4 font-semibold">
                          {u.name}
                          {u.studentCode && (
                            <span className="block text-[14px] font-normal text-ink-muted tabular-nums">
                              {u.studentCode}
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 pr-4 text-ink-muted">{u.email}</td>
                        <td className="py-3.5 pr-4">{t.roles[u.role]}</td>
                        <td className="py-3.5 pr-4">{dept ? dept.name : '—'}</td>
                        <td className="py-3.5 pr-4">
                          <StatusBadge status={u.active ? 'active' : 'inactive'} />
                        </td>
                        <td className="py-3.5 text-right">
                          {u.uid !== profile.uid && (
                            <Button
                              variant={u.active ? 'danger' : 'success'}
                              size="sm"
                              onClick={() => setConfirmUser(u)}
                            >
                              {u.active ? t.admin.deactivate : t.admin.reactivate}
                            </Button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="md:hidden space-y-3">
              {pagedUsers.map((u) => {
                const dept = data.departments.find((d) => d.id === u.departmentId);
                return (
                  <div
                    key={u.uid}
                    className="p-4 rounded-[14px] border border-line bg-surface-subtle space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-bold text-[16px]">{u.name}</p>
                        <p className="text-[14px] text-ink-muted break-all">{u.email}</p>
                      </div>
                      <StatusBadge status={u.active ? 'active' : 'inactive'} />
                    </div>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-[14px] text-ink-muted">
                      <span>
                        {t.admin.colRole}: {t.roles[u.role]}
                      </span>
                      {dept && (
                        <span>
                          {t.admin.deptShort}: {dept.name}
                        </span>
                      )}
                      {u.studentCode && (
                        <span className="tabular-nums">
                          {t.admin.studentIdLabel}: {u.studentCode}
                        </span>
                      )}
                    </div>
                    {u.uid !== profile.uid && (
                      <Button
                        variant={u.active ? 'danger' : 'success'}
                        size="sm"
                        onClick={() => setConfirmUser(u)}
                        className="w-full"
                      >
                        {u.active ? t.admin.deactivateAccount : t.admin.reactivateAccount}
                      </Button>
                    )}
                  </div>
                );
              })}
            </div>

            <PaginationBar
              page={page}
              totalPages={totalUserPages}
              totalItems={filteredUsers.length}
              onPageChange={setPage}
            />
          </>
        )}
      </BentoCard>

      <BentoCard className="p-4 sm:p-5 space-y-3">
        <h2 className="font-display text-[19px] font-bold tabular-nums">
          {t.admin.pendingInvites} ({pendingInvites.length})
        </h2>
        {pendingInvites.length === 0 ? (
          <EmptyState
            icon={<UserPlus className="w-6 h-6" />}
            title={t.admin.noPendingInvitesTitle}
            description={t.admin.noPendingInvitesDesc}
          />
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {pendingInvites.map((inv) => (
              <div
                key={inv.id}
                className="p-3.5 rounded-[14px] border border-line bg-surface-subtle flex flex-col gap-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-[15px] truncate">{inv.name}</span>
                  <StatusBadge status={inv.active ? 'pending' : 'inactive'} />
                </div>
                <span className="text-[14px] text-ink-muted break-all">{inv.email}</span>
                <span className="text-[14px] font-semibold text-violet-ink tabular-nums">
                  {t.roles[inv.role]} {inv.studentCode ? `· ${inv.studentCode}` : ''}
                </span>
              </div>
            ))}
          </div>
        )}
      </BentoCard>

      <Modal open={inviteOpen} onClose={() => setInviteOpen(false)} title={t.admin.modalAddUserTitle}>
        <form onSubmit={(e) => void handleCreateInvite(e)} className="space-y-4">
          <Input
            label={t.admin.googleEmailLabel}
            type="email"
            required
            placeholder="lecturer@college.edu.kh"
            value={inviteForm.email}
            onChange={(e) => setInviteForm({ ...inviteForm, email: e.target.value })}
          />
          <Input
            label={t.admin.fullNameLabel}
            required
            placeholder="Prof. Sokha Mean"
            value={inviteForm.name}
            onChange={(e) => setInviteForm({ ...inviteForm, name: e.target.value })}
          />
          <Select
            label={t.admin.roleLabel}
            value={inviteForm.role}
            onChange={(e) => setInviteForm({ ...inviteForm, role: e.target.value as UserRole })}
          >
            <option value="student">{t.roles.student}</option>
            <option value="class_monitor">{t.roles.class_monitor}</option>
            <option value="lecturer">{t.roles.lecturer}</option>
            <option value="hod">{t.roles.hod}</option>
            <option value="admin">{t.roles.admin}</option>
          </Select>
          <Select
            label={t.admin.departmentLabel}
            value={inviteForm.departmentId}
            onChange={(e) => setInviteForm({ ...inviteForm, departmentId: e.target.value })}
          >
            <option value="">{t.admin.collegeWide}</option>
            {data.departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.code} — {d.name}
              </option>
            ))}
          </Select>
          {(inviteForm.role === 'student' || inviteForm.role === 'class_monitor') && (
            <Input
              label={t.admin.studentCodeLabel}
              placeholder="CS-2026-042"
              value={inviteForm.studentCode}
              onChange={(e) => setInviteForm({ ...inviteForm, studentCode: e.target.value })}
            />
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setInviteOpen(false)}>
              {t.common.cancel}
            </Button>
            <Button type="submit" disabled={busy}>
              {t.admin.addUserBtn}
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(confirmUser)}
        title={confirmUser?.active ? t.admin.deactivateModalTitle : t.admin.reactivateModalTitle}
        message={
          confirmUser?.active
            ? t.admin.deactivateConfirmMsg
                .replace('{name}', confirmUser.name)
                .replace('{appName}', t.appName)
            : t.admin.reactivateConfirmMsg.replace('{name}', confirmUser?.name ?? '')
        }
        confirmLabel={confirmUser?.active ? t.admin.deactivateImmediately : t.admin.reactivate}
        danger={Boolean(confirmUser?.active)}
        busy={busy}
        onCancel={() => setConfirmUser(null)}
        onConfirm={() => void handleToggleUserActive()}
      />
    </div>
  );
};
