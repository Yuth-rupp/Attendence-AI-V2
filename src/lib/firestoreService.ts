import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  type QueryConstraint,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  AcademicYear,
  AppNotification,
  AttendanceRecord,
  AttendanceSession,
  AuditLogEntry,
  ClassSection,
  Department,
  Enrolment,
  Holiday,
  LeaveRequest,
  Room,
  Semester,
  Subject,
  SystemSettings,
  TimetableEntry,
  UserInvite,
  UserProfile,
} from '../types/models';
import { getAuthoritativeNow, saveBlobFile, type ServerTimeInfo } from './api';

export const DEFAULT_SETTINGS: SystemSettings = {
  lowAttendanceThreshold: 80,
  retentionDays: 1095,
  privacyNoticeEn:
    'Rollcall collects only your verified college email, name, course enrolments, attendance timestamps, and leave requests for academic administration. Access is restricted by role, every change is recorded in an append-only audit log, and records are archived rather than deleted until the configured retention period expires.',
  privacyNoticeKm:
    'Rollcall ប្រមូលតែអ៊ីមែលមហាវិទ្យាល័យ ឈ្មោះ ការចុះឈ្មោះថ្នាក់រៀន ពេលវេលាវត្តមាន និងសំណើសុំច្បាប់សម្រាប់ការគ្រប់គ្រងការសិក្សាតែប៉ុណ្ណោះ។ សិទ្ធិចូលប្រើត្រូវបានកំណត់តាមតួនាទី ហើយរាល់ការកែប្រែត្រូវបានកត់ត្រាទុកដោយមិនអាចលុបបានឡើយ។',
  updatedAt: new Date().toISOString(),
};

export async function writeAuditLog(
  actor: UserProfile,
  entry: {
    action: string;
    targetCollection: string;
    targetId: string;
    oldValue?: string;
    newValue?: string;
    reason?: string;
  },
  clock: ServerTimeInfo = getAuthoritativeNow()
): Promise<AuditLogEntry> {
  const payload: Omit<AuditLogEntry, 'id'> = {
    actorUid: actor.uid,
    actorEmail: actor.email.toLowerCase(),
    actorRole: actor.role,
    action: entry.action,
    targetCollection: entry.targetCollection,
    targetId: entry.targetId,
    oldValue: entry.oldValue ?? '',
    newValue: entry.newValue ?? '',
    reason: entry.reason ?? '',
    createdAt: clock.iso,
  };
  try {
    const ref = await addDoc(collection(db, 'auditLogs'), payload);
    return { id: ref.id, ...payload };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'auditLogs');
  }
}

export async function createNotification(
  recipientUid: string,
  payload: Omit<AppNotification, 'id' | 'recipientUid' | 'read' | 'createdAt'>,
  clock: ServerTimeInfo = getAuthoritativeNow()
): Promise<void> {
  if (!recipientUid) return;
  try {
    await addDoc(collection(db, 'notifications'), {
      recipientUid,
      ...payload,
      read: false,
      createdAt: clock.iso,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'notifications');
  }
}

function normalizeDocTimestamps(raw: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = { ...raw };
  for (const key of ['updatedAt', 'checkedInAt', 'openedAt', 'createdAt', 'reviewedAt', 'submittedAt']) {
    const val = out[key];
    if (val instanceof Timestamp) {
      out[key] = val.toDate().toISOString();
    }
  }
  if (out.openedAtTs instanceof Timestamp) {
    out.openedAtMs = out.openedAtTs.toMillis();
  }
  return out;
}

async function listCollection<T>(colName: string, constraints: QueryConstraint[] = []): Promise<T[]> {
  try {
    const q = query(collection(db, colName), ...constraints);
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...normalizeDocTimestamps(d.data() as Record<string, unknown>) }) as T);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colName);
  }
}

export async function fetchSystemSettings(): Promise<SystemSettings> {
  try {
    const snap = await getDoc(doc(db, 'settings', 'system'));
    if (!snap.exists()) return DEFAULT_SETTINGS;
    return { ...DEFAULT_SETTINGS, ...(snap.data() as Partial<SystemSettings>) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export async function saveSystemSettings(actor: UserProfile, next: SystemSettings, old: SystemSettings): Promise<void> {
  const clock = getAuthoritativeNow();
  try {
    await setDoc(doc(db, 'settings', 'system'), {
      ...next,
      updatedAt: clock.iso,
      updatedByUid: actor.uid,
    });
    await writeAuditLog(actor, {
      action: 'UPDATE_SETTINGS',
      targetCollection: 'settings',
      targetId: 'system',
      oldValue: JSON.stringify({ threshold: old.lowAttendanceThreshold, retentionDays: old.retentionDays }),
      newValue: JSON.stringify({ threshold: next.lowAttendanceThreshold, retentionDays: next.retentionDays }),
    }, clock);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'settings/system');
  }
}

export async function loadRoleScopedData(user: UserProfile) {
  const email = user.email.toLowerCase();
  const [departments, subjects, academicYears, semesters, rooms, holidays, settings] = await Promise.all([
    listCollection<Department>('departments', [limit(100)]),
    listCollection<Subject>('subjects', [limit(200)]),
    listCollection<AcademicYear>('academicYears', [limit(30)]),
    listCollection<Semester>('semesters', [limit(60)]),
    listCollection<Room>('rooms', [limit(100)]),
    listCollection<Holiday>('holidays', [limit(100)]),
    fetchSystemSettings(),
  ]);

  let users: UserProfile[] = [];
  let invites: UserInvite[] = [];
  let classes: ClassSection[] = [];
  let enrolments: Enrolment[] = [];
  let timetableEntries: TimetableEntry[] = [];
  let sessions: AttendanceSession[] = [];
  let records: AttendanceRecord[] = [];
  let leaveRequests: LeaveRequest[] = [];
  let auditLogs: AuditLogEntry[] = [];

  if (user.role === 'admin') {
    [users, invites, classes, enrolments, timetableEntries, sessions, records, leaveRequests, auditLogs] =
      await Promise.all([
        listCollection<UserProfile>('users', [limit(500)]),
        listCollection<UserInvite>('invites', [limit(500)]),
        listCollection<ClassSection>('classes', [limit(300)]),
        listCollection<Enrolment>('enrolments', [limit(1000)]),
        listCollection<TimetableEntry>('timetableEntries', [limit(500)]),
        listCollection<AttendanceSession>('sessions', [limit(400)]),
        listCollection<AttendanceRecord>('attendanceRecords', [limit(1500)]),
        listCollection<LeaveRequest>('leaveRequests', [limit(300)]),
        listCollection<AuditLogEntry>('auditLogs', [orderBy('createdAt', 'desc'), limit(250)]),
      ]);
  } else if (user.role === 'hod') {
    const deptFilter = where('departmentId', '==', user.departmentId || '__none__');
    [users, classes, enrolments, timetableEntries, sessions, records, leaveRequests] = await Promise.all([
      listCollection<UserProfile>('users', [deptFilter, limit(300)]),
      listCollection<ClassSection>('classes', [deptFilter, limit(200)]),
      listCollection<Enrolment>('enrolments', [deptFilter, limit(800)]),
      listCollection<TimetableEntry>('timetableEntries', [deptFilter, limit(300)]),
      listCollection<AttendanceSession>('sessions', [deptFilter, limit(300)]),
      listCollection<AttendanceRecord>('attendanceRecords', [deptFilter, limit(1000)]),
      listCollection<LeaveRequest>('leaveRequests', [deptFilter, limit(250)]),
    ]);
  } else if (user.role === 'lecturer') {
    const [
      staffUsers,
      ownClasses,
      ownEnrolments,
      ownTimetable,
      ownSessions,
      subSessions,
      ownRecords,
      subRecords,
      ownLeave,
    ] = await Promise.all([
      listCollection<UserProfile>('users', [where('role', 'in', ['student', 'class_monitor', 'lecturer']), limit(300)]),
      listCollection<ClassSection>('classes', [where('lecturerUid', '==', user.uid), limit(100)]),
      listCollection<Enrolment>('enrolments', [where('lecturerUid', '==', user.uid), limit(500)]),
      listCollection<TimetableEntry>('timetableEntries', [where('lecturerUid', '==', user.uid), limit(150)]),
      listCollection<AttendanceSession>('sessions', [where('lecturerUid', '==', user.uid), limit(250)]),
      listCollection<AttendanceSession>('sessions', [where('substituteUid', '==', user.uid), limit(100)]),
      listCollection<AttendanceRecord>('attendanceRecords', [where('lecturerUid', '==', user.uid), limit(1000)]),
      listCollection<AttendanceRecord>('attendanceRecords', [where('substituteUid', '==', user.uid), limit(400)]),
      listCollection<LeaveRequest>('leaveRequests', [where('lecturerUid', '==', user.uid), limit(200)]),
    ]);
    users = staffUsers;
    classes = ownClasses;
    enrolments = ownEnrolments;
    timetableEntries = ownTimetable;
    const sessionMap = new Map<string, AttendanceSession>();
    for (const s of [...ownSessions, ...subSessions]) sessionMap.set(s.id, s);
    sessions = Array.from(sessionMap.values());
    const recMap = new Map<string, AttendanceRecord>();
    for (const r of [...ownRecords, ...subRecords]) recMap.set(r.id, r);
    records = Array.from(recMap.values());
    leaveRequests = ownLeave;
  } else if (user.role === 'class_monitor') {
    [classes, enrolments, sessions, records] = await Promise.all([
      listCollection<ClassSection>('classes', [where('monitorUid', '==', user.uid), limit(50)]),
      listCollection<Enrolment>('enrolments', [where('monitorUid', '==', user.uid), limit(300)]),
      listCollection<AttendanceSession>('sessions', [where('monitorUid', '==', user.uid), limit(150)]),
      listCollection<AttendanceRecord>('attendanceRecords', [where('monitorUid', '==', user.uid), limit(500)]),
    ]);
  } else {
    // Student: strictly own enrolments, own attendance records, own leave requests
    [enrolments, records, leaveRequests] = await Promise.all([
      listCollection<Enrolment>('enrolments', [where('studentEmail', '==', email), limit(50)]),
      listCollection<AttendanceRecord>('attendanceRecords', [where('studentEmail', '==', email), limit(500)]),
      listCollection<LeaveRequest>('leaveRequests', [where('studentUid', '==', user.uid), limit(100)]),
    ]);
  }

  const notifications = await listCollection<AppNotification>('notifications', [
    where('recipientUid', '==', user.uid),
    limit(100),
  ]);

  notifications.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  sessions.sort((a, b) => `${b.date} ${b.startTime}`.localeCompare(`${a.date} ${a.startTime}`));
  records.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  leaveRequests.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  return {
    users,
    invites,
    departments,
    subjects,
    academicYears,
    semesters,
    rooms,
    holidays,
    classes,
    enrolments,
    timetableEntries,
    sessions,
    records,
    leaveRequests,
    notifications,
    auditLogs,
    settings,
  };
}

export async function saveInvite(
  actor: UserProfile,
  invite: Omit<UserInvite, 'id' | 'createdAt' | 'updatedAt' | 'createdByUid' | 'linkedUid'> & { linkedUid?: string },
  clock: ServerTimeInfo = getAuthoritativeNow()
): Promise<UserInvite> {
  const normalizedEmail = invite.email.trim().toLowerCase();
  const payload: Omit<UserInvite, 'id'> = {
    email: normalizedEmail,
    name: invite.name.trim(),
    role: invite.role,
    departmentId: invite.departmentId,
    studentCode: invite.studentCode?.trim() ?? '',
    active: invite.active,
    linkedUid: invite.linkedUid ?? '',
    createdByUid: actor.uid,
    createdAt: clock.iso,
    updatedAt: clock.iso,
  };
  try {
    await setDoc(doc(db, 'invites', normalizedEmail), payload, { merge: true });
    await writeAuditLog(actor, {
      action: 'UPSERT_USER_INVITE',
      targetCollection: 'invites',
      targetId: normalizedEmail,
      newValue: JSON.stringify({ role: payload.role, active: payload.active, departmentId: payload.departmentId }),
    }, clock);
    return { id: normalizedEmail, ...payload };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `invites/${normalizedEmail}`);
  }
}

export async function deleteInviteDoc(actor: UserProfile, email: string): Promise<void> {
  const normalizedEmail = email.trim().toLowerCase();
  await deleteSimpleDoc(actor, 'invites', normalizedEmail, 'REVOKE_USER_INVITE');
}

export async function updateUserAccount(
  actor: UserProfile,
  targetUser: UserProfile,
  updates: Partial<Pick<UserProfile, 'name' | 'role' | 'active' | 'departmentId' | 'studentCode'>>
): Promise<void> {
  const clock = getAuthoritativeNow();
  try {
    await updateDoc(doc(db, 'users', targetUser.uid), {
      ...updates,
      updatedAt: clock.iso,
    });
    // Sync invite active/role state if invite exists
    const inviteRef = doc(db, 'invites', targetUser.email.toLowerCase());
    const inviteSnap = await getDoc(inviteRef);
    if (inviteSnap.exists()) {
      await updateDoc(inviteRef, {
        ...(updates.role ? { role: updates.role } : {}),
        ...(typeof updates.active === 'boolean' ? { active: updates.active } : {}),
        ...(updates.departmentId !== undefined ? { departmentId: updates.departmentId } : {}),
        ...(updates.name ? { name: updates.name } : {}),
        ...(updates.studentCode !== undefined ? { studentCode: updates.studentCode } : {}),
        updatedAt: clock.iso,
      });
    }
    await writeAuditLog(actor, {
      action: typeof updates.active === 'boolean' && updates.active !== targetUser.active
        ? updates.active ? 'ACTIVATE_USER' : 'DEACTIVATE_USER'
        : 'UPDATE_USER',
      targetCollection: 'users',
      targetId: targetUser.uid,
      oldValue: JSON.stringify({ role: targetUser.role, active: targetUser.active, departmentId: targetUser.departmentId, studentCode: targetUser.studentCode ?? '' }),
      newValue: JSON.stringify(updates),
    }, clock);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${targetUser.uid}`);
  }
}

export async function createSimpleDoc<T extends Record<string, unknown>>(
  actor: UserProfile,
  colName: string,
  data: T,
  action: string,
  clock: ServerTimeInfo = getAuthoritativeNow()
): Promise<string> {
  try {
    const ref = await addDoc(collection(db, colName), {
      ...data,
      createdAt: clock.iso,
      updatedAt: clock.iso,
    });
    const safeSummary = Object.fromEntries(Object.entries(data).filter(([k]) => k !== 'openedAtTs'));
    await writeAuditLog(actor, {
      action,
      targetCollection: colName,
      targetId: ref.id,
      newValue: JSON.stringify(safeSummary).slice(0, 400),
    }, clock);
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, colName);
  }
}

export async function updateSimpleDoc(
  actor: UserProfile,
  colName: string,
  docId: string,
  oldSummary: string,
  updates: Record<string, unknown>,
  action: string,
  reason?: string,
  clock: ServerTimeInfo = getAuthoritativeNow()
): Promise<void> {
  try {
    await updateDoc(doc(db, colName, docId), {
      ...updates,
      updatedAt: clock.iso,
    });
    const safeSummary = Object.fromEntries(Object.entries(updates).filter(([k]) => k !== 'openedAtTs'));
    await writeAuditLog(actor, {
      action,
      targetCollection: colName,
      targetId: docId,
      oldValue: oldSummary.slice(0, 400),
      newValue: JSON.stringify(safeSummary).slice(0, 400),
      reason,
    }, clock);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${colName}/${docId}`);
  }
}

export async function deleteSimpleDoc(
  actor: UserProfile,
  colName: string,
  docId: string,
  action: string
): Promise<void> {
  const clock = getAuthoritativeNow();
  try {
    await deleteDoc(doc(db, colName, docId));
    await writeAuditLog(actor, {
      action,
      targetCollection: colName,
      targetId: docId,
    }, clock);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${colName}/${docId}`);
  }
}

export async function upsertEnrolment(
  actor: UserProfile,
  payload: Omit<Enrolment, 'id' | 'createdAt' | 'updatedAt'>,
  clock: ServerTimeInfo = getAuthoritativeNow()
): Promise<Enrolment> {
  const normalizedEmail = payload.studentEmail.trim().toLowerCase();
  const id = `${payload.classId}__${normalizedEmail}`;
  const full: Omit<Enrolment, 'id'> = {
    ...payload,
    studentEmail: normalizedEmail,
    createdAt: clock.iso,
    updatedAt: clock.iso,
  };
  try {
    await setDoc(doc(db, 'enrolments', id), full, { merge: true });
    await writeAuditLog(actor, {
      action: 'UPSERT_ENROLMENT',
      targetCollection: 'enrolments',
      targetId: id,
      newValue: JSON.stringify({ classId: payload.classId, studentEmail: normalizedEmail, active: payload.active }),
    }, clock);
    return { id, ...full };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `enrolments/${id}`);
  }
}

export async function upsertAttendanceRecordWithVersion(
  actor: UserProfile,
  session: AttendanceSession,
  existing: AttendanceRecord | undefined,
  params: {
    studentUid: string;
    studentEmail: string;
    studentName: string;
    studentCode: string;
    status: AttendanceRecord['status'];
    method: AttendanceRecord['method'];
    checkedInAt?: string;
    correctionReason?: string;
    expectedBaseVersion?: number;
  },
  clock: ServerTimeInfo = getAuthoritativeNow()
): Promise<AttendanceRecord> {
  const normalizedEmail = params.studentEmail.trim().toLowerCase();
  const recordId = `${session.id}__${normalizedEmail}`;
  const ref = doc(db, 'attendanceRecords', recordId);

  // Optimistic concurrency check against live server doc to never silently overwrite a newer record
  let liveVersion = existing?.version ?? 0;
  let liveExists = Boolean(existing);
  try {
    const liveSnap = await getDoc(ref);
    if (liveSnap.exists()) {
      liveExists = true;
      liveVersion = Number(liveSnap.data().version ?? 1);
    }
  } catch {
    // Student QR create-only flow may not read before create if record doesn't exist
  }

  if (
    typeof params.expectedBaseVersion === 'number' &&
    liveExists &&
    liveVersion > params.expectedBaseVersion
  ) {
    throw new Error(
      `CONFLICT: A newer attendance record (v${liveVersion}) exists for ${params.studentName}. Please refresh before saving.`
    );
  }

  const nextVersion = liveExists ? liveVersion + 1 : 1;
  const payload: Omit<AttendanceRecord, 'id'> = {
    sessionId: session.id,
    classId: session.classId,
    className: session.className,
    subjectId: session.subjectId,
    subjectName: session.subjectName,
    departmentId: session.departmentId,
    date: session.date,
    lecturerUid: session.lecturerUid,
    substituteUid: session.substituteUid ?? '',
    monitorUid: session.monitorUid ?? '',
    studentUid: params.studentUid,
    studentEmail: normalizedEmail,
    studentName: params.studentName,
    studentCode: params.studentCode,
    status: params.status,
    method: params.method,
    checkedInAt: params.checkedInAt ?? existing?.checkedInAt ?? '',
    markedByUid: actor.uid,
    correctionReason: params.correctionReason ?? '',
    version: nextVersion,
    updatedAt: clock.iso,
  };

  try {
    if (!liveExists) {
      await setDoc(ref, payload);
    } else {
      await updateDoc(ref, payload);
    }

    if (session.status === 'submitted' || params.correctionReason) {
      await writeAuditLog(actor, {
        action: 'ATTENDANCE_CORRECTION',
        targetCollection: 'attendanceRecords',
        targetId: recordId,
        oldValue: existing?.status ?? 'none',
        newValue: params.status,
        reason: params.correctionReason || 'Post-submission update',
      }, clock);
    }

    return { id: recordId, ...payload };
  } catch (error) {
    handleFirestoreError(error, liveExists ? OperationType.UPDATE : OperationType.CREATE, `attendanceRecords/${recordId}`);
  }
}

export function generateQrCodeSecret(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function rotateSessionQr(
  sessionId: string
): Promise<{ qrPayload: string; code: string; expiresAtMs: number }> {
  const clock = getAuthoritativeNow();
  const code = generateQrCodeSecret();
  const expiresAtMs = clock.epochMs + 30_000;
  try {
    await setDoc(doc(db, 'sessions', sessionId, 'private', 'qr'), {
      code,
      expiresAt: Timestamp.fromMillis(expiresAtMs),
      updatedAt: serverTimestamp(),
    });
    return {
      qrPayload: JSON.stringify({ sessionId, code }),
      code,
      expiresAtMs,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `sessions/${sessionId}/private/qr`);
  }
}

export async function clearSessionQr(sessionId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'sessions', sessionId, 'private', 'qr'));
  } catch {
    // Best effort cleanup; expired/closed sessions reject QR check-ins in Firestore rules regardless.
  }
}

export async function submitStudentQrCheckIn(
  actor: UserProfile,
  sessionId: string,
  code: string
): Promise<{ session: AttendanceSession; status: 'present' | 'late' }> {
  const trimmedSessionId = sessionId.trim();
  const trimmedCode = code.trim();
  if (!trimmedSessionId || trimmedCode.length < 32 || trimmedCode.length > 256) {
    throw new Error('Invalid QR code payload. Please scan the latest QR code from your lecturer screen.');
  }

  let sessionSnap;
  try {
    sessionSnap = await getDoc(doc(db, 'sessions', trimmedSessionId));
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `sessions/${trimmedSessionId}`);
  }
  if (!sessionSnap.exists()) {
    throw new Error('Session not found or you are not enrolled in this class.');
  }

  const rawSession = sessionSnap.data() as Record<string, unknown>;
  const session = {
    id: sessionSnap.id,
    ...normalizeDocTimestamps(rawSession),
  } as AttendanceSession;

  if (session.status !== 'open') {
    throw new Error('This session is not open for QR check-in.');
  }

  const openedAtTs = rawSession.openedAtTs instanceof Timestamp ? rawSession.openedAtTs.toMillis() : session.openedAtMs;
  if (typeof openedAtTs !== 'number') {
    throw new Error('This session is missing an authoritative opening timestamp.');
  }

  const clock = getAuthoritativeNow();
  const thresholdMs = Math.round(session.lateThresholdMinutes) * 60_000;
  const status: 'present' | 'late' = clock.epochMs <= openedAtTs + thresholdMs ? 'present' : 'late';

  const normalizedEmail = actor.email.toLowerCase();
  const recordId = `${session.id}__${normalizedEmail}`;

  // Write the exact 21 fields whitelisted by firestore.rules canStudentQrCheckIn()
  const payload = {
    sessionId: session.id,
    classId: session.classId,
    className: session.className ?? '',
    subjectId: session.subjectId ?? '',
    subjectName: session.subjectName ?? '',
    departmentId: session.departmentId,
    date: session.date,
    lecturerUid: session.lecturerUid,
    substituteUid: session.substituteUid ?? '',
    monitorUid: session.monitorUid ?? '',
    studentUid: actor.uid,
    studentEmail: normalizedEmail,
    studentName: actor.name,
    studentCode: actor.studentCode ?? '',
    status,
    method: 'qr',
    checkedInAt: serverTimestamp(),
    markedByUid: actor.uid,
    qrCode: trimmedCode,
    version: 1,
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'attendanceRecords', recordId), payload);
    return { session, status };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `attendanceRecords/${recordId}`);
  }
}

function buildSessionRecordsConstraints(session: AttendanceSession, actor: UserProfile): QueryConstraint[] | null {
  const constraints: QueryConstraint[] = [where('sessionId', '==', session.id)];

  // Match firestore.rules attendanceRecords read predicates so rules never reject queries
  if (actor.role === 'hod') {
    constraints.push(where('departmentId', '==', actor.departmentId || '__none__'));
  } else if (actor.role === 'lecturer') {
    if (session.lecturerUid === actor.uid) {
      constraints.push(where('lecturerUid', '==', actor.uid));
    } else if (session.substituteUid === actor.uid) {
      constraints.push(where('substituteUid', '==', actor.uid));
    } else {
      return null;
    }
  } else if (actor.role === 'class_monitor') {
    constraints.push(where('monitorUid', '==', actor.uid));
  } else if (actor.role === 'student') {
    constraints.push(where('studentEmail', '==', actor.email.toLowerCase()));
  }

  constraints.push(limit(300));
  return constraints;
}

export async function fetchSessionRecordsOnce(
  session: AttendanceSession,
  actor: UserProfile
): Promise<AttendanceRecord[]> {
  const constraints = buildSessionRecordsConstraints(session, actor);
  if (!constraints) return [];
  const items = await listCollection<AttendanceRecord>('attendanceRecords', constraints);
  return items.sort((a, b) => (b.checkedInAt || b.updatedAt || '').localeCompare(a.checkedInAt || a.updatedAt || ''));
}

export function subscribeToSessionRecords(
  session: AttendanceSession,
  actor: UserProfile,
  onUpdate: (records: AttendanceRecord[]) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  const constraints = buildSessionRecordsConstraints(session, actor);
  if (!constraints) return () => {};
  const q = query(collection(db, 'attendanceRecords'), ...constraints);

  return onSnapshot(
    q,
    (snap) => {
      const next = snap.docs
        .map((d) => ({ id: d.id, ...normalizeDocTimestamps(d.data() as Record<string, unknown>) }) as AttendanceRecord)
        .sort((a, b) => (b.checkedInAt || b.updatedAt || '').localeCompare(a.checkedInAt || a.updatedAt || ''));
      onUpdate(next);
    },
    (err) => {
      onError?.(err instanceof Error ? err : new Error(String(err)));
    }
  );
}

export async function loadScopedCollections(
  user: UserProfile,
  keys: Array<
    | 'users'
    | 'invites'
    | 'departments'
    | 'subjects'
    | 'academicYears'
    | 'semesters'
    | 'rooms'
    | 'holidays'
    | 'classes'
    | 'enrolments'
    | 'timetableEntries'
    | 'sessions'
    | 'records'
    | 'leaveRequests'
    | 'notifications'
    | 'auditLogs'
    | 'settings'
  >
): Promise<Partial<Awaited<ReturnType<typeof loadRoleScopedData>>>> {
  const out: Record<string, unknown> = {};
  const email = user.email.toLowerCase();
  const tasks: Array<Promise<void>> = [];

  for (const key of keys) {
    if (key === 'departments') {
      tasks.push(listCollection<Department>('departments', [limit(100)]).then((v) => { out.departments = v; }));
    } else if (key === 'subjects') {
      tasks.push(listCollection<Subject>('subjects', [limit(200)]).then((v) => { out.subjects = v; }));
    } else if (key === 'academicYears') {
      tasks.push(listCollection<AcademicYear>('academicYears', [limit(30)]).then((v) => { out.academicYears = v; }));
    } else if (key === 'semesters') {
      tasks.push(listCollection<Semester>('semesters', [limit(60)]).then((v) => { out.semesters = v; }));
    } else if (key === 'rooms') {
      tasks.push(listCollection<Room>('rooms', [limit(100)]).then((v) => { out.rooms = v; }));
    } else if (key === 'holidays') {
      tasks.push(listCollection<Holiday>('holidays', [limit(100)]).then((v) => { out.holidays = v; }));
    } else if (key === 'settings') {
      tasks.push(fetchSystemSettings().then((v) => { out.settings = v; }));
    } else if (key === 'notifications') {
      tasks.push(
        listCollection<AppNotification>('notifications', [where('recipientUid', '==', user.uid), limit(100)]).then((v) => {
          v.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
          out.notifications = v;
        })
      );
    } else if (key === 'auditLogs' && user.role === 'admin') {
      tasks.push(
        listCollection<AuditLogEntry>('auditLogs', [orderBy('createdAt', 'desc'), limit(250)]).then((v) => {
          out.auditLogs = v;
        })
      );
    } else if (key === 'invites' && user.role === 'admin') {
      tasks.push(listCollection<UserInvite>('invites', [limit(500)]).then((v) => { out.invites = v; }));
    } else if (key === 'users') {
      if (user.role === 'admin') {
        tasks.push(listCollection<UserProfile>('users', [limit(500)]).then((v) => { out.users = v; }));
      } else if (user.role === 'hod') {
        tasks.push(
          listCollection<UserProfile>('users', [where('departmentId', '==', user.departmentId || '__none__'), limit(300)]).then((v) => {
            out.users = v;
          })
        );
      } else if (user.role === 'lecturer') {
        tasks.push(
          listCollection<UserProfile>('users', [where('role', 'in', ['student', 'class_monitor', 'lecturer']), limit(300)]).then((v) => {
            out.users = v;
          })
        );
      }
    } else if (key === 'classes') {
      const constraints: QueryConstraint[] =
        user.role === 'admin'
          ? [limit(300)]
          : user.role === 'hod'
            ? [where('departmentId', '==', user.departmentId || '__none__'), limit(200)]
            : user.role === 'lecturer'
              ? [where('lecturerUid', '==', user.uid), limit(100)]
              : [where('monitorUid', '==', user.uid), limit(50)];
      if (user.role !== 'student') {
        tasks.push(listCollection<ClassSection>('classes', constraints).then((v) => { out.classes = v; }));
      }
    } else if (key === 'enrolments') {
      const constraints: QueryConstraint[] =
        user.role === 'admin'
          ? [limit(1000)]
          : user.role === 'hod'
            ? [where('departmentId', '==', user.departmentId || '__none__'), limit(800)]
            : user.role === 'lecturer'
              ? [where('lecturerUid', '==', user.uid), limit(500)]
              : user.role === 'class_monitor'
                ? [where('monitorUid', '==', user.uid), limit(300)]
                : [where('studentEmail', '==', email), limit(50)];
      tasks.push(listCollection<Enrolment>('enrolments', constraints).then((v) => { out.enrolments = v; }));
    } else if (key === 'timetableEntries') {
      if (user.role === 'admin') {
        tasks.push(listCollection<TimetableEntry>('timetableEntries', [limit(500)]).then((v) => { out.timetableEntries = v; }));
      } else if (user.role === 'hod') {
        tasks.push(listCollection<TimetableEntry>('timetableEntries', [where('departmentId', '==', user.departmentId || '__none__'), limit(300)]).then((v) => { out.timetableEntries = v; }));
      } else if (user.role === 'lecturer') {
        tasks.push(listCollection<TimetableEntry>('timetableEntries', [where('lecturerUid', '==', user.uid), limit(150)]).then((v) => { out.timetableEntries = v; }));
      }
    } else if (key === 'sessions') {
      if (user.role === 'admin') {
        tasks.push(
          listCollection<AttendanceSession>('sessions', [limit(400)]).then((v) => {
            v.sort((a, b) => `${b.date} ${b.startTime}`.localeCompare(`${a.date} ${a.startTime}`));
            out.sessions = v;
          })
        );
      } else if (user.role === 'hod') {
        tasks.push(
          listCollection<AttendanceSession>('sessions', [where('departmentId', '==', user.departmentId || '__none__'), limit(300)]).then((v) => {
            v.sort((a, b) => `${b.date} ${b.startTime}`.localeCompare(`${a.date} ${a.startTime}`));
            out.sessions = v;
          })
        );
      } else if (user.role === 'lecturer') {
        tasks.push(
          Promise.all([
            listCollection<AttendanceSession>('sessions', [where('lecturerUid', '==', user.uid), limit(250)]),
            listCollection<AttendanceSession>('sessions', [where('substituteUid', '==', user.uid), limit(100)]),
          ]).then(([own, sub]) => {
            const map = new Map<string, AttendanceSession>();
            for (const s of [...own, ...sub]) map.set(s.id, s);
            const v = Array.from(map.values()).sort((a, b) => `${b.date} ${b.startTime}`.localeCompare(`${a.date} ${a.startTime}`));
            out.sessions = v;
          })
        );
      } else if (user.role === 'class_monitor') {
        tasks.push(
          listCollection<AttendanceSession>('sessions', [where('monitorUid', '==', user.uid), limit(150)]).then((v) => {
            v.sort((a, b) => `${b.date} ${b.startTime}`.localeCompare(`${a.date} ${a.startTime}`));
            out.sessions = v;
          })
        );
      }
    } else if (key === 'records') {
      if (user.role === 'admin') {
        tasks.push(
          listCollection<AttendanceRecord>('attendanceRecords', [limit(1500)]).then((v) => {
            v.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
            out.records = v;
          })
        );
      } else if (user.role === 'hod') {
        tasks.push(
          listCollection<AttendanceRecord>('attendanceRecords', [where('departmentId', '==', user.departmentId || '__none__'), limit(1000)]).then((v) => {
            v.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
            out.records = v;
          })
        );
      } else if (user.role === 'lecturer') {
        tasks.push(
          Promise.all([
            listCollection<AttendanceRecord>('attendanceRecords', [where('lecturerUid', '==', user.uid), limit(1000)]),
            listCollection<AttendanceRecord>('attendanceRecords', [where('substituteUid', '==', user.uid), limit(400)]),
          ]).then(([own, sub]) => {
            const map = new Map<string, AttendanceRecord>();
            for (const r of [...own, ...sub]) map.set(r.id, r);
            const v = Array.from(map.values()).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
            out.records = v;
          })
        );
      } else if (user.role === 'class_monitor') {
        tasks.push(
          listCollection<AttendanceRecord>('attendanceRecords', [where('monitorUid', '==', user.uid), limit(500)]).then((v) => {
            v.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
            out.records = v;
          })
        );
      } else {
        tasks.push(
          listCollection<AttendanceRecord>('attendanceRecords', [where('studentEmail', '==', email), limit(500)]).then((v) => {
            v.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
            out.records = v;
          })
        );
      }
    } else if (key === 'leaveRequests') {
      const constraints: QueryConstraint[] =
        user.role === 'admin'
          ? [limit(300)]
          : user.role === 'hod'
            ? [where('departmentId', '==', user.departmentId || '__none__'), limit(250)]
            : user.role === 'lecturer'
              ? [where('lecturerUid', '==', user.uid), limit(200)]
              : user.role === 'student'
                ? [where('studentUid', '==', user.uid), limit(100)]
                : [];
      if (constraints.length > 0) {
        tasks.push(
          listCollection<LeaveRequest>('leaveRequests', constraints).then((v) => {
            v.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
            out.leaveRequests = v;
          })
        );
      }
    }
  }

  await Promise.all(tasks);
  return out as Partial<Awaited<ReturnType<typeof loadRoleScopedData>>>;
}

export async function markNotificationRead(notifId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'notifications', notifId), { read: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `notifications/${notifId}`);
  }
}

export async function exportFullCollegeBackup(actor: UserProfile, data: Record<string, unknown>): Promise<void> {
  const clock = getAuthoritativeNow();
  await writeAuditLog(actor, {
    action: 'FULL_DATA_EXPORT',
    targetCollection: 'system',
    targetId: `backup_${clock.date}`,
    newValue: `Exported backup snapshot at ${clock.iso}`,
  }, clock);

  const payload = {
    exportedAt: clock.iso,
    timezone: clock.timezone,
    exportedBy: actor.email,
    schemaVersion: 1,
    collections: data,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8;' });
  await saveBlobFile(blob, `rollcall-backup-${clock.date}.json`);
}
