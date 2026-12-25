import fs from 'node:fs';
import path from 'node:path';
import {
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

const PROJECT_ID = 'smart-attendance-rules-test';

async function assertCleanDeny(promise: Promise<unknown>): Promise<void> {
  try {
    await promise;
    throw new Error('Expected Firestore operation to be denied by security rules, but it succeeded.');
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    expect(msg).not.toContain('maximum of 1000 expressions');
    expect(msg).toMatch(/PERMISSION_DENIED|permission-denied|false for/i);
  }
}
const VALID_CODE = 'a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90';
const WRONG_CODE = 'f0e1d2c3b4a5968778695a4b3c2d1e0ff0e1d2c3b4a5968778695a4b3c2d1e0f';

const SESSION_OPEN_ONTIME = 'sess-open-ontime';
const SESSION_OPEN_LATE = 'sess-open-late';
const SESSION_EXPIRED_QR = 'sess-expired-qr';
const SESSION_DRAFT = 'sess-draft';
const SESSION_SUBMITTED = 'sess-submitted';
const CLASS_ID = 'cls-cs301';

let testEnv: RulesTestEnvironment;

function makeRecordPayload(overrides: Record<string, unknown> = {}) {
  return {
    sessionId: SESSION_OPEN_ONTIME,
    classId: CLASS_ID,
    className: 'CS301 Section A',
    subjectId: 'subj-cs301',
    subjectName: 'Algorithms',
    departmentId: 'dept-cs',
    date: '2026-12-24',
    lecturerUid: 'lec-1',
    substituteUid: 'lec-sub',
    monitorUid: 'mon-1',
    studentUid: 'stu-1',
    studentEmail: 'student1@college.edu.kh',
    studentName: 'Sokha Meas',
    studentCode: 'STU-001',
    status: 'present',
    method: 'qr',
    checkedInAt: serverTimestamp(),
    markedByUid: 'stu-1',
    qrCode: VALID_CODE,
    version: 1,
    updatedAt: serverTimestamp(),
    ...overrides,
  };
}

function baseSession(overrides: Record<string, unknown> = {}) {
  return {
    classId: CLASS_ID,
    className: 'CS301 Section A',
    subjectId: 'subj-cs301',
    subjectName: 'Algorithms',
    departmentId: 'dept-cs',
    semesterId: 'sem-1',
    date: '2026-12-24',
    startTime: '08:00',
    endTime: '10:00',
    roomId: 'room-1',
    roomCode: 'A101',
    lecturerUid: 'lec-1',
    lecturerName: 'Dr. Dara',
    substituteUid: 'lec-sub',
    substituteName: 'Dr. Chan',
    monitorUid: 'mon-1',
    status: 'open',
    isMakeup: false,
    lateThresholdMinutes: 15,
    openedAtTs: Timestamp.fromMillis(Date.now() - 2 * 60_000),
    version: 1,
    createdAt: '2026-12-24T08:00:00+07:00',
    updatedAt: '2026-12-24T08:00:00+07:00',
    ...overrides,
  };
}

describe('Firestore Security Rules — Real Emulator Tests for QR Check-In', () => {
  beforeAll(async () => {
    const rules = fs.readFileSync(path.resolve('firestore.rules'), 'utf8');
    testEnv = await initializeTestEnvironment({
      projectId: PROJECT_ID,
      firestore: { rules },
    });
  });

  afterAll(async () => {
    await testEnv.cleanup();
  });

  beforeEach(async () => {
    await testEnv.clearFirestore();
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      const users = [
        { uid: 'adm-1', email: 'admin@college.edu.kh', name: 'Admin User', role: 'admin', active: true, departmentId: 'dept-cs' },
        { uid: 'lec-1', email: 'lecturer1@college.edu.kh', name: 'Dr. Dara', role: 'lecturer', active: true, departmentId: 'dept-cs' },
        { uid: 'lec-sub', email: 'sub@college.edu.kh', name: 'Dr. Chan', role: 'lecturer', active: true, departmentId: 'dept-cs' },
        { uid: 'lec-other', email: 'other@college.edu.kh', name: 'Dr. Other', role: 'lecturer', active: true, departmentId: 'dept-cs' },
        { uid: 'mon-1', email: 'monitor1@college.edu.kh', name: 'Monitor One', role: 'class_monitor', active: true, departmentId: 'dept-cs' },
        { uid: 'stu-1', email: 'student1@college.edu.kh', name: 'Sokha Meas', role: 'student', active: true, departmentId: 'dept-cs', studentCode: 'STU-001' },
        { uid: 'stu-2', email: 'student2@college.edu.kh', name: 'Dina Ros', role: 'student', active: true, departmentId: 'dept-cs', studentCode: 'STU-002' },
        { uid: 'stu-unenrolled', email: 'unenrolled@college.edu.kh', name: 'No Class', role: 'student', active: true, departmentId: 'dept-cs', studentCode: 'STU-003' },
        { uid: 'stu-deactivated', email: 'deactivated@college.edu.kh', name: 'Inactive Student', role: 'student', active: false, departmentId: 'dept-cs', studentCode: 'STU-004' },
        { uid: 'stu-nocode', email: 'nocode@college.edu.kh', name: 'No Code Student', role: 'student', active: true, departmentId: 'dept-cs' },
      ];
      for (const u of users) {
        await setDoc(doc(db, 'users', u.uid), u);
      }

      await setDoc(doc(db, 'classes', CLASS_ID), {
        code: 'CS301-A',
        name: 'CS301 Section A',
        departmentId: 'dept-cs',
        lecturerUid: 'lec-1',
        monitorUid: 'mon-1',
        lateThresholdMinutes: 15,
        archived: false,
      });

      const enrolled = [
        { uid: 'stu-1', email: 'student1@college.edu.kh', name: 'Sokha Meas', code: 'STU-001' },
        { uid: 'stu-2', email: 'student2@college.edu.kh', name: 'Dina Ros', code: 'STU-002' },
        { uid: 'stu-deactivated', email: 'deactivated@college.edu.kh', name: 'Inactive Student', code: 'STU-004' },
        { uid: 'stu-nocode', email: 'nocode@college.edu.kh', name: 'No Code Student', code: '' },
      ];
      for (const e of enrolled) {
        await setDoc(doc(db, 'enrolments', `${CLASS_ID}__${e.email}`), {
          classId: CLASS_ID,
          departmentId: 'dept-cs',
          lecturerUid: 'lec-1',
          monitorUid: 'mon-1',
          studentUid: e.uid,
          studentEmail: e.email,
          studentName: e.name,
          studentCode: e.code,
          active: true,
        });
      }

      await setDoc(doc(db, 'sessions', SESSION_OPEN_ONTIME), baseSession());
      await setDoc(
        doc(db, 'sessions', SESSION_OPEN_LATE),
        baseSession({ openedAtTs: Timestamp.fromMillis(Date.now() - 25 * 60_000) })
      );
      await setDoc(doc(db, 'sessions', SESSION_EXPIRED_QR), baseSession());
      await setDoc(doc(db, 'sessions', SESSION_DRAFT), baseSession({ status: 'draft' }));
      await setDoc(doc(db, 'sessions', SESSION_SUBMITTED), baseSession({ status: 'submitted' }));

      const futureExp = Timestamp.fromMillis(Date.now() + 30_000);
      const pastExp = Timestamp.fromMillis(Date.now() - 5_000);
      await setDoc(doc(db, 'sessions', SESSION_OPEN_ONTIME, 'private', 'qr'), {
        code: VALID_CODE,
        expiresAt: futureExp,
        updatedAt: Timestamp.now(),
      });
      await setDoc(doc(db, 'sessions', SESSION_OPEN_LATE, 'private', 'qr'), {
        code: VALID_CODE,
        expiresAt: futureExp,
        updatedAt: Timestamp.now(),
      });
      await setDoc(doc(db, 'sessions', SESSION_EXPIRED_QR, 'private', 'qr'), {
        code: VALID_CODE,
        expiresAt: pastExp,
        updatedAt: Timestamp.now(),
      });
      await setDoc(doc(db, 'sessions', SESSION_DRAFT, 'private', 'qr'), {
        code: VALID_CODE,
        expiresAt: futureExp,
        updatedAt: Timestamp.now(),
      });
      await setDoc(doc(db, 'sessions', SESSION_SUBMITTED, 'private', 'qr'), {
        code: VALID_CODE,
        expiresAt: futureExp,
        updatedAt: Timestamp.now(),
      });
    });
  });

  function ctxFor(uid: string, email: string, emailVerified = true) {
    return testEnv.authenticatedContext(uid, { email, email_verified: emailVerified }).firestore();
  }

  describe('sessions/{id}/private/qr access control', () => {
    it('allows primary lecturer and assigned substitute to write valid rotating QR code', async () => {
      const lecDb = ctxFor('lec-1', 'lecturer1@college.edu.kh');
      await assertSucceeds(
        setDoc(doc(lecDb, 'sessions', SESSION_OPEN_ONTIME, 'private', 'qr'), {
          code: VALID_CODE,
          expiresAt: Timestamp.fromMillis(Date.now() + 30_000),
          updatedAt: serverTimestamp(),
        })
      );

      const subDb = ctxFor('lec-sub', 'sub@college.edu.kh');
      await assertSucceeds(
        setDoc(doc(subDb, 'sessions', SESSION_OPEN_ONTIME, 'private', 'qr'), {
          code: WRONG_CODE,
          expiresAt: Timestamp.fromMillis(Date.now() + 30_000),
          updatedAt: serverTimestamp(),
        })
      );
    });

    it('denies unrelated lecturer, monitor, and student from writing or reading private/qr', async () => {
      const otherDb = ctxFor('lec-other', 'other@college.edu.kh');
      const monDb = ctxFor('mon-1', 'monitor1@college.edu.kh');
      const stuDb = ctxFor('stu-1', 'student1@college.edu.kh');

      const qrPayload = {
        code: VALID_CODE,
        expiresAt: Timestamp.fromMillis(Date.now() + 30_000),
        updatedAt: serverTimestamp(),
      };

      await assertCleanDeny(setDoc(doc(otherDb, 'sessions', SESSION_OPEN_ONTIME, 'private', 'qr'), qrPayload));
      await assertCleanDeny(setDoc(doc(monDb, 'sessions', SESSION_OPEN_ONTIME, 'private', 'qr'), qrPayload));
      await assertCleanDeny(setDoc(doc(stuDb, 'sessions', SESSION_OPEN_ONTIME, 'private', 'qr'), qrPayload));

      await assertCleanDeny(getDoc(doc(stuDb, 'sessions', SESSION_OPEN_ONTIME, 'private', 'qr')));
      await assertCleanDeny(getDocs(collection(stuDb, 'sessions', SESSION_OPEN_ONTIME, 'private')));
      await assertCleanDeny(getDoc(doc(monDb, 'sessions', SESSION_OPEN_ONTIME, 'private', 'qr')));
      await assertCleanDeny(getDoc(doc(otherDb, 'sessions', SESSION_OPEN_ONTIME, 'private', 'qr')));
    });

    it('rejects QR expiry > 45s, non-server updatedAt, short code, or draft session QR writes', async () => {
      const lecDb = ctxFor('lec-1', 'lecturer1@college.edu.kh');

      await assertCleanDeny(
        setDoc(doc(lecDb, 'sessions', SESSION_OPEN_ONTIME, 'private', 'qr'), {
          code: VALID_CODE,
          expiresAt: Timestamp.fromMillis(Date.now() + 60_000),
          updatedAt: serverTimestamp(),
        })
      );

      await assertCleanDeny(
        setDoc(doc(lecDb, 'sessions', SESSION_OPEN_ONTIME, 'private', 'qr'), {
          code: 'too-short',
          expiresAt: Timestamp.fromMillis(Date.now() + 30_000),
          updatedAt: serverTimestamp(),
        })
      );

      await assertCleanDeny(
        setDoc(doc(lecDb, 'sessions', SESSION_OPEN_ONTIME, 'private', 'qr'), {
          code: VALID_CODE,
          expiresAt: Timestamp.fromMillis(Date.now() + 30_000),
          updatedAt: Timestamp.now(),
        })
      );

      await assertCleanDeny(
        setDoc(doc(lecDb, 'sessions', SESSION_DRAFT, 'private', 'qr'), {
          code: VALID_CODE,
          expiresAt: Timestamp.fromMillis(Date.now() + 30_000),
          updatedAt: serverTimestamp(),
        })
      );
    });

    it('prevents tampering with openedAtTs on an already-open session', async () => {
      const lecDb = ctxFor('lec-1', 'lecturer1@college.edu.kh');
      await assertCleanDeny(
        updateDoc(doc(lecDb, 'sessions', SESSION_OPEN_ONTIME), {
          openedAtTs: Timestamp.fromMillis(Date.now() + 60 * 60_000),
          version: 2,
        })
      );
    });
  });

  describe('Student QR check-in enforcement', () => {
    it('allows enrolled student on-time check-in as present with valid code and server timestamps', async () => {
      const stuDb = ctxFor('stu-1', 'student1@college.edu.kh');
      const recId = `${SESSION_OPEN_ONTIME}__student1@college.edu.kh`;
      await assertSucceeds(setDoc(doc(stuDb, 'attendanceRecords', recId), makeRecordPayload()));
    });

    it('allows enrolled student past late threshold to check in strictly as late', async () => {
      const stuDb = ctxFor('stu-1', 'student1@college.edu.kh');
      const recId = `${SESSION_OPEN_LATE}__student1@college.edu.kh`;
      await assertSucceeds(
        setDoc(
          doc(stuDb, 'attendanceRecords', recId),
          makeRecordPayload({
            sessionId: SESSION_OPEN_LATE,
            status: 'late',
          })
        )
      );
    });

    it('denies check-in without a qrCode field', async () => {
      const stuDb = ctxFor('stu-1', 'student1@college.edu.kh');
      const recId = `${SESSION_OPEN_ONTIME}__student1@college.edu.kh`;
      const payload = makeRecordPayload();
      delete (payload as Record<string, unknown>).qrCode;
      await assertCleanDeny(setDoc(doc(stuDb, 'attendanceRecords', recId), payload));
    });

    it('denies check-in with a wrong code', async () => {
      const stuDb = ctxFor('stu-1', 'student1@college.edu.kh');
      const recId = `${SESSION_OPEN_ONTIME}__student1@college.edu.kh`;
      await assertCleanDeny(
        setDoc(doc(stuDb, 'attendanceRecords', recId), makeRecordPayload({ qrCode: WRONG_CODE }))
      );
    });

    it('denies check-in with an expired QR code', async () => {
      const stuDb = ctxFor('stu-1', 'student1@college.edu.kh');
      const recId = `${SESSION_EXPIRED_QR}__student1@college.edu.kh`;
      await assertCleanDeny(
        setDoc(
          doc(stuDb, 'attendanceRecords', recId),
          makeRecordPayload({ sessionId: SESSION_EXPIRED_QR })
        )
      );
    });

    it('denies forged status (on-time claiming late, late claiming present, absent, or leave)', async () => {
      const stuDb = ctxFor('stu-1', 'student1@college.edu.kh');
      const onTimeRecId = `${SESSION_OPEN_ONTIME}__student1@college.edu.kh`;
      const lateRecId = `${SESSION_OPEN_LATE}__student1@college.edu.kh`;

      await assertCleanDeny(
        setDoc(doc(stuDb, 'attendanceRecords', onTimeRecId), makeRecordPayload({ status: 'late' }))
      );
      await assertCleanDeny(
        setDoc(doc(stuDb, 'attendanceRecords', onTimeRecId), makeRecordPayload({ status: 'absent' }))
      );
      await assertCleanDeny(
        setDoc(doc(stuDb, 'attendanceRecords', onTimeRecId), makeRecordPayload({ status: 'leave' }))
      );
      await assertCleanDeny(
        setDoc(
          doc(stuDb, 'attendanceRecords', lateRecId),
          makeRecordPayload({ sessionId: SESSION_OPEN_LATE, status: 'present' })
        )
      );
    });

    it('denies check-in using another student record ID, UID, or email', async () => {
      const stuDb = ctxFor('stu-1', 'student1@college.edu.kh');
      const otherRecId = `${SESSION_OPEN_ONTIME}__student2@college.edu.kh`;

      // Another student's doc ID
      await assertCleanDeny(setDoc(doc(stuDb, 'attendanceRecords', otherRecId), makeRecordPayload()));

      // Matching other student's doc ID, UID, and email
      await assertCleanDeny(
        setDoc(
          doc(stuDb, 'attendanceRecords', otherRecId),
          makeRecordPayload({
            studentUid: 'stu-2',
            studentEmail: 'student2@college.edu.kh',
            studentName: 'Dina Ros',
            studentCode: 'STU-002',
            markedByUid: 'stu-2',
          })
        )
      );

      // Own doc ID with spoofed studentUid
      const ownRecId = `${SESSION_OPEN_ONTIME}__student1@college.edu.kh`;
      await assertCleanDeny(
        setDoc(doc(stuDb, 'attendanceRecords', ownRecId), makeRecordPayload({ studentUid: 'stu-2' }))
      );
    });

    it('denies check-in by an unenrolled student', async () => {
      const unenrolledDb = ctxFor('stu-unenrolled', 'unenrolled@college.edu.kh');
      const recId = `${SESSION_OPEN_ONTIME}__unenrolled@college.edu.kh`;
      await assertCleanDeny(
        setDoc(
          doc(unenrolledDb, 'attendanceRecords', recId),
          makeRecordPayload({
            studentUid: 'stu-unenrolled',
            studentEmail: 'unenrolled@college.edu.kh',
            studentName: 'No Class',
            studentCode: 'STU-003',
            markedByUid: 'stu-unenrolled',
          })
        )
      );
    });

    it('denies check-in to draft or submitted sessions', async () => {
      const stuDb = ctxFor('stu-1', 'student1@college.edu.kh');
      await assertCleanDeny(
        setDoc(
          doc(stuDb, 'attendanceRecords', `${SESSION_DRAFT}__student1@college.edu.kh`),
          makeRecordPayload({ sessionId: SESSION_DRAFT })
        )
      );
      await assertCleanDeny(
        setDoc(
          doc(stuDb, 'attendanceRecords', `${SESSION_SUBMITTED}__student1@college.edu.kh`),
          makeRecordPayload({ sessionId: SESSION_SUBMITTED })
        )
      );
    });

    it('denies client-supplied fake timestamps, extra fields, duplicate check-ins, and updates', async () => {
      const stuDb = ctxFor('stu-1', 'student1@college.edu.kh');
      const recId = `${SESSION_OPEN_ONTIME}__student1@college.edu.kh`;

      // Client-supplied fake timestamp
      await assertCleanDeny(
        setDoc(
          doc(stuDb, 'attendanceRecords', recId),
          makeRecordPayload({ checkedInAt: Timestamp.fromMillis(Date.now() - 10_000) })
        )
      );

      // Extra field (e.g., forged qrReceiptSig or correctionReason)
      await assertCleanDeny(
        setDoc(
          doc(stuDb, 'attendanceRecords', recId),
          makeRecordPayload({ qrReceiptSig: 'forged-sig' })
        )
      );
      await assertCleanDeny(
        setDoc(
          doc(stuDb, 'attendanceRecords', recId),
          makeRecordPayload({ extra: true })
        )
      );

      // First valid check-in succeeds
      await assertSucceeds(setDoc(doc(stuDb, 'attendanceRecords', recId), makeRecordPayload()));

      // Duplicate create fails (already exists -> Firestore evaluates as update)
      await assertCleanDeny(setDoc(doc(stuDb, 'attendanceRecords', recId), makeRecordPayload()));

      // Explicit update fails
      await assertCleanDeny(updateDoc(doc(stuDb, 'attendanceRecords', recId), { status: 'present', version: 2 }));
    });

    it('denies check-in by a deactivated student', async () => {
      const deactivatedDb = ctxFor('stu-deactivated', 'deactivated@college.edu.kh');
      const recId = `${SESSION_OPEN_ONTIME}__deactivated@college.edu.kh`;
      await assertCleanDeny(
        setDoc(
          doc(deactivatedDb, 'attendanceRecords', recId),
          makeRecordPayload({
            studentUid: 'stu-deactivated',
            studentEmail: 'deactivated@college.edu.kh',
            studentName: 'Inactive Student',
            studentCode: 'STU-004',
            markedByUid: 'stu-deactivated',
          })
        )
      );
    });

    it('requires empty studentCode when user profile has no studentCode field', async () => {
      const noCodeDb = ctxFor('stu-nocode', 'nocode@college.edu.kh');
      const recId = `${SESSION_OPEN_ONTIME}__nocode@college.edu.kh`;

      // Trying to invent a fake studentCode fails cleanly (not expression limit)
      await assertCleanDeny(
        setDoc(
          doc(noCodeDb, 'attendanceRecords', recId),
          makeRecordPayload({
            studentUid: 'stu-nocode',
            studentEmail: 'nocode@college.edu.kh',
            studentName: 'No Code Student',
            studentCode: 'FAKE-999',
            markedByUid: 'stu-nocode',
          })
        )
      );

      // Passing empty string succeeds
      await assertSucceeds(
        setDoc(
          doc(noCodeDb, 'attendanceRecords', recId),
          makeRecordPayload({
            studentUid: 'stu-nocode',
            studentEmail: 'nocode@college.edu.kh',
            studentName: 'No Code Student',
            studentCode: '',
            markedByUid: 'stu-nocode',
          })
        )
      );
    });

    it('allows primary lecturer manual create and version-incremented update while denying student update cleanly', async () => {
      const lecDb = ctxFor('lec-1', 'lecturer1@college.edu.kh');
      const stuDb = ctxFor('stu-1', 'student1@college.edu.kh');
      const recId = `${SESSION_OPEN_ONTIME}__student1@college.edu.kh`;

      await assertSucceeds(
        setDoc(doc(lecDb, 'attendanceRecords', recId), {
          sessionId: SESSION_OPEN_ONTIME,
          classId: CLASS_ID,
          departmentId: 'dept-cs',
          lecturerUid: 'lec-1',
          substituteUid: 'lec-sub',
          monitorUid: 'mon-1',
          studentUid: 'stu-1',
          studentEmail: 'student1@college.edu.kh',
          studentName: 'Sokha Meas',
          studentCode: 'STU-001',
          status: 'present',
          method: 'manual',
          markedByUid: 'lec-1',
          version: 1,
          updatedAt: '2026-12-24T08:05:00+07:00',
        })
      );

      await assertSucceeds(
        updateDoc(doc(lecDb, 'attendanceRecords', recId), {
          status: 'late',
          version: 2,
          updatedAt: '2026-12-24T08:16:00+07:00',
        })
      );

      await assertCleanDeny(
        updateDoc(doc(stuDb, 'attendanceRecords', recId), { status: 'present', version: 3 })
      );
      await assertCleanDeny(
        setDoc(doc(stuDb, 'attendanceRecords', `${SESSION_OPEN_ONTIME}__student2@college.edu.kh`), makeRecordPayload())
      );
      await assertCleanDeny(
        setDoc(
          doc(stuDb, 'attendanceRecords', `${SESSION_EXPIRED_QR}__student1@college.edu.kh`),
          makeRecordPayload({ sessionId: SESSION_EXPIRED_QR })
        )
      );
    });
  });
});
