import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Building2,
  DatabaseBackup,
  FileSpreadsheet,
  GraduationCap,
  Plus,
  Search,
  Upload,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { useLanguage } from '../contexts/LanguageContext';
import { previewStudentCsv, type CsvPreviewResult } from '../lib/api';
import {
  createSimpleDoc,
  exportFullCollegeBackup,
  saveInvite,
  updateSimpleDoc,
  updateUserAccount,
  upsertEnrolment,
} from '../lib/firestoreService';
import type { UserProfile, UserRole } from '../types/models';
import {
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorBanner,
  Input,
  LoadingSkeleton,
  Modal,
  PaginationBar,
  Select,
  StatusBadge,
  SuccessBanner,
  Textarea,
} from '../components/ui/DesignSystem';

type AdminTab = 'users' | 'departments' | 'subjects' | 'classes' | 'enrolments' | 'csv' | 'backup';

const PAGE_SIZE = 10;

export const AdminView: React.FC = () => {
  const { profile, isDemoMode } = useAuth();
  const { data, loading, error, refresh, mutateDemo, serverTime } = useData();
  const { t } = useLanguage();

  const [tab, setTab] = useState<AdminTab>('users');
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('all');
  const [page, setPage] = useState(1);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Add User / Invite Modal
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteForm, setInviteForm] = useState({
    email: '',
    name: '',
    role: 'student' as UserRole,
    departmentId: '',
    studentCode: '',
  });

  // Deactivate / Reactivate Confirm
  const [confirmUser, setConfirmUser] = useState<UserProfile | null>(null);

  // Department Modal
  const [deptOpen, setDeptOpen] = useState(false);
  const [deptForm, setDeptForm] = useState({ code: '', name: '', hodUid: '' });

  // Subject Modal
  const [subjOpen, setSubjOpen] = useState(false);
  const [subjForm, setSubjForm] = useState({ code: '', name: '', departmentId: '', credits: '3' });

  // Class Modal
  const [classOpen, setClassOpen] = useState(false);
  const [classForm, setClassForm] = useState({
    code: '',
    name: '',
    subjectId: '',
    departmentId: '',
    semesterId: '',
    lecturerUid: '',
    monitorUid: '',
    roomId: '',
    lateThresholdMinutes: '15',
  });

  // Enrolment Modal
  const [enrolOpen, setEnrolOpen] = useState(false);
  const [enrolForm, setEnrolForm] = useState({
    classId: '',
    studentEmail: '',
    studentName: '',
    studentCode: '',
  });

  // CSV Import State
  const [csvText, setCsvText] = useState(
    'email,name,studentCode,departmentCode,classCode\nstudent1@college.edu.kh,Dara Sok,CS-2026-101,CS,CS301-A\nstudent2@college.edu.kh,Sreyneath Lim,CS-2026-102,CS,CS301-A'
  );
  const [csvPreview, setCsvPreview] = useState<CsvPreviewResult | null>(null);

  const lecturers = useMemo(() => data.users.filter((u) => u.role === 'lecturer' && u.active), [data.users]);
  const monitors = useMemo(
    () => data.users.filter((u) => (u.role === 'class_monitor' || u.role === 'student') && u.active),
    [data.users]
  );
  const hods = useMemo(() => data.users.filter((u) => u.role === 'hod' && u.active), [data.users]);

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

  const totalUserPages = Math.max(1, Math.ceil(filteredUsers.length / PAGE_SIZE));
  const pagedUsers = filteredUsers.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  if (!profile || profile.role !== 'admin') {
    return <ErrorBanner message="Administrator access is required for this section." />;
  }

  const clearFeedback = () => {
    setActionError(null);
    setActionSuccess(null);
  };

  const handleCreateInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    if (!inviteForm.email.includes('@') || inviteForm.name.trim().length < 2) {
      setActionError('Please enter a valid email address and full name.');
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
      setInviteForm({ email: '', name: '', role: 'student', departmentId: '', studentCode: '' });
      setInviteOpen(false);
      setActionSuccess(`Added ${email} (${t.roles[inviteForm.role]}). They can now sign in with Google.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to add user invite.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleUserActive = async () => {
    if (!confirmUser) return;
    clearFeedback();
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
      setActionSuccess(
        `${confirmUser.name} is now ${nextActive ? 'active' : 'deactivated (access revoked immediately)'}.`
      );
      setConfirmUser(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to update user status.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateDepartment = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    setBusy(true);
    try {
      const hod = hods.find((h) => h.uid === deptForm.hodUid);
      const payload = {
        code: deptForm.code.trim().toUpperCase(),
        name: deptForm.name.trim(),
        hodUid: hod?.uid ?? '',
        hodName: hod?.name ?? '',
      };
      if (isDemoMode) {
        mutateDemo((prev) => ({
          ...prev,
          departments: [
            ...prev.departments,
            { id: `dept-${Date.now()}`, ...payload, createdAt: serverTime.iso, updatedAt: serverTime.iso },
          ],
        }));
      } else {
        await createSimpleDoc(profile, 'departments', payload, 'CREATE_DEPARTMENT');
        await refresh();
      }
      setDeptForm({ code: '', name: '', hodUid: '' });
      setDeptOpen(false);
      setActionSuccess(`Department ${payload.name} created.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to create department.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    setBusy(true);
    try {
      const payload = {
        code: subjForm.code.trim().toUpperCase(),
        name: subjForm.name.trim(),
        departmentId: subjForm.departmentId,
        credits: Math.max(1, Number(subjForm.credits) || 3),
      };
      if (isDemoMode) {
        mutateDemo((prev) => ({
          ...prev,
          subjects: [
            ...prev.subjects,
            { id: `sub-${Date.now()}`, ...payload, createdAt: serverTime.iso, updatedAt: serverTime.iso },
          ],
        }));
      } else {
        await createSimpleDoc(profile, 'subjects', payload, 'CREATE_SUBJECT');
        await refresh();
      }
      setSubjForm({ code: '', name: '', departmentId: '', credits: '3' });
      setSubjOpen(false);
      setActionSuccess(`Subject ${payload.code} created.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to create subject.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateClass = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    const subject = data.subjects.find((s) => s.id === classForm.subjectId);
    const lecturer = data.users.find((u) => u.uid === classForm.lecturerUid);
    const monitor = data.users.find((u) => u.uid === classForm.monitorUid);
    const semester = data.semesters.find((s) => s.id === classForm.semesterId);
    if (!subject) {
      setActionError('Please select a subject.');
      return;
    }
    setBusy(true);
    try {
      const payload = {
        code: classForm.code.trim().toUpperCase(),
        name: classForm.name.trim(),
        subjectId: subject.id,
        subjectName: subject.name,
        departmentId: classForm.departmentId || subject.departmentId,
        semesterId: semester?.id ?? '',
        academicYearId: semester?.academicYearId ?? '',
        lecturerUid: lecturer?.uid ?? '',
        lecturerEmail: lecturer?.email ?? '',
        lecturerName: lecturer?.name ?? '',
        monitorUid: monitor?.uid ?? '',
        monitorEmail: monitor?.email ?? '',
        monitorName: monitor?.name ?? '',
        roomId: classForm.roomId,
        lateThresholdMinutes: Math.round(Math.max(0, Math.min(180, Number(classForm.lateThresholdMinutes) || 15))),
        archived: false,
      };
      if (isDemoMode) {
        mutateDemo((prev) => ({
          ...prev,
          classes: [
            ...prev.classes,
            { id: `cls-${Date.now()}`, ...payload, createdAt: serverTime.iso, updatedAt: serverTime.iso },
          ],
        }));
      } else {
        await createSimpleDoc(profile, 'classes', payload, 'CREATE_CLASS');
        await refresh();
      }
      setClassForm({
        code: '',
        name: '',
        subjectId: '',
        departmentId: '',
        semesterId: '',
        lecturerUid: '',
        monitorUid: '',
        roomId: '',
        lateThresholdMinutes: '15',
      });
      setClassOpen(false);
      setActionSuccess(`Class ${payload.code} created.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to create class.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateEnrolment = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    const cls = data.classes.find((c) => c.id === enrolForm.classId);
    if (!cls) {
      setActionError('Please choose a class.');
      return;
    }
    const email = enrolForm.studentEmail.trim().toLowerCase();
    const matchedUser = data.users.find((u) => u.email.toLowerCase() === email);
    setBusy(true);
    try {
      const payload = {
        classId: cls.id,
        className: cls.name,
        subjectName: cls.subjectName,
        departmentId: cls.departmentId,
        lecturerUid: cls.lecturerUid,
        monitorUid: cls.monitorUid,
        studentUid: matchedUser?.uid ?? '',
        studentEmail: email,
        studentName: enrolForm.studentName.trim() || matchedUser?.name || email,
        studentCode: enrolForm.studentCode.trim() || matchedUser?.studentCode || '',
        active: true,
      };
      if (isDemoMode) {
        const id = `${cls.id}__${email}`;
        mutateDemo((prev) => ({
          ...prev,
          enrolments: [
            { id, ...payload, createdAt: serverTime.iso, updatedAt: serverTime.iso },
            ...prev.enrolments.filter((en) => en.id !== id),
          ],
        }));
      } else {
        await upsertEnrolment(profile, payload);
        await refresh();
      }
      setEnrolForm({ classId: '', studentEmail: '', studentName: '', studentCode: '' });
      setEnrolOpen(false);
      setActionSuccess(`Enrolled ${payload.studentName} in ${cls.name}.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to enrol student.');
    } finally {
      setBusy(false);
    }
  };

  const handlePreviewCsv = async () => {
    clearFeedback();
    setBusy(true);
    try {
      if (isDemoMode) {
        // Local validation for isolated demo sandbox
        const lines = csvText.trim().split(/\r?\n/).filter(Boolean);
        const validRows: CsvPreviewResult['validRows'] = [];
        const errors: CsvPreviewResult['errors'] = [];
        for (let i = 1; i < lines.length; i++) {
          const [email = '', name = '', studentCode = '', departmentCode = '', classCode = ''] = lines[i]
            .split(',')
            .map((s) => s.trim());
          if (!email.includes('@')) {
            errors.push({ row: i + 1, field: 'email', message: 'Invalid email address', raw: lines[i] });
          } else if (name.length < 2) {
            errors.push({ row: i + 1, field: 'name', message: 'Name too short', raw: lines[i] });
          } else {
            validRows.push({ email: email.toLowerCase(), name, studentCode, departmentCode, classCode });
          }
        }
        setCsvPreview({ validRows, errors, totalRows: Math.max(0, lines.length - 1) });
      } else {
        const res = await previewStudentCsv(csvText);
        setCsvPreview(res);
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'CSV preview failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleCommitCsvImport = async () => {
    if (!csvPreview || csvPreview.validRows.length === 0) return;
    clearFeedback();
    setBusy(true);
    try {
      let imported = 0;
      for (const row of csvPreview.validRows) {
        const dept = data.departments.find((d) => d.code.toLowerCase() === row.departmentCode.toLowerCase());
        const cls = data.classes.find((c) => c.code.toLowerCase() === row.classCode.toLowerCase());
        if (isDemoMode) {
          mutateDemo((prev) => ({
            ...prev,
            invites: [
              {
                id: row.email,
                email: row.email,
                name: row.name,
                role: 'student',
                departmentId: dept?.id ?? cls?.departmentId ?? '',
                studentCode: row.studentCode,
                active: true,
                linkedUid: '',
                createdByUid: profile.uid,
                createdAt: serverTime.iso,
                updatedAt: serverTime.iso,
              },
              ...prev.invites.filter((i) => i.email !== row.email),
            ],
            enrolments: cls
              ? [
                  {
                    id: `${cls.id}__${row.email}`,
                    classId: cls.id,
                    className: cls.name,
                    subjectName: cls.subjectName,
                    departmentId: cls.departmentId,
                    lecturerUid: cls.lecturerUid,
                    monitorUid: cls.monitorUid,
                    studentUid: '',
                    studentEmail: row.email,
                    studentName: row.name,
                    studentCode: row.studentCode,
                    active: true,
                    createdAt: serverTime.iso,
                    updatedAt: serverTime.iso,
                  },
                  ...prev.enrolments.filter((en) => en.id !== `${cls.id}__${row.email}`),
                ]
              : prev.enrolments,
          }));
        } else {
          await saveInvite(profile, {
            email: row.email,
            name: row.name,
            role: 'student',
            departmentId: dept?.id ?? cls?.departmentId ?? '',
            studentCode: row.studentCode,
            active: true,
          });
          if (cls) {
            const linked = data.users.find((u) => u.email.toLowerCase() === row.email);
            await upsertEnrolment(profile, {
              classId: cls.id,
              className: cls.name,
              subjectName: cls.subjectName,
              departmentId: cls.departmentId,
              lecturerUid: cls.lecturerUid,
              monitorUid: cls.monitorUid,
              studentUid: linked?.uid ?? '',
              studentEmail: row.email,
              studentName: row.name,
              studentCode: row.studentCode,
              active: true,
            });
          }
        }
        imported++;
      }
      if (!isDemoMode) await refresh();
      setCsvPreview(null);
      setActionSuccess(`Imported ${imported} students successfully.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed during CSV import.');
    } finally {
      setBusy(false);
    }
  };

  const handleFullBackupExport = async () => {
    clearFeedback();
    setBusy(true);
    try {
      const payload = {
        users: data.users,
        invites: data.invites,
        departments: data.departments,
        subjects: data.subjects,
        academicYears: data.academicYears,
        semesters: data.semesters,
        rooms: data.rooms,
        holidays: data.holidays,
        classes: data.classes,
        enrolments: data.enrolments,
        timetableEntries: data.timetableEntries,
        sessions: data.sessions,
        records: data.records,
        leaveRequests: data.leaveRequests,
        settings: data.settings,
      };
      if (isDemoMode) {
        const blob = new Blob([JSON.stringify({ demoBackup: true, exportedAt: serverTime.iso, collections: payload }, null, 2)], {
          type: 'application/json',
        });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `rollcall-demo-backup-${serverTime.date}.json`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
      } else {
        await exportFullCollegeBackup(profile, payload);
        await refresh();
      }
      setActionSuccess('Full college data backup downloaded and recorded in the Audit Log.');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Backup export failed.');
    } finally {
      setBusy(false);
    }
  };

  const tabs: Array<{ id: AdminTab; label: string; icon: React.ReactNode }> = [
    { id: 'users', label: `Users (${data.users.length})`, icon: <Users className="w-4 h-4" /> },
    { id: 'departments', label: `Departments (${data.departments.length})`, icon: <Building2 className="w-4 h-4" /> },
    { id: 'subjects', label: `Subjects (${data.subjects.length})`, icon: <BookOpen className="w-4 h-4" /> },
    { id: 'classes', label: `Classes (${data.classes.length})`, icon: <GraduationCap className="w-4 h-4" /> },
    { id: 'enrolments', label: `Enrolments (${data.enrolments.length})`, icon: <UserCheck className="w-4 h-4" /> },
    { id: 'csv', label: 'CSV Import', icon: <FileSpreadsheet className="w-4 h-4" /> },
    { id: 'backup', label: 'Backup & Restore', icon: <DatabaseBackup className="w-4 h-4" /> },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-2">
        {tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              setTab(item.id);
              setPage(1);
              clearFeedback();
            }}
            className={`min-h-[44px] px-4 py-2 rounded-[12px] text-[14px] font-semibold inline-flex items-center gap-2 border transition-colors cursor-pointer ${
              tab === item.id
                ? 'bg-violet text-white border-violet'
                : 'bg-surface text-ink border-line hover:bg-surface-subtle'
            }`}
          >
            {item.icon}
            <span>{item.label}</span>
          </button>
        ))}
      </div>

      {error && <ErrorBanner message={error} onRetry={() => void refresh()} />}
      {actionError && <ErrorBanner message={actionError} />}
      {actionSuccess && <SuccessBanner message={actionSuccess} />}

      {loading ? (
        <LoadingSkeleton rows={5} />
      ) : (
        <>
          {/* USERS & ACCESS */}
          {tab === 'users' && (
            <div className="space-y-5">
              <Card className="p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-3">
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
                      placeholder="Search by name, email, or student ID..."
                      className="w-full min-h-[44px] pl-10 pr-4 rounded-[12px] border border-line-strong bg-surface text-ink text-[15px] placeholder:text-ink-muted/70"
                    />
                  </div>
                  <Select
                    aria-label="Filter by role"
                    value={roleFilter}
                    onChange={(e) => {
                      setRoleFilter(e.target.value);
                      setPage(1);
                    }}
                    className="sm:w-52"
                  >
                    <option value="all">All Roles</option>
                    <option value="admin">{t.roles.admin}</option>
                    <option value="hod">{t.roles.hod}</option>
                    <option value="lecturer">{t.roles.lecturer}</option>
                    <option value="class_monitor">{t.roles.class_monitor}</option>
                    <option value="student">{t.roles.student}</option>
                  </Select>
                </div>
                <Button onClick={() => setInviteOpen(true)}>
                  <UserPlus className="w-4 h-4" />
                  <span>Add User by Email</span>
                </Button>
              </Card>

              <Card className="p-4 sm:p-5 space-y-4">
                <h2 className="text-[18px] font-bold">Linked Accounts ({filteredUsers.length})</h2>
                {pagedUsers.length === 0 ? (
                  <EmptyState
                    title="No linked users match"
                    description="Add users by verified email and role so they can sign in with Google."
                  />
                ) : (
                  <>
                    <div className="hidden md:block overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-line text-[14px] font-semibold text-ink-muted">
                            <th className="py-3 pr-4">Name & ID</th>
                            <th className="py-3 pr-4">Email</th>
                            <th className="py-3 pr-4">Role</th>
                            <th className="py-3 pr-4">Department</th>
                            <th className="py-3 pr-4">Status</th>
                            <th className="py-3 text-right">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-line text-[15px]">
                          {pagedUsers.map((u) => {
                            const dept = data.departments.find((d) => d.id === u.departmentId);
                            return (
                              <tr key={u.uid}>
                                <td className="py-3.5 pr-4 font-semibold">
                                  {u.name}
                                  {u.studentCode && (
                                    <span className="block text-[14px] font-normal text-ink-muted">{u.studentCode}</span>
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
                                      {u.active ? 'Deactivate' : 'Reactivate'}
                                    </Button>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    {/* Mobile Cards */}
                    <div className="md:hidden space-y-3">
                      {pagedUsers.map((u) => {
                        const dept = data.departments.find((d) => d.id === u.departmentId);
                        return (
                          <div
                            key={u.uid}
                            className="p-4 rounded-[12px] border border-line bg-surface-subtle space-y-2.5"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <p className="font-bold text-[16px]">{u.name}</p>
                                <p className="text-[14px] text-ink-muted break-all">{u.email}</p>
                              </div>
                              <StatusBadge status={u.active ? 'active' : 'inactive'} />
                            </div>
                            <div className="flex flex-wrap gap-x-4 gap-y-1 text-[14px] text-ink-muted">
                              <span>Role: {t.roles[u.role]}</span>
                              {dept && <span>Dept: {dept.name}</span>}
                              {u.studentCode && <span>ID: {u.studentCode}</span>}
                            </div>
                            {u.uid !== profile.uid && (
                              <Button
                                variant={u.active ? 'danger' : 'success'}
                                size="sm"
                                onClick={() => setConfirmUser(u)}
                                className="w-full"
                              >
                                {u.active ? 'Deactivate Account' : 'Reactivate Account'}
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
              </Card>

              {/* Pending Invites */}
              <Card className="p-4 sm:p-5 space-y-3">
                <h2 className="text-[18px] font-bold">
                  Pre-Registered Invites Awaiting First Sign-In ({data.invites.filter((i) => !i.linkedUid).length})
                </h2>
                {data.invites.filter((i) => !i.linkedUid).length === 0 ? (
                  <EmptyState
                    icon={<UserPlus className="w-6 h-6" />}
                    title="No pending invites"
                    description="Click 'Add User by Email' to grant access to new staff or students."
                  />
                ) : (
                  <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {data.invites
                      .filter((i) => !i.linkedUid)
                      .map((inv) => (
                        <div
                          key={inv.id}
                          className="p-3.5 rounded-[12px] border border-line bg-surface-subtle flex flex-col gap-1.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-[15px] truncate">{inv.name}</span>
                            <StatusBadge status={inv.active ? 'pending' : 'inactive'} />
                          </div>
                          <span className="text-[14px] text-ink-muted break-all">{inv.email}</span>
                          <span className="text-[14px] font-semibold text-violet-ink">
                            {t.roles[inv.role]} {inv.studentCode ? `· ${inv.studentCode}` : ''}
                          </span>
                        </div>
                      ))}
                  </div>
                )}
              </Card>
            </div>
          )}

          {/* DEPARTMENTS */}
          {tab === 'departments' && (
            <Card className="p-5 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-[18px] font-bold">Departments</h2>
                <Button onClick={() => setDeptOpen(true)}>
                  <Plus className="w-4 h-4" />
                  <span>Add Department</span>
                </Button>
              </div>
              {data.departments.length === 0 ? (
                <EmptyState title="No departments yet" description="Create your college's academic departments first." />
              ) : (
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {data.departments.map((d) => (
                    <div key={d.id} className="p-4 rounded-[12px] border border-line bg-surface-subtle space-y-1">
                      <span className="text-[14px] font-bold text-violet-ink">{d.code}</span>
                      <p className="text-[17px] font-bold">{d.name}</p>
                      <p className="text-[14px] text-ink-muted">
                        HoD: {d.hodName || 'Unassigned'}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          )}

          {/* SUBJECTS */}
          {tab === 'subjects' && (
            <Card className="p-5 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-[18px] font-bold">Subjects</h2>
                <Button onClick={() => setSubjOpen(true)}>
                  <Plus className="w-4 h-4" />
                  <span>Add Subject</span>
                </Button>
              </div>
              {data.subjects.length === 0 ? (
                <EmptyState title="No subjects yet" description="Add subjects under each department to schedule classes." />
              ) : (
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {data.subjects.map((s) => {
                    const dept = data.departments.find((d) => d.id === s.departmentId);
                    return (
                      <div key={s.id} className="p-4 rounded-[12px] border border-line bg-surface-subtle space-y-1">
                        <span className="text-[14px] font-bold text-violet-ink">
                          {s.code} · {s.credits} credits
                        </span>
                        <p className="text-[17px] font-bold">{s.name}</p>
                        <p className="text-[14px] text-ink-muted">{dept?.name ?? 'Department'}</p>
                      </div>
                    );
                  })}
                </div>
              )}
            </Card>
          )}

          {/* CLASSES */}
          {tab === 'classes' && (
            <Card className="p-5 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-[18px] font-bold">Class Sections</h2>
                <Button onClick={() => setClassOpen(true)}>
                  <Plus className="w-4 h-4" />
                  <span>Add Class</span>
                </Button>
              </div>
              {data.classes.length === 0 ? (
                <EmptyState title="No classes yet" description="Create class sections and assign a lecturer and late threshold." />
              ) : (
                <div className="grid sm:grid-cols-2 gap-4">
                  {data.classes.map((c) => (
                    <div key={c.id} className="p-4 rounded-[12px] border border-line bg-surface-subtle space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="text-[14px] font-bold text-violet-ink">{c.code}</span>
                          <p className="text-[17px] font-bold">{c.name}</p>
                          <p className="text-[14px] text-ink-muted">{c.subjectName}</p>
                        </div>
                        <StatusBadge status={c.archived ? 'archived' : 'active'} />
                      </div>
                      <div className="text-[14px] text-ink-muted space-y-0.5">
                        <p>Lecturer: {c.lecturerName || 'Unassigned'}</p>
                        <p>Class Monitor: {c.monitorName || 'Unassigned'}</p>
                        <p className="tabular-nums">Late threshold: {c.lateThresholdMinutes} min</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          )}

          {/* ENROLMENTS */}
          {tab === 'enrolments' && (
            <Card className="p-5 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-[18px] font-bold">Student Enrolments ({data.enrolments.length})</h2>
                <Button onClick={() => setEnrolOpen(true)}>
                  <Plus className="w-4 h-4" />
                  <span>Enrol Student</span>
                </Button>
              </div>
              {data.enrolments.length === 0 ? (
                <EmptyState
                  title="No enrolments yet"
                  description="Enrol students individually or import a student roster CSV."
                />
              ) : (
                <div className="space-y-2.5">
                  {data.enrolments.slice(0, 50).map((en) => (
                    <div
                      key={en.id}
                      className="p-3.5 rounded-[12px] border border-line bg-surface-subtle flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div>
                        <p className="font-bold text-[15px]">
                          {en.studentName} {en.studentCode ? `(${en.studentCode})` : ''}
                        </p>
                        <p className="text-[14px] text-ink-muted">
                          {en.studentEmail} · {en.className}
                        </p>
                      </div>
                      <StatusBadge status={en.active ? 'active' : 'inactive'} />
                    </div>
                  ))}
                </div>
              )}
            </Card>
          )}

          {/* CSV IMPORT */}
          {tab === 'csv' && (
            <Card className="p-5 space-y-5">
              <div className="space-y-1">
                <h2 className="text-[18px] font-bold">Bulk Student CSV Import</h2>
                <p className="text-[15px] text-ink-muted">
                  Upload or paste CSV data with headers{' '}
                  <code className="px-1.5 py-0.5 rounded bg-surface-subtle border border-line text-[14px]">
                    email,name,studentCode,departmentCode,classCode
                  </code>
                  . Preview validates every row before importing.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <label className="min-h-[44px] px-4 py-2 rounded-[12px] border border-line-strong bg-surface text-ink text-[15px] font-semibold inline-flex items-center gap-2 cursor-pointer hover:bg-surface-subtle">
                  <Upload className="w-4 h-4" />
                  <span>Choose CSV File</span>
                  <input
                    type="file"
                    accept=".csv,text/csv"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      const reader = new FileReader();
                      reader.onload = () => setCsvText(String(reader.result ?? ''));
                      reader.readAsText(file);
                    }}
                  />
                </label>
                <Button onClick={() => void handlePreviewCsv()} disabled={busy}>
                  <FileSpreadsheet className="w-4 h-4" />
                  <span>Validate & Preview</span>
                </Button>
              </div>

              <Textarea
                label="CSV Content"
                value={csvText}
                onChange={(e) => setCsvText(e.target.value)}
                rows={6}
                className="font-mono text-[14px]"
              />

              {csvPreview && (
                <div className="space-y-4 pt-2 border-t border-line">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap gap-4 text-[15px] font-semibold tabular-nums">
                      <span className="text-present-ink">
                        Valid rows: {csvPreview.validRows.length}
                      </span>
                      <span className="text-absent-ink">Errors: {csvPreview.errors.length}</span>
                    </div>
                    <Button
                      variant="success"
                      disabled={csvPreview.validRows.length === 0 || busy}
                      onClick={() => void handleCommitCsvImport()}
                    >
                      Import {csvPreview.validRows.length} Valid Students
                    </Button>
                  </div>

                  {csvPreview.errors.length > 0 && (
                    <div className="p-4 rounded-[12px] bg-absent-soft border border-absent/30 space-y-2">
                      <p className="font-bold text-absent-ink flex items-center gap-2">
                        <AlertCircle className="w-5 h-5 text-absent" />
                        Error Report
                      </p>
                      <ul className="space-y-1 text-[14px] text-absent-ink">
                        {csvPreview.errors.map((err, idx) => (
                          <li key={idx}>
                            Row {err.row} ({err.field}): {err.message}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {csvPreview.validRows.length > 0 && (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-[14px]">
                        <thead>
                          <tr className="border-b border-line text-ink-muted">
                            <th className="py-2 pr-3">Email</th>
                            <th className="py-2 pr-3">Name</th>
                            <th className="py-2 pr-3">Student ID</th>
                            <th className="py-2 pr-3">Dept</th>
                            <th className="py-2">Class</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-line">
                          {csvPreview.validRows.map((r) => (
                            <tr key={r.email}>
                              <td className="py-2 pr-3">{r.email}</td>
                              <td className="py-2 pr-3 font-semibold">{r.name}</td>
                              <td className="py-2 pr-3">{r.studentCode}</td>
                              <td className="py-2 pr-3">{r.departmentCode || '—'}</td>
                              <td className="py-2">{r.classCode || '—'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </Card>
          )}

          {/* BACKUP & RESTORE */}
          {tab === 'backup' && (
            <div className="grid lg:grid-cols-2 gap-6">
              <Card className="p-5 space-y-4">
                <h2 className="text-[18px] font-bold">Full College Data Export</h2>
                <p className="text-[15px] text-ink-muted leading-relaxed">
                  Export a complete JSON snapshot of users, departments, subjects, classes, enrolments, timetable,
                  attendance sessions, attendance records, leave requests, and settings. Every export is logged in the
                  immutable Audit Trail.
                </p>
                <Button onClick={() => void handleFullBackupExport()} disabled={busy}>
                  <DatabaseBackup className="w-4 h-4" />
                  <span>Download Full JSON Backup</span>
                </Button>
              </Card>

              <Card className="p-5 space-y-3">
                <h2 className="text-[18px] font-bold">Written Restore Procedure</h2>
                <ol className="list-decimal pl-5 space-y-2 text-[15px] text-ink-muted">
                  <li>Store downloaded JSON snapshots in encrypted institutional backup storage (e.g., restricted Cloud Storage bucket).</li>
                  <li>Before restoring, enable maintenance notice and verify the target Firebase Project ID and Firestore database ID in <code>firebase-applet-config.json</code>.</li>
                  <li>Run the restore script using Firebase Admin credentials from a secure operator workstation (see <code>README.md</code> Restore section) restoring collections in order: <code>departments</code>, <code>subjects</code>, <code>users</code>, <code>invites</code>, <code>classes</code>, <code>enrolments</code>, <code>sessions</code>, <code>attendanceRecords</code>, <code>leaveRequests</code>.</li>
                  <li>Never overwrite or truncate <code>auditLogs</code>; append a restoration audit entry upon completion and verify counts before re-opening staff access.</li>
                </ol>
              </Card>
            </div>
          )}
        </>
      )}

      {/* Modals */}
      <Modal open={inviteOpen} onClose={() => setInviteOpen(false)} title="Add User by Verified Email">
        <form onSubmit={(e) => void handleCreateInvite(e)} className="space-y-4">
          <Input
            label="Google Email Address"
            type="email"
            required
            placeholder="lecturer@college.edu.kh"
            value={inviteForm.email}
            onChange={(e) => setInviteForm({ ...inviteForm, email: e.target.value })}
          />
          <Input
            label="Full Name"
            required
            placeholder="Prof. Sokha Mean"
            value={inviteForm.name}
            onChange={(e) => setInviteForm({ ...inviteForm, name: e.target.value })}
          />
          <Select
            label="Role"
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
            label="Department"
            value={inviteForm.departmentId}
            onChange={(e) => setInviteForm({ ...inviteForm, departmentId: e.target.value })}
          >
            <option value="">None / College-wide</option>
            {data.departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.code} — {d.name}
              </option>
            ))}
          </Select>
          {(inviteForm.role === 'student' || inviteForm.role === 'class_monitor') && (
            <Input
              label="Student ID Code"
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
              Add User
            </Button>
          </div>
        </form>
      </Modal>

      <Modal open={deptOpen} onClose={() => setDeptOpen(false)} title="Create Department">
        <form onSubmit={(e) => void handleCreateDepartment(e)} className="space-y-4">
          <Input
            label="Department Code"
            required
            placeholder="CS"
            value={deptForm.code}
            onChange={(e) => setDeptForm({ ...deptForm, code: e.target.value })}
          />
          <Input
            label="Department Name"
            required
            placeholder="Computer Science"
            value={deptForm.name}
            onChange={(e) => setDeptForm({ ...deptForm, name: e.target.value })}
          />
          <Select
            label="Head of Department (Optional)"
            value={deptForm.hodUid}
            onChange={(e) => setDeptForm({ ...deptForm, hodUid: e.target.value })}
          >
            <option value="">Unassigned</option>
            {hods.map((h) => (
              <option key={h.uid} value={h.uid}>
                {h.name} ({h.email})
              </option>
            ))}
          </Select>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setDeptOpen(false)}>
              {t.common.cancel}
            </Button>
            <Button type="submit" disabled={busy}>
              {t.common.create}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal open={subjOpen} onClose={() => setSubjOpen(false)} title="Create Subject">
        <form onSubmit={(e) => void handleCreateSubject(e)} className="space-y-4">
          <Input
            label="Subject Code"
            required
            placeholder="CS301"
            value={subjForm.code}
            onChange={(e) => setSubjForm({ ...subjForm, code: e.target.value })}
          />
          <Input
            label="Subject Name"
            required
            placeholder="Web Application Engineering"
            value={subjForm.name}
            onChange={(e) => setSubjForm({ ...subjForm, name: e.target.value })}
          />
          <Select
            label="Department"
            required
            value={subjForm.departmentId}
            onChange={(e) => setSubjForm({ ...subjForm, departmentId: e.target.value })}
          >
            <option value="">Select department</option>
            {data.departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </Select>
          <Input
            label="Credits"
            type="number"
            min={1}
            max={12}
            value={subjForm.credits}
            onChange={(e) => setSubjForm({ ...subjForm, credits: e.target.value })}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setSubjOpen(false)}>
              {t.common.cancel}
            </Button>
            <Button type="submit" disabled={busy}>
              {t.common.create}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal open={classOpen} onClose={() => setClassOpen(false)} title="Create Class Section">
        <form onSubmit={(e) => void handleCreateClass(e)} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-3">
            <Input
              label="Class Code"
              required
              placeholder="CS301-A"
              value={classForm.code}
              onChange={(e) => setClassForm({ ...classForm, code: e.target.value })}
            />
            <Input
              label="Class Name"
              required
              placeholder="CS301 Section A"
              value={classForm.name}
              onChange={(e) => setClassForm({ ...classForm, name: e.target.value })}
            />
          </div>
          <Select
            label="Subject"
            required
            value={classForm.subjectId}
            onChange={(e) => setClassForm({ ...classForm, subjectId: e.target.value })}
          >
            <option value="">Select subject</option>
            {data.subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.code} — {s.name}
              </option>
            ))}
          </Select>
          <Select
            label="Semester"
            value={classForm.semesterId}
            onChange={(e) => setClassForm({ ...classForm, semesterId: e.target.value })}
          >
            <option value="">Select semester</option>
            {data.semesters
              .filter((s) => !s.archived)
              .map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
          </Select>
          <Select
            label="Assigned Lecturer"
            value={classForm.lecturerUid}
            onChange={(e) => setClassForm({ ...classForm, lecturerUid: e.target.value })}
          >
            <option value="">Select lecturer</option>
            {lecturers.map((l) => (
              <option key={l.uid} value={l.uid}>
                {l.name} ({l.email})
              </option>
            ))}
          </Select>
          <Select
            label="Class Monitor (Optional)"
            value={classForm.monitorUid}
            onChange={(e) => setClassForm({ ...classForm, monitorUid: e.target.value })}
          >
            <option value="">None</option>
            {monitors.map((m) => (
              <option key={m.uid} value={m.uid}>
                {m.name} ({m.email})
              </option>
            ))}
          </Select>
          <Input
            label="Late Threshold (Minutes after session opens)"
            type="number"
            min={0}
            max={180}
            value={classForm.lateThresholdMinutes}
            onChange={(e) => setClassForm({ ...classForm, lateThresholdMinutes: e.target.value })}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setClassOpen(false)}>
              {t.common.cancel}
            </Button>
            <Button type="submit" disabled={busy}>
              {t.common.create}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal open={enrolOpen} onClose={() => setEnrolOpen(false)} title="Enrol Student in Class">
        <form onSubmit={(e) => void handleCreateEnrolment(e)} className="space-y-4">
          <Select
            label="Class"
            required
            value={enrolForm.classId}
            onChange={(e) => setEnrolForm({ ...enrolForm, classId: e.target.value })}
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
            label="Student Email"
            type="email"
            required
            placeholder="student@college.edu.kh"
            value={enrolForm.studentEmail}
            onChange={(e) => setEnrolForm({ ...enrolForm, studentEmail: e.target.value })}
          />
          <Input
            label="Student Name"
            required
            placeholder="Sovann Pich"
            value={enrolForm.studentName}
            onChange={(e) => setEnrolForm({ ...enrolForm, studentName: e.target.value })}
          />
          <Input
            label="Student ID"
            placeholder="CS-2026-014"
            value={enrolForm.studentCode}
            onChange={(e) => setEnrolForm({ ...enrolForm, studentCode: e.target.value })}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setEnrolOpen(false)}>
              {t.common.cancel}
            </Button>
            <Button type="submit" disabled={busy}>
              Enrol Student
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(confirmUser)}
        title={confirmUser?.active ? 'Deactivate User Account' : 'Reactivate User Account'}
        message={
          confirmUser?.active
            ? `Deactivating ${confirmUser.name} immediately revokes their access to ${t.appName} and blocks all future requests. This action is recorded in the Audit Log.`
            : `Restore access for ${confirmUser?.name}?`
        }
        confirmLabel={confirmUser?.active ? 'Deactivate Immediately' : 'Reactivate'}
        danger={Boolean(confirmUser?.active)}
        busy={busy}
        onCancel={() => setConfirmUser(null)}
        onConfirm={() => void handleToggleUserActive()}
      />
    </div>
  );
};
