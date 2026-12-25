import React, { useMemo, useState } from 'react';
import { CheckCircle2, FileCheck2, Plus, XCircle } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { useLanguage } from '../contexts/LanguageContext';
import {
  createNotification,
  createSimpleDoc,
  updateSimpleDoc,
  upsertAttendanceRecordWithVersion,
} from '../lib/firestoreService';
import type { LeaveRequest, LeaveRequestType } from '../types/models';
import {
  Button,
  Card,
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

const PAGE_SIZE = 10;

export const LeaveView: React.FC = () => {
  const { profile, isDemoMode } = useAuth();
  const { data, loading, error, refresh, mutateDemo, serverTime } = useData();
  const { t } = useLanguage();

  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  // Student submit modal
  const [newOpen, setNewOpen] = useState(false);
  const [form, setForm] = useState({
    classId: '',
    type: 'leave' as LeaveRequestType,
    fromDate: serverTime.date,
    toDate: serverTime.date,
    reason: '',
  });

  // Reviewer modal
  const [reviewTarget, setReviewTarget] = useState<LeaveRequest | null>(null);
  const [reviewDecision, setReviewDecision] = useState<'approved' | 'rejected'>('approved');
  const [reviewComment, setReviewComment] = useState('');

  const filtered = useMemo(() => {
    return data.leaveRequests.filter((r) => (statusFilter === 'all' ? true : r.status === statusFilter));
  }, [data.leaveRequests, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paged = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  if (!profile) return null;

  const isStudent = profile.role === 'student';
  const canReview = profile.role === 'admin' || profile.role === 'hod' || profile.role === 'lecturer';

  const handleSubmitRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionError(null);
    setActionSuccess(null);

    const enrolment = data.enrolments.find((en) => en.classId === form.classId);
    if (!enrolment) {
      setActionError('Please choose an enrolled class.');
      return;
    }
    if (form.toDate < form.fromDate) {
      setActionError('End date cannot be earlier than start date.');
      return;
    }
    if (form.reason.trim().length < 5) {
      setActionError('Please explain your reason (at least 5 characters).');
      return;
    }

    setBusy(true);
    try {
      const payload = {
        studentUid: profile.uid,
        studentEmail: profile.email.toLowerCase(),
        studentName: profile.name,
        studentCode: profile.studentCode ?? '',
        classId: enrolment.classId,
        className: enrolment.className,
        departmentId: enrolment.departmentId,
        lecturerUid: enrolment.lecturerUid,
        type: form.type,
        fromDate: form.fromDate,
        toDate: form.toDate,
        reason: form.reason.trim(),
        status: 'pending' as const,
      };
      if (isDemoMode) {
        mutateDemo((prev) => ({
          ...prev,
          leaveRequests: [
            { id: `lr-${Date.now()}`, ...payload, createdAt: serverTime.iso, updatedAt: serverTime.iso },
            ...prev.leaveRequests,
          ],
        }));
      } else {
        await createSimpleDoc(profile, 'leaveRequests', payload, 'SUBMIT_LEAVE_REQUEST');
        if (enrolment.lecturerUid) {
          await createNotification(enrolment.lecturerUid, {
            title: 'New Leave Request',
            body: `${profile.name} requested ${form.type} for ${enrolment.className} (${form.fromDate} to ${form.toDate}).`,
            kind: 'leave_status',
            linkTab: 'leave',
          });
        }
        await refresh();
      }
      setNewOpen(false);
      setForm({ classId: '', type: 'leave', fromDate: serverTime.date, toDate: serverTime.date, reason: '' });
      setActionSuccess('Leave request submitted and sent to your lecturer/HoD for review.');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to submit leave request.');
    } finally {
      setBusy(false);
    }
  };

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewTarget || reviewComment.trim().length < 2) {
      setActionError(t.leave.reviewerCommentRequired);
      return;
    }
    setActionError(null);
    setActionSuccess(null);
    setBusy(true);
    try {
      const updates = {
        status: reviewDecision,
        reviewerUid: profile.uid,
        reviewerName: profile.name,
        reviewerRole: profile.role,
        reviewerComment: reviewComment.trim(),
        reviewedAt: serverTime.iso,
      };

      // Find all matching sessions in date range to update to 'leave' when approved
      const matchingSessions =
        reviewDecision === 'approved'
          ? data.sessions.filter(
              (s) =>
                s.classId === reviewTarget.classId &&
                s.status !== 'cancelled' &&
                s.date >= reviewTarget.fromDate &&
                s.date <= reviewTarget.toDate
            )
          : [];

      if (isDemoMode) {
        mutateDemo((prev) => {
          const nextRecords = [...prev.records];
          for (const sess of matchingSessions) {
            const recId = `${sess.id}__${reviewTarget.studentEmail.toLowerCase()}`;
            const idx = nextRecords.findIndex((r) => r.id === recId);
            const updatedRec = {
              id: recId,
              sessionId: sess.id,
              classId: sess.classId,
              className: sess.className,
              subjectId: sess.subjectId,
              subjectName: sess.subjectName,
              departmentId: sess.departmentId,
              date: sess.date,
              lecturerUid: sess.lecturerUid,
              substituteUid: sess.substituteUid,
              monitorUid: sess.monitorUid,
              studentUid: reviewTarget.studentUid,
              studentEmail: reviewTarget.studentEmail.toLowerCase(),
              studentName: reviewTarget.studentName,
              studentCode: reviewTarget.studentCode,
              status: 'leave' as const,
              method: 'leave' as const,
              markedByUid: profile.uid,
              correctionReason: `Approved leave: ${reviewComment.trim()}`,
              version: idx >= 0 ? nextRecords[idx].version + 1 : 1,
              updatedAt: serverTime.iso,
            };
            if (idx >= 0) nextRecords[idx] = updatedRec;
            else nextRecords.unshift(updatedRec);
          }

          return {
            ...prev,
            leaveRequests: prev.leaveRequests.map((lr) =>
              lr.id === reviewTarget.id ? { ...lr, ...updates, updatedAt: serverTime.iso } : lr
            ),
            records: nextRecords,
            notifications: [
              {
                id: `notif-${Date.now()}`,
                recipientUid: reviewTarget.studentUid,
                title: `Leave request ${reviewDecision}`,
                body: `${reviewTarget.className} (${reviewTarget.fromDate}): ${reviewComment.trim()}`,
                kind: 'leave_status',
                read: false,
                linkTab: 'leave',
                createdAt: serverTime.iso,
              },
              ...prev.notifications,
            ],
          };
        });
      } else {
        await updateSimpleDoc(
          profile,
          'leaveRequests',
          reviewTarget.id,
          'status=pending',
          updates,
          reviewDecision === 'approved' ? 'APPROVE_LEAVE' : 'REJECT_LEAVE',
          reviewComment.trim()
        );

        // Update matching attendance sessions automatically on approval
        for (const sess of matchingSessions) {
          const existing = data.records.find(
            (r) => r.sessionId === sess.id && r.studentEmail.toLowerCase() === reviewTarget.studentEmail.toLowerCase()
          );
          await upsertAttendanceRecordWithVersion(profile, sess, existing, {
            studentUid: reviewTarget.studentUid,
            studentEmail: reviewTarget.studentEmail.toLowerCase(),
            studentName: reviewTarget.studentName,
            studentCode: reviewTarget.studentCode,
            status: 'leave',
            method: 'leave',
            correctionReason: `Approved leave (${reviewTarget.id}): ${reviewComment.trim()}`,
          });
        }

        await createNotification(reviewTarget.studentUid, {
          title: `Leave request ${reviewDecision}`,
          body: `${reviewTarget.className} (${reviewTarget.fromDate}–${reviewTarget.toDate}): ${reviewComment.trim()}`,
          kind: 'leave_status',
          linkTab: 'leave',
        });

        await refresh();
      }

      setActionSuccess(
        reviewDecision === 'approved'
          ? `Leave approved. Updated ${matchingSessions.length} matching session(s) to Leave.`
          : 'Leave request rejected and student notified.'
      );
      setReviewTarget(null);
      setReviewComment('');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to save review decision.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {(['all', 'pending', 'approved', 'rejected'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => {
                setStatusFilter(st);
                setPage(1);
              }}
              className={`min-h-[44px] px-4 py-2 rounded-[12px] text-[14px] font-semibold border transition-colors cursor-pointer ${
                statusFilter === st
                  ? 'bg-violet text-white border-violet'
                  : 'bg-surface text-ink border-line hover:bg-surface-subtle'
              }`}
            >
              {st === 'all' ? t.common.all : t.status[st]}
            </button>
          ))}
        </div>
        {isStudent && (
          <Button
            onClick={() => {
              setForm({
                classId: data.enrolments[0]?.classId ?? '',
                type: 'leave',
                fromDate: serverTime.date,
                toDate: serverTime.date,
                reason: '',
              });
              setNewOpen(true);
            }}
          >
            <Plus className="w-4 h-4" />
            <span>{t.leave.newRequest}</span>
          </Button>
        )}
      </div>

      {error && <ErrorBanner message={error} onRetry={() => void refresh()} />}
      {actionError && <ErrorBanner message={actionError} />}
      {actionSuccess && <SuccessBanner message={actionSuccess} />}

      {loading ? (
        <LoadingSkeleton rows={4} />
      ) : paged.length === 0 ? (
        <EmptyState
          icon={<FileCheck2 className="w-6 h-6" />}
          title="No leave or permission requests"
          description={
            isStudent
              ? 'Submit a leave or permission request whenever you need excused time away from class.'
              : 'Student leave requests in your assigned classes or department appear here.'
          }
        />
      ) : (
        <Card className="p-4 sm:p-5 space-y-4">
          <div className="space-y-3">
            {paged.map((req) => (
              <div
                key={req.id}
                className="p-4 rounded-[12px] border border-line bg-surface space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-[16px] text-ink">{req.studentName}</span>
                      {req.studentCode && (
                        <span className="text-[14px] text-ink-muted">({req.studentCode})</span>
                      )}
                      <span className="text-[14px] font-semibold text-violet-ink">
                        {req.type === 'leave' ? t.leave.typeLeave : t.leave.typePermission}
                      </span>
                    </div>
                    <p className="text-[14px] text-ink-muted tabular-nums">
                      {req.className} · {req.fromDate} to {req.toDate}
                    </p>
                  </div>
                  <StatusBadge status={req.status} />
                </div>

                <p className="text-[15px] text-ink bg-surface-subtle border border-line p-3 rounded-[12px]">
                  {req.reason}
                </p>

                {req.reviewerComment && (
                  <p className="text-[14px] text-ink-muted">
                    <strong className="text-ink">{req.reviewerName || 'Reviewer'}:</strong> {req.reviewerComment}
                  </p>
                )}

                {canReview && req.status === 'pending' && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    <Button
                      variant="success"
                      size="sm"
                      onClick={() => {
                        setReviewTarget(req);
                        setReviewDecision('approved');
                        setReviewComment('');
                      }}
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>{t.leave.approve}</span>
                    </Button>
                    <Button
                      variant="danger"
                      size="sm"
                      onClick={() => {
                        setReviewTarget(req);
                        setReviewDecision('rejected');
                        setReviewComment('');
                      }}
                    >
                      <XCircle className="w-4 h-4" />
                      <span>{t.leave.reject}</span>
                    </Button>
                  </div>
                )}
              </div>
            ))}
          </div>

          <PaginationBar page={page} totalPages={totalPages} totalItems={filtered.length} onPageChange={setPage} />
        </Card>
      )}

      {/* New Leave Request Modal */}
      <Modal open={newOpen} onClose={() => setNewOpen(false)} title={t.leave.newRequest}>
        <form onSubmit={(e) => void handleSubmitRequest(e)} className="space-y-4">
          <Select
            label="Class"
            required
            value={form.classId}
            onChange={(e) => setForm({ ...form, classId: e.target.value })}
          >
            <option value="">Select enrolled class</option>
            {data.enrolments
              .filter((e) => e.active)
              .map((en) => (
                <option key={en.id} value={en.classId}>
                  {en.className} {en.subjectName ? `— ${en.subjectName}` : ''}
                </option>
              ))}
          </Select>

          <Select
            label="Request Type"
            value={form.type}
            onChange={(e) => setForm({ ...form, type: e.target.value as LeaveRequestType })}
          >
            <option value="leave">{t.leave.typeLeave}</option>
            <option value="permission">{t.leave.typePermission}</option>
          </Select>

          <div className="grid grid-cols-2 gap-3">
            <Input
              label={t.leave.fromDate}
              type="date"
              required
              value={form.fromDate}
              onChange={(e) => setForm({ ...form, fromDate: e.target.value })}
            />
            <Input
              label={t.leave.toDate}
              type="date"
              required
              value={form.toDate}
              onChange={(e) => setForm({ ...form, toDate: e.target.value })}
            />
          </div>

          <Textarea
            label={t.common.reason}
            required
            value={form.reason}
            onChange={(e) => setForm({ ...form, reason: e.target.value })}
            placeholder="Describe why you need leave or permission..."
          />

          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setNewOpen(false)}>
              {t.common.cancel}
            </Button>
            <Button type="submit" disabled={busy}>
              {t.common.submit}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Review Decision Modal */}
      <Modal
        open={Boolean(reviewTarget)}
        onClose={() => setReviewTarget(null)}
        title={reviewDecision === 'approved' ? 'Approve Leave Request' : 'Reject Leave Request'}
      >
        <form onSubmit={(e) => void handleReviewSubmit(e)} className="space-y-4">
          <p className="text-[15px] text-ink-muted">
            <strong className="text-ink">{reviewTarget?.studentName}</strong> · {reviewTarget?.className} ({reviewTarget?.fromDate} to{' '}
            {reviewTarget?.toDate})
          </p>
          {reviewDecision === 'approved' && (
            <p className="text-[14px] text-present-ink font-semibold">
              Approving will automatically update matching sessions in this date range to Leave.
            </p>
          )}
          <Textarea
            label={t.leave.reviewerCommentRequired}
            required
            value={reviewComment}
            onChange={(e) => setReviewComment(e.target.value)}
            placeholder="Add a clear review comment..."
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setReviewTarget(null)}>
              {t.common.cancel}
            </Button>
            <Button type="submit" variant={reviewDecision === 'approved' ? 'success' : 'danger'} disabled={busy}>
              {reviewDecision === 'approved' ? t.leave.approve : t.leave.reject}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
