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
  UserRole,
} from '../types/models';
import { formatLocalPhnomPenhNow } from './api';

export interface IsolatedDemoStore {
  users: UserProfile[];
  invites: UserInvite[];
  departments: Department[];
  subjects: Subject[];
  academicYears: AcademicYear[];
  semesters: Semester[];
  rooms: Room[];
  holidays: Holiday[];
  classes: ClassSection[];
  enrolments: Enrolment[];
  timetableEntries: TimetableEntry[];
  sessions: AttendanceSession[];
  records: AttendanceRecord[];
  leaveRequests: LeaveRequest[];
  notifications: AppNotification[];
  auditLogs: AuditLogEntry[];
  settings: SystemSettings;
}

export function createIsolatedDemoStore(): IsolatedDemoStore {
  const clock = formatLocalPhnomPenhNow();
  const today = clock.date;
  const dow = clock.dayOfWeek;
  const nowIso = clock.iso;

  const users: UserProfile[] = [
    {
      uid: 'demo-admin',
      email: 'admin@demo.college.edu.kh',
      name: 'Sokha Chan (Demo Admin)',
      role: 'admin',
      active: true,
      departmentId: 'dept-cs',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      uid: 'demo-hod',
      email: 'hod.cs@demo.college.edu.kh',
      name: 'Dr. Dara Meas (Demo HoD)',
      role: 'hod',
      active: true,
      departmentId: 'dept-cs',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      uid: 'demo-lecturer',
      email: 'lecturer@demo.college.edu.kh',
      name: 'Prof. Vanna Keo (Demo Lecturer)',
      role: 'lecturer',
      active: true,
      departmentId: 'dept-cs',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      uid: 'demo-lecturer-2',
      email: 'substitute@demo.college.edu.kh',
      name: 'Prof. Rithy Nhem (Demo Substitute)',
      role: 'lecturer',
      active: true,
      departmentId: 'dept-cs',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      uid: 'demo-monitor',
      email: 'monitor@demo.college.edu.kh',
      name: 'Bopha Seng (Demo Monitor)',
      role: 'class_monitor',
      active: true,
      departmentId: 'dept-cs',
      studentCode: 'CS-2026-001',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      uid: 'demo-student',
      email: 'student@demo.college.edu.kh',
      name: 'Sovann Pich (Demo Student)',
      role: 'student',
      active: true,
      departmentId: 'dept-cs',
      studentCode: 'CS-2026-014',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      uid: 'demo-student-2',
      email: 'maly.chhun@demo.college.edu.kh',
      name: 'Maly Chhun (Demo Student)',
      role: 'student',
      active: true,
      departmentId: 'dept-cs',
      studentCode: 'CS-2026-015',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];

  const departments: Department[] = [
    { id: 'dept-cs', code: 'CS', name: 'Computer Science', hodUid: 'demo-hod', hodName: 'Dr. Dara Meas', createdAt: nowIso, updatedAt: nowIso },
    { id: 'dept-ba', code: 'BA', name: 'Business Administration', createdAt: nowIso, updatedAt: nowIso },
  ];

  const subjects: Subject[] = [
    { id: 'sub-web', code: 'CS301', name: 'Web Application Engineering', departmentId: 'dept-cs', credits: 3, createdAt: nowIso, updatedAt: nowIso },
    { id: 'sub-db', code: 'CS304', name: 'Database Systems', departmentId: 'dept-cs', credits: 3, createdAt: nowIso, updatedAt: nowIso },
  ];

  const academicYears: AcademicYear[] = [
    { id: 'ay-2026', name: '2025-2026', startDate: '2025-10-01', endDate: '2026-08-31', active: true, archived: false, createdAt: nowIso },
  ];

  const semesters: Semester[] = [
    { id: 'sem-1', academicYearId: 'ay-2026', name: 'Semester 2 (2026)', startDate: '2026-02-01', endDate: '2026-07-31', active: true, archived: false, createdAt: nowIso },
  ];

  const rooms: Room[] = [
    { id: 'room-a201', code: 'A201', name: 'Software Lab A201', building: 'Building A', capacity: 45, active: true, createdAt: nowIso },
    { id: 'room-b104', code: 'B104', name: 'Lecture Hall B104', building: 'Building B', capacity: 60, active: true, createdAt: nowIso },
  ];

  const holidays: Holiday[] = [
    { id: 'hol-kny', date: '2026-04-14', name: 'Khmer New Year', description: 'National Public Holiday', academicYearId: 'ay-2026', createdAt: nowIso },
  ];

  const classes: ClassSection[] = [
    {
      id: 'cls-cs301-a',
      code: 'CS301-A',
      name: 'CS301 Section A',
      subjectId: 'sub-web',
      subjectName: 'Web Application Engineering',
      departmentId: 'dept-cs',
      semesterId: 'sem-1',
      academicYearId: 'ay-2026',
      lecturerUid: 'demo-lecturer',
      lecturerEmail: 'lecturer@demo.college.edu.kh',
      lecturerName: 'Prof. Vanna Keo',
      monitorUid: 'demo-monitor',
      monitorEmail: 'monitor@demo.college.edu.kh',
      monitorName: 'Bopha Seng',
      roomId: 'room-a201',
      lateThresholdMinutes: 15,
      archived: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'cls-cs304-b',
      code: 'CS304-B',
      name: 'CS304 Section B',
      subjectId: 'sub-db',
      subjectName: 'Database Systems',
      departmentId: 'dept-cs',
      semesterId: 'sem-1',
      academicYearId: 'ay-2026',
      lecturerUid: 'demo-lecturer',
      lecturerEmail: 'lecturer@demo.college.edu.kh',
      lecturerName: 'Prof. Vanna Keo',
      monitorUid: 'demo-monitor',
      monitorEmail: 'monitor@demo.college.edu.kh',
      monitorName: 'Bopha Seng',
      roomId: 'room-b104',
      lateThresholdMinutes: 10,
      archived: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];

  const enrolments: Enrolment[] = [
    {
      id: 'cls-cs301-a__student@demo.college.edu.kh',
      classId: 'cls-cs301-a',
      className: 'CS301 Section A',
      subjectName: 'Web Application Engineering',
      departmentId: 'dept-cs',
      lecturerUid: 'demo-lecturer',
      monitorUid: 'demo-monitor',
      studentUid: 'demo-student',
      studentEmail: 'student@demo.college.edu.kh',
      studentName: 'Sovann Pich',
      studentCode: 'CS-2026-014',
      active: true,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'cls-cs301-a__maly.chhun@demo.college.edu.kh',
      classId: 'cls-cs301-a',
      className: 'CS301 Section A',
      subjectName: 'Web Application Engineering',
      departmentId: 'dept-cs',
      lecturerUid: 'demo-lecturer',
      monitorUid: 'demo-monitor',
      studentUid: 'demo-student-2',
      studentEmail: 'maly.chhun@demo.college.edu.kh',
      studentName: 'Maly Chhun',
      studentCode: 'CS-2026-015',
      active: true,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'cls-cs304-b__student@demo.college.edu.kh',
      classId: 'cls-cs304-b',
      className: 'CS304 Section B',
      subjectName: 'Database Systems',
      departmentId: 'dept-cs',
      lecturerUid: 'demo-lecturer',
      monitorUid: 'demo-monitor',
      studentUid: 'demo-student',
      studentEmail: 'student@demo.college.edu.kh',
      studentName: 'Sovann Pich',
      studentCode: 'CS-2026-014',
      active: true,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];

  const timetableEntries: TimetableEntry[] = [
    {
      id: 'tt-1',
      classId: 'cls-cs301-a',
      className: 'CS301 Section A',
      subjectName: 'Web Application Engineering',
      departmentId: 'dept-cs',
      semesterId: 'sem-1',
      lecturerUid: 'demo-lecturer',
      lecturerName: 'Prof. Vanna Keo',
      roomId: 'room-a201',
      roomCode: 'A201',
      dayOfWeek: dow,
      startTime: '08:00',
      endTime: '10:00',
      archived: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'tt-2',
      classId: 'cls-cs304-b',
      className: 'CS304 Section B',
      subjectName: 'Database Systems',
      departmentId: 'dept-cs',
      semesterId: 'sem-1',
      lecturerUid: 'demo-lecturer',
      lecturerName: 'Prof. Vanna Keo',
      roomId: 'room-b104',
      roomCode: 'B104',
      dayOfWeek: dow,
      startTime: '13:30',
      endTime: '15:30',
      archived: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];

  const rosterA = [
    { studentUid: 'demo-student', studentEmail: 'student@demo.college.edu.kh', studentName: 'Sovann Pich', studentCode: 'CS-2026-014' },
    { studentUid: 'demo-student-2', studentEmail: 'maly.chhun@demo.college.edu.kh', studentName: 'Maly Chhun', studentCode: 'CS-2026-015' },
  ];

  const sessions: AttendanceSession[] = [
    {
      id: 'sess-demo-1',
      classId: 'cls-cs301-a',
      className: 'CS301 Section A',
      subjectId: 'sub-web',
      subjectName: 'Web Application Engineering',
      departmentId: 'dept-cs',
      semesterId: 'sem-1',
      date: today,
      startTime: '08:00',
      endTime: '10:00',
      roomId: 'room-a201',
      roomCode: 'A201',
      lecturerUid: 'demo-lecturer',
      lecturerName: 'Prof. Vanna Keo',
      substituteUid: '',
      substituteName: '',
      monitorUid: 'demo-monitor',
      status: 'submitted',
      isMakeup: false,
      lateThresholdMinutes: 15,
      roster: rosterA,
      openedAt: nowIso,
      openedAtMs: clock.epochMs - 3600_000,
      submittedAt: nowIso,
      submittedByUid: 'demo-lecturer',
      version: 2,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'sess-demo-2',
      classId: 'cls-cs304-b',
      className: 'CS304 Section B',
      subjectId: 'sub-db',
      subjectName: 'Database Systems',
      departmentId: 'dept-cs',
      semesterId: 'sem-1',
      date: today,
      startTime: '13:30',
      endTime: '15:30',
      roomId: 'room-b104',
      roomCode: 'B104',
      lecturerUid: 'demo-lecturer',
      lecturerName: 'Prof. Vanna Keo',
      substituteUid: '',
      substituteName: '',
      monitorUid: 'demo-monitor',
      status: 'draft',
      isMakeup: false,
      lateThresholdMinutes: 10,
      roster: [rosterA[0]],
      openedAt: nowIso,
      openedAtMs: clock.epochMs,
      version: 1,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];

  const records: AttendanceRecord[] = [
    {
      id: 'sess-demo-1__student@demo.college.edu.kh',
      sessionId: 'sess-demo-1',
      classId: 'cls-cs301-a',
      className: 'CS301 Section A',
      subjectId: 'sub-web',
      subjectName: 'Web Application Engineering',
      departmentId: 'dept-cs',
      date: today,
      lecturerUid: 'demo-lecturer',
      substituteUid: '',
      monitorUid: 'demo-monitor',
      studentUid: 'demo-student',
      studentEmail: 'student@demo.college.edu.kh',
      studentName: 'Sovann Pich',
      studentCode: 'CS-2026-014',
      status: 'present',
      method: 'qr',
      checkedInAt: nowIso,
      markedByUid: 'demo-student',
      version: 1,
      updatedAt: nowIso,
    },
    {
      id: 'sess-demo-1__maly.chhun@demo.college.edu.kh',
      sessionId: 'sess-demo-1',
      classId: 'cls-cs301-a',
      className: 'CS301 Section A',
      subjectId: 'sub-web',
      subjectName: 'Web Application Engineering',
      departmentId: 'dept-cs',
      date: today,
      lecturerUid: 'demo-lecturer',
      substituteUid: '',
      monitorUid: 'demo-monitor',
      studentUid: 'demo-student-2',
      studentEmail: 'maly.chhun@demo.college.edu.kh',
      studentName: 'Maly Chhun',
      studentCode: 'CS-2026-015',
      status: 'absent',
      method: 'manual',
      markedByUid: 'demo-lecturer',
      version: 1,
      updatedAt: nowIso,
    },
  ];

  const leaveRequests: LeaveRequest[] = [
    {
      id: 'lr-demo-1',
      studentUid: 'demo-student',
      studentEmail: 'student@demo.college.edu.kh',
      studentName: 'Sovann Pich',
      studentCode: 'CS-2026-014',
      classId: 'cls-cs304-b',
      className: 'CS304 Section B',
      departmentId: 'dept-cs',
      lecturerUid: 'demo-lecturer',
      type: 'leave',
      fromDate: today,
      toDate: today,
      reason: 'Medical appointment at Calmette Hospital',
      status: 'pending',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];

  const notifications: AppNotification[] = [
    {
      id: 'notif-demo-1',
      recipientUid: 'demo-lecturer',
      title: 'Unsubmitted session reminder',
      body: 'CS304 Section B has a draft session awaiting confirmation.',
      kind: 'session_reminder',
      read: false,
      linkTab: 'attendance',
      createdAt: nowIso,
    },
    {
      id: 'notif-demo-2',
      recipientUid: 'demo-student',
      title: 'Check-in confirmed',
      body: 'Your QR check-in for CS301 Section A was recorded as Present.',
      kind: 'system',
      read: false,
      linkTab: 'checkin',
      createdAt: nowIso,
    },
  ];

  const auditLogs: AuditLogEntry[] = [
    {
      id: 'audit-demo-1',
      actorUid: 'demo-lecturer',
      actorEmail: 'lecturer@demo.college.edu.kh',
      actorRole: 'lecturer',
      action: 'SUBMIT_SESSION',
      targetCollection: 'sessions',
      targetId: 'sess-demo-1',
      oldValue: 'open',
      newValue: 'submitted',
      reason: 'Demo sandbox initial record',
      createdAt: nowIso,
    },
  ];

  const settings: SystemSettings = {
    lowAttendanceThreshold: 80,
    retentionDays: 1095,
    privacyNoticeEn:
      'Rollcall stores only academic attendance, timetable, and leave records needed to administer college courses. Access is strictly role-scoped, every modification is audited, and data is retained according to institutional policy.',
    privacyNoticeKm:
      'Rollcall រក្សាទុកតែទិន្នន័យវត្តមាន កាលវិភាគ និងសំណើសុំច្បាប់ដែលចាំបាច់សម្រាប់ការគ្រប់គ្រងការសិក្សាតែប៉ុណ្ណោះ។ សិទ្ធិចូលប្រើត្រូវបានកំណត់តាមតួនាទីយ៉ាងតឹងរ៉ឹង ហើយរាល់ការកែប្រែត្រូវបានកត់ត្រាទុក។',
    updatedAt: nowIso,
  };

  return {
    users,
    invites: [],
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

export function getDemoUserForRole(store: IsolatedDemoStore, role: UserRole): UserProfile {
  return store.users.find((u) => u.role === role) ?? store.users[0];
}
