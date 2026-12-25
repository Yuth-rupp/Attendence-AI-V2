import React, { useMemo, useState } from 'react';
import { GraduationCap, Plus, UserCheck } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useData } from '../../contexts/DataContext';
import { useLanguage } from '../../contexts/LanguageContext';
import { createSimpleDoc, upsertEnrolment } from '../../lib/firestoreService';
import {
  BentoCard,
  Button,
  EmptyState,
  Input,
  Modal,
  Select,
  StatusBadge,
  useToast,
} from '../ui/DesignSystem';

export const ClassesEnrolmentsPanel: React.FC<{
  mode: 'classes' | 'enrolments';
  onError: (msg: string | null) => void;
}> = ({ mode, onError }) => {
  const { profile, isDemoMode } = useAuth();
  const { data, refresh, mutateDemo, serverTime } = useData();
  const { t } = useLanguage();
  const { pushToast } = useToast();

  const [busy, setBusy] = useState(false);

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

  const [enrolOpen, setEnrolOpen] = useState(false);
  const [enrolForm, setEnrolForm] = useState({
    classId: '',
    studentEmail: '',
    studentName: '',
    studentCode: '',
  });

  const lecturers = useMemo(() => data.users.filter((u) => u.role === 'lecturer' && u.active), [data.users]);
  const monitors = useMemo(
    () => data.users.filter((u) => (u.role === 'class_monitor' || u.role === 'student') && u.active),
    [data.users]
  );

  if (!profile) return null;

  const handleCreateClass = async (e: React.FormEvent) => {
    e.preventDefault();
    onError(null);
    const subject = data.subjects.find((s) => s.id === classForm.subjectId);
    const lecturer = data.users.find((u) => u.uid === classForm.lecturerUid);
    const monitor = data.users.find((u) => u.uid === classForm.monitorUid);
    const semester = data.semesters.find((s) => s.id === classForm.semesterId);
    if (!subject) {
      onError(t.admin.selectSubject);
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
      pushToast({
        message: t.admin.classCreatedSuccess.replace('{code}', payload.code),
        tone: 'success',
      });
    } catch (err) {
      onError(err instanceof Error ? err.message : t.common.somethingWentWrong);
    } finally {
      setBusy(false);
    }
  };

  const handleCreateEnrolment = async (e: React.FormEvent) => {
    e.preventDefault();
    onError(null);
    const cls = data.classes.find((c) => c.id === enrolForm.classId);
    if (!cls) {
      onError(t.attendance.selectClassError);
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
      pushToast({
        message: t.admin.enrolCreatedSuccess
          .replace('{student}', payload.studentName)
          .replace('{className}', cls.name),
        tone: 'success',
      });
    } catch (err) {
      onError(err instanceof Error ? err.message : t.common.somethingWentWrong);
    } finally {
      setBusy(false);
    }
  };

  if (mode === 'classes') {
    return (
      <>
        <BentoCard className="p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-[19px] font-bold">{t.admin.classesTitle}</h2>
            <Button onClick={() => setClassOpen(true)}>
              <Plus className="w-4 h-4" />
              <span>{t.admin.addClass}</span>
            </Button>
          </div>
          {data.classes.length === 0 ? (
            <EmptyState
              icon={<GraduationCap className="w-6 h-6" />}
              title={t.admin.noClassesTitle}
              description={t.admin.noClassesDesc}
            />
          ) : (
            <div className="grid sm:grid-cols-2 gap-4">
              {data.classes.map((c) => (
                <div key={c.id} className="p-4 rounded-[14px] border border-line bg-surface-subtle space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="text-[14px] font-bold text-violet-ink">{c.code}</span>
                      <p className="text-[17px] font-bold text-ink">{c.name}</p>
                      <p className="text-[14px] text-ink-muted">{c.subjectName}</p>
                    </div>
                    <StatusBadge status={c.archived ? 'archived' : 'active'} />
                  </div>
                  <div className="text-[14px] text-ink-muted space-y-0.5">
                    <p>
                      {t.admin.lecturerLabel}: {c.lecturerName || t.common.unassigned}
                    </p>
                    <p>
                      {t.admin.monitorLabel}: {c.monitorName || t.common.unassigned}
                    </p>
                    <p className="tabular-nums">
                      {t.admin.lateThresholdLabel}: {c.lateThresholdMinutes} {t.attendance.minutes}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </BentoCard>

        <Modal open={classOpen} onClose={() => setClassOpen(false)} title={t.admin.modalCreateClassTitle}>
          <form onSubmit={(e) => void handleCreateClass(e)} className="space-y-4">
            <div className="grid sm:grid-cols-2 gap-3">
              <Input
                label={t.admin.classCodeLabel}
                required
                placeholder="CS301-A"
                value={classForm.code}
                onChange={(e) => setClassForm({ ...classForm, code: e.target.value })}
              />
              <Input
                label={t.admin.classNameLabel}
                required
                placeholder="CS301 Section A"
                value={classForm.name}
                onChange={(e) => setClassForm({ ...classForm, name: e.target.value })}
              />
            </div>
            <Select
              label={t.admin.subjectLabel}
              required
              value={classForm.subjectId}
              onChange={(e) => setClassForm({ ...classForm, subjectId: e.target.value })}
            >
              <option value="">{t.admin.selectSubject}</option>
              {data.subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.code} — {s.name}
                </option>
              ))}
            </Select>
            <Select
              label={t.admin.semesterLabel}
              value={classForm.semesterId}
              onChange={(e) => setClassForm({ ...classForm, semesterId: e.target.value })}
            >
              <option value="">{t.admin.selectSemester}</option>
              {data.semesters
                .filter((s) => !s.archived)
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
            </Select>
            <Select
              label={t.admin.assignedLecturerLabel}
              value={classForm.lecturerUid}
              onChange={(e) => setClassForm({ ...classForm, lecturerUid: e.target.value })}
            >
              <option value="">{t.admin.selectLecturer}</option>
              {lecturers.map((l) => (
                <option key={l.uid} value={l.uid}>
                  {l.name} ({l.email})
                </option>
              ))}
            </Select>
            <Select
              label={t.admin.monitorOptionalLabel}
              value={classForm.monitorUid}
              onChange={(e) => setClassForm({ ...classForm, monitorUid: e.target.value })}
            >
              <option value="">{t.common.none}</option>
              {monitors.map((m) => (
                <option key={m.uid} value={m.uid}>
                  {m.name} ({m.email})
                </option>
              ))}
            </Select>
            <Input
              label={t.admin.lateThresholdInputLabel}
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
      </>
    );
  }

  return (
    <>
      <BentoCard className="p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-[19px] font-bold tabular-nums">
            {t.admin.enrolmentsTitle} ({data.enrolments.length})
          </h2>
          <Button onClick={() => setEnrolOpen(true)}>
            <Plus className="w-4 h-4" />
            <span>{t.admin.enrolStudent}</span>
          </Button>
        </div>
        {data.enrolments.length === 0 ? (
          <EmptyState
            icon={<UserCheck className="w-6 h-6" />}
            title={t.admin.noEnrolmentsTitle}
            description={t.admin.noEnrolmentsDesc}
          />
        ) : (
          <div className="space-y-2.5">
            {data.enrolments.slice(0, 50).map((en) => (
              <div
                key={en.id}
                className="p-3.5 rounded-[14px] border border-line bg-surface-subtle flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div>
                  <p className="font-bold text-[15px] text-ink">
                    {en.studentName}{' '}
                    {en.studentCode ? <span className="tabular-nums">({en.studentCode})</span> : ''}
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
      </BentoCard>

      <Modal open={enrolOpen} onClose={() => setEnrolOpen(false)} title={t.admin.modalEnrolTitle}>
        <form onSubmit={(e) => void handleCreateEnrolment(e)} className="space-y-4">
          <Select
            label={t.attendance.classLabel}
            required
            value={enrolForm.classId}
            onChange={(e) => setEnrolForm({ ...enrolForm, classId: e.target.value })}
          >
            <option value="">{t.attendance.selectClass}</option>
            {data.classes
              .filter((c) => !c.archived)
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code} — {c.name}
                </option>
              ))}
          </Select>
          <Input
            label={t.admin.studentEmailLabel}
            type="email"
            required
            placeholder="student@college.edu.kh"
            value={enrolForm.studentEmail}
            onChange={(e) => setEnrolForm({ ...enrolForm, studentEmail: e.target.value })}
          />
          <Input
            label={t.admin.studentNameLabel}
            required
            placeholder="Sovann Pich"
            value={enrolForm.studentName}
            onChange={(e) => setEnrolForm({ ...enrolForm, studentName: e.target.value })}
          />
          <Input
            label={t.admin.studentIdLabel}
            placeholder="CS-2026-014"
            value={enrolForm.studentCode}
            onChange={(e) => setEnrolForm({ ...enrolForm, studentCode: e.target.value })}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setEnrolOpen(false)}>
              {t.common.cancel}
            </Button>
            <Button type="submit" disabled={busy}>
              {t.admin.enrolStudent}
            </Button>
          </div>
        </form>
      </Modal>
    </>
  );
};
