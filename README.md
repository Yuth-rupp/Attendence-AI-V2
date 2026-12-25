# Rollcall — Attendance in one tap.

A bilingual (**English / Khmer**), mobile-first, installable Progressive Web App (PWA) for college attendance management built with React 19, TypeScript, Tailwind CSS v4, Express, Firebase Authentication (Google Sign-In), and Cloud Firestore.

## Why Rollcall

Rollcall replaces slow paper registers and fragmented spreadsheets with a single workflow designed for real classrooms:

- **One-tap roll call & live Roll Strip**: Lecturers open their current or next scheduled class directly from Home, mark **Present**, **Late**, **Absent**, or **Leave** (with **Mark All Present** + **Undo**), and watch the **Roll Strip**—one tactile block per enrolled student—fill in live.
- **Rotating 30-second QR check-in**: Lecturers display a QR code that rotates every 30 seconds; students scan with their camera and receive clear next-step feedback for Present, Late, expired codes, or blocked cameras.
- **Student attendance clarity**: Students see attendance per subject (excluding approved leave from countable sessions) alongside an exact buffer line—how many more classes they can miss or need to attend consecutively to stay at or above the college's minimum threshold.
- **Role-scoped workflows**: Purpose-built experiences for **Administrator**, **Head of Department (HoD)**, **Lecturer**, **Class Monitor**, and **Student**, plus an isolated in-browser **Demo Mode** (`Enter as Lecturer` or `Enter as Student`) with instant role switching.
- **Timetable clash detection, leave approvals & reports**: Prevents lecturer, room, and class double-bookings, auto-updates matching attendance records when leave is approved, and exports formula-injection-safe CSV reports and full JSON backups.
- **Bilingual & accessible**: Complete English and Khmer (`Noto Sans Khmer`) localization, light/dark themes meeting WCAG AA contrast, icon-plus-label statuses (never color alone), 44px+ touch targets, and `prefers-reduced-motion` support.

---

## Architecture & Hosting Note

- **Frontend**: React 19 + TypeScript + Tailwind CSS v4 + `vite-plugin-pwa`, with `React.lazy` route code-splitting, offline app-shell caching, and local device drafts for offline manual roll call.
- **Backend (`server.ts`)**: Node.js + Express serving Vite middlewares in development and `dist/` in production on port `3000`. Verifies Firebase ID tokens (`firebase-admin/auth`), provides the authoritative `Asia/Phnom_Penh` clock, validates student CSV uploads, checks timetable clashes, and provides a stateless formula-injection-safe CSV sanitizer.
- **Database & Security Rules (`firestore.rules`)**: On AI Studio Google-hosted Starter Tier Firebase projects, server-side `firebase-admin` Firestore IAM access is unavailable. Accordingly, all data access, role enforcement, immediate deactivation lockout, class/department/substitute scoping, **rotating 30-second QR check-in validation**, optimistic concurrency version checks, mandatory post-submission correction reasons, and append-only audit logging are enforced directly in **Cloud Firestore Security Rules** (`firestore.rules`).

### How Rotating QR Check-In Works (Rules-Enforced)
1. When a lecturer (or assigned substitute) opens QR check-in for an `open` session, the client generates a 32-byte random hex `code` and writes `{ code, expiresAt, updatedAt: serverTimestamp() }` to `sessions/{sessionId}/private/qr` every 30 seconds (`expiresAt` must be in `(request.time, request.time + 45s]`).
2. Students can **never** read or list `sessions/{sessionId}/private/qr`.
3. The displayed QR encodes JSON `{ sessionId, code }`.
4. When an enrolled student scans the QR code, their client submits a create-only write to `attendanceRecords/{sessionId}__{email}` with the exact 21 whitelisted fields. Firestore Security Rules use `get()` to verify:
   - The session is `open` and the student is actively enrolled.
   - `qrCode` matches `sessions/{sessionId}/private/qr.code` and `expiresAt > request.time`.
   - Record ID, `studentUid`, `studentEmail`, `studentName`, `studentCode`, and `markedByUid` match the signed-in user.
   - `checkedInAt` and `updatedAt` are server timestamps (`request.time`).
   - `status` (`present` or `late`) matches `request.time` against `session.openedAtTs + lateThresholdMinutes`.
   - Students can create once per session and never update or delete records; extra fields are rejected.

### Student Attendance Buffer Formula
For each subject with countable sessions `total = present + late + absent` (excluding approved `leave`) and `attended = present + late`:
- Hidden when `total < 3` or when the college threshold `T` is outside `1..99`.
- `N = Math.floor((100 * attended - T * total) / T)`
  - When `N >= 0`: shows how many more classes the student can miss without dropping below `T%`.
  - When `N < 0`: calculates `Math.ceil((T * total - 100 * attended) / (100 - T))` consecutive classes needed to recover to `T%`.

---

## Setup & Environment Variables

Copy `.env.example` to `.env` for local or production deployment:

| Variable | Required | Description |
| :--- | :--- | :--- |
| `INITIAL_ADMIN_EMAIL` | Optional | Verified Google email allowed to bootstrap the first Administrator account. |

### Commands

```bash
npm install
npm run dev        # Start Express + Vite dev server on port 3000
npm run build      # Build production frontend bundle into dist/
npm run start      # Start production server (NODE_ENV=production node server.ts)
npm run lint       # TypeScript strict type-check
npm run lint:rules # Lint firestore.rules with @firebase/eslint-plugin-security-rules
npm test           # Run Express API & utility security tests (Vitest)
npm run test:rules # Run real Firestore Emulator security rules tests (requires Java)
```

---

## Access Control Matrix

### Express API Routes (`/api/*`)

| Route | Auth Required | Purpose & Controls |
| :--- | :--- | :--- |
| `GET /api/health` | No | Liveness check (`Asia/Phnom_Penh`). |
| `GET /api/time` | No | Server-authoritative `Asia/Phnom_Penh` timestamp & weekday. |
| `GET /api/bootstrap/status` | Bearer Firebase ID Token (verified email) | Checks whether caller matches `INITIAL_ADMIN_EMAIL` without exposing the email itself. |
| `POST /api/csv/preview` | Bearer Firebase ID Token + rate limit | Parses and Zod-validates student CSV with row-level error report. |
| `POST /api/export/csv` | Bearer Firebase ID Token + rate limit | **Stateless formula-injection sanitizer** over caller-supplied rows (does NOT query Firestore). Rejects smuggled `role`/`isAdmin` claims. When `getUserRole` is configured on self-hosted deployments with Firestore Admin IAM, restricts access to `admin`/`hod`/`lecturer` (`403` otherwise). On Starter Tier, row-level read access is enforced by `firestore.rules`. |
| `POST /api/timetable/validate-clash` | Bearer Firebase ID Token | Checks lecturer, room, and class schedule overlaps. |
| `POST /api/logs/error` | Rate limited | Records PII-scrubbed client error telemetry. |

> Removed endpoints: `/api/qr/sign` and `/api/qr/verify` were removed because server-side Firestore access is unavailable on Starter Tier; QR validation is enforced authoritatively by `firestore.rules` against `sessions/{sessionId}/private/qr`.

### Firestore Collections (`firestore.rules`)

| Collection | Admin | HoD | Lecturer | Class Monitor | Student |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `users/{uid}` | Read/Write | Read own dept | Read staff/students | Read own | Read own; update UI prefs only |
| `invites/{email}` | Full CRUD | None | None | None | Read own email; link UID once |
| `departments`, `subjects`, `academicYears`, `semesters`, `rooms`, `holidays` | Read/Write | Read | Read | Read | Read |
| `classes/{classId}` | Read/Write | Read own dept | Read own (`lecturerUid`), edit `lateThresholdMinutes` | Read own (`monitorUid`) | Get enrolled classes only |
| `enrolments/{id}` | Read/Write | Read own dept | Read own classes | Read own class | Read own; link UID once |
| `timetableEntries/{id}` | Full CRUD | Read own dept | Read own | Read own class | Read enrolled classes |
| `sessions/{id}` | Read/Create/Update | Read own dept | Read/Create/Update own; Substitute limited to assigned session only (no create); `openedAtTs` server-stamped on open & immutable | Read/Create/Update own `draft` only (cannot submit) | Get enrolled sessions |
| `sessions/{id}/private/qr` | Read/Write/Delete | None | Primary/Substitute of `open` session only (max 45s expiry, `updatedAt == request.time`) | None | **Denied (no read/list/write)** |
| `attendanceRecords/{id}` | Read/Write | Read own dept; mark `leave` on approval | Read/Write own & substitute sessions (reason required after submit) | Read/Write own `draft` sessions only | Read own; QR `create`-only once per open session with valid private code, server timestamp, exact 21 fields & calculated status (never update/delete) |
| `leaveRequests/{id}` | Read/Review | Read/Review own dept | Read/Review own classes | None | Read/Create own (`pending` only) |
| `notifications/{id}` | Own read/mark-read | Own read/mark-read | Own read/mark-read | Own read/mark-read | Own read/mark-read |
| `auditLogs/{id}` | Read + Append | Append own actions | Append own actions | Append own actions | Append own actions (update/delete always denied) |
| `settings/system` | Read/Write | Read | Read | Read | Read |

---

## Backup & Restore Procedure

1. **Backup**: Sign in as **Admin** -> **Admin** -> **Backup & Restore** -> click **Download Full JSON Backup**. Every export is recorded in `auditLogs`.
2. **Storage**: Store backup JSON files in an access-restricted, encrypted institutional backup store.
3. **Restore**:
   - Confirm the target Firebase project and database ID in `firebase-applet-config.json`.
   - From a secure operator workstation with Firebase Admin service-account credentials, restore collections in dependency order: `departments` -> `subjects` -> `academicYears` -> `semesters` -> `rooms` -> `holidays` -> `users` -> `invites` -> `classes` -> `enrolments` -> `timetableEntries` -> `sessions` -> `attendanceRecords` -> `leaveRequests` -> `settings`.
   - Never truncate or overwrite `auditLogs`; append a `RESTORE_BACKUP` entry once verified.

---

## Manual Launch Checklist

- [ ] **Review & Deploy Firestore Rules**: Audit `firestore.rules`, run `npm run lint:rules` and `npm run test:rules`, then deploy via `firebase deploy --only firestore:rules`.
- [ ] **Configure Firebase Authorized Domains**: In Firebase Console -> Authentication -> Settings -> Authorized domains, add your production college domain(s).
- [ ] **Set Environment Variables**: Set `INITIAL_ADMIN_EMAIL` in your hosting environment.
- [ ] **Schedule Backups**: Enable automated Cloud Firestore scheduled exports or weekly Admin JSON backup downloads.
- [ ] **Run Security Verification**: Run `npm run lint`, `npm test`, `npm run test:rules`, and `npm run build` before every release.
