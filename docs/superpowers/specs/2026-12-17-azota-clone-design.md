# Azota Clone (`azota-app`) — Full Design Specification

**Date:** 2026-12-17  
**Status:** Draft for Verification  
**Approach:** Approach A — Monolithic Next.js App Router + PostgreSQL (Prisma) + Pluggable Storage Adapter (Local Disk in Dev, Vercel Blob / S3 in Production)

---

## 1. Goals & Scope

Build a clean, zero-ad, Vietnamese-first web application replicating Azota's core teaching, homework, exam, and supervision workflows, deployable from GitHub to **Vercel + Neon Postgres + Vercel Blob** (and runnable locally with local Postgres + local disk storage).

### Core Principles
- **Zero ads, clean Vietnamese UI**: Faithful to Azota's terminology (`Bài tập`, `Đề thi`, `Quản lý lớp`, `Đây là tôi`, `Yêu cầu xác thực lại`, `Chấm bài`, `Lời phê`, `Yêu cầu nộp lại bài`, `Giám sát thi`).
- **Two-role + Guest model**: Teachers (`TEACHER`) manage classes, rosters, homework, exams, and grading; Students (`STUDENT`) bind to class rosters and submit work; Guests submit without login when `requireLogin` is disabled.
- **Azota-accurate supervision**: Violation logging & warnings without ever auto-submitting on tab switch; OS file-picker pause; mobile fullscreen exemption.

---

## 2. Tech Stack & Architecture

| Layer | Choice | Rationale |
|---|---|---|
| **Framework** | Next.js 15+ (App Router, TypeScript, Tailwind CSS) | Full-stack SSR/API routes, seamless Vercel deployment |
| **Database & ORM** | PostgreSQL + Prisma ORM (`@prisma/client`) | Relational integrity for classes, rosters, attempts, grading; Neon-compatible |
| **Auth & Sessions** | Custom HTTP-only JWT (`jose`) + `bcryptjs` | Zero external OAuth setup; supports Teacher/Student auth + scoped Guest tokens |
| **Storage** | Pluggable `StorageProvider` (`local` / `vercel-blob` / `s3`) | Zero-cost local dev in `.uploads/`, production-ready on Vercel Blob (`@vercel/blob`) |
| **Document Parsing** | `jszip` + `fast-xml-parser` (`.docx`), `pdf-parse` / `pdfjs-dist` (`.pdf`), `xlsx` (Excel) | Preserves `.docx` bold/underline/red-text formatting & embedded media for answer-key detection |
| **In-Browser Rendering** | `pdfjs-dist` (PDF), `mammoth` (`.docx`), `xlsx` (spreadsheets), `katex` (math), `qrcode` (QR) | View & annotate student work without forced downloads |
| **Icons & UI** | `lucide-react` + Tailwind CSS | Clean, fast, responsive Vietnamese UI |

### Project Directory Layout (`azota-app/`)
```text
azota-app/
├── prisma/
│   ├── schema.prisma
│   └── seed.ts
├── src/
│   ├── app/
│   │   ├── (auth)/            # /login, /register
│   │   ├── (teacher)/         # /teacher/... (dashboard, classes, homework, exams)
│   │   ├── (student)/         # /student/... (classes, history)
│   │   ├── bt/[slug]/         # Public/class Homework entry & submission
│   │   ├── thi/[slug]/        # Public/class Exam entry, taking, and result
│   │   └── api/               # REST API route handlers
│   ├── components/
│   │   ├── grading/           # Interactive grading canvas & toolbar
│   │   ├── exam/              # Parser preview, manual editor, exam runner, supervision
│   │   ├── viewer/            # In-browser PDF/Word/Image/Media viewers
│   │   └── ui/                # Shared Vietnamese UI primitives
│   └── lib/
│       ├── auth.ts            # JWT sign/verify, RBAC guards, guest token helpers
│       ├── db.ts              # Prisma singleton
│       ├── storage/           # StorageProvider interface + local/vercel-blob/s3 drivers
│       ├── parsers/           # .docx XML parser, .pdf parser, .xlsx roster parser
│       └── grading.ts         # Auto-grading & BGD True/False scoring logic
├── .uploads/                  # Local dev file storage (gitignored)
└── docs/superpowers/specs/
```

---

## 3. Database Schema (Prisma Models)

All primary keys use `cuid()`. Timestamps use `DateTime @default(now())` / `@updatedAt`.

### 3.1 Users & Auth
- **`User`**
  - `id`, `fullName`, `email` (unique, nullable), `phone` (unique, nullable), `passwordHash`, `role` (`TEACHER` | `STUDENT`), `createdAt`, `updatedAt`.
  - Constraint: At least one of `email` or `phone` required.

### 3.2 Classes & Rosters
- **`Classroom`**
  - `id`, `name`, `grade` (nullable), `academicYear` (nullable), `classCode` (unique, 6-char uppercase alphanumeric, e.g. `AZ8K2P`), `teacherId` (FK -> `User`), `createdAt`.
- **`ClassRosterEntry`**
  - `id`, `classId` (FK -> `Classroom`), `orderIndex` (Int), `fullName`, `phone` (nullable, digits-only), `dateOfBirth` (nullable), `note` (nullable).
  - `studentId` (FK -> `User`, nullable) — bound when student confirms `"Đây là tôi"`.
  - `boundAt` (DateTime, nullable), `reverifyRequestedAt` (DateTime, nullable).
  - Unique constraints: `@@unique([classId, studentId])` (prevents one student claiming multiple rows in the same class).

### 3.3 Homework (`Bài tập`)
- **`Homework`**
  - `id`, `slug` (unique, short URL id), `title`, `description` (Text, nullable), `teacherId` (FK -> `User`), `deadline` (DateTime, nullable), `allowLateSubmission` (Boolean, default `false`), `requireLogin` (Boolean, default `true`), `maxScore` (Float, default `10`), `createdAt`, `updatedAt`.
- **`HomeworkClass`** (M:N join)
  - `homeworkId` (FK), `classId` (FK). `@@id([homeworkId, classId])`.
- **`HomeworkAttachment`** (prompt files)
  - `id`, `homeworkId` (FK), `fileName`, `mimeType`, `sizeBytes`, `storageKey`, `orderIndex`.
- **`HomeworkSubmission`**
  - `id`, `homeworkId` (FK), `rosterEntryId` (FK -> `ClassRosterEntry`, nullable), `studentId` (FK -> `User`, nullable), `guestName` (nullable), `guestToken` (nullable, indexed).
  - `status`: `SUBMITTED` | `LATE` | `GRADED` | `RESUBMIT_REQUESTED`.
  - `submittedAt`, `isLate` (Boolean), `resubmitRequested` (Boolean, default `false`).
  - `score` (Float, nullable), `teacherComment` (`Lời phê`, Text, nullable), `feedbackFileKey` (nullable), `gradedAt` (DateTime, nullable), `gradedById` (FK -> `User`, nullable).
- **`SubmissionFile`**
  - `id`, `submissionId` (FK), `fileName`, `mimeType`, `sizeBytes`, `storageKey`, `sourceType` (`UPLOAD` | `CAMERA` | `CANVAS`), `rotationDeg` (Int, default `0` — `0 | 90 | 180 | 270`), `annotations` (Json, nullable — normalized `[0..1]` per-page marks/drawings/text), `orderIndex`.

### 3.3.5 Folders & Quick Comments
- **`Folder`**
  - `id`, `name`, `type` (`HOMEWORK` | `EXAM`), `parentId` (FK -> `Folder`, nullable), `teacherId` (FK -> `User`), `createdAt`.
  - `Homework.folderId` and `Exam.folderId` (nullable FK -> `Folder`).
- **`CommentTemplate`** (`Kho nhận xét`)
  - `id`, `teacherId` (FK -> `User`), `content` (String), `createdAt`.

### 3.4 Exam (`Đề thi`)
- **`Exam`**
  - `id`, `slug` (unique), `title`, `description` (nullable), `teacherId` (FK -> `User`), `folderId` (FK -> `Folder`, nullable), `mode` (`PARSED` | `PDF_SHEET`, default `PARSED`), `sourceFileKey` (nullable — original PDF/DOCX; rendered in left pane when `mode = PDF_SHEET`).
  - **Access & Timing**: `requireLogin` (Boolean, default `true`), `passwordHash` (nullable), `openAt` (DateTime, nullable), `closeAt` (DateTime, nullable), `durationMinutes` (Int), `maxAttempts` (Int, default `1`, `0` = unlimited).
  - **Randomization**: `shuffleQuestions` (Boolean, default `false`), `shuffleOptions` (Boolean, default `false`).
  - **Scoring**: `trueFalseScoringMode` (`GRADUATED` | `EQUAL` | `CUSTOM`, default `GRADUATED` — 2025 MoET `0.1 / 0.25 / 0.5 / 1.0`, equal split, or custom step map), `scoringConfig` (Json, nullable — per-type scoring rules `pointsPerQuestion` or `totalPointsForType`, plus `customSteps` for `TRUE_FALSE`, and optional `targetScale`).
  - **Visibility**: `showScoreMode` (`NEVER` | `AFTER_SUBMIT` | `AFTER_CLOSE`), `showAnswerMode` (`NEVER` | `AFTER_SUBMIT` | `AFTER_CLOSE` | `MIN_SCORE`), `minScoreToViewAnswer` (Float, nullable), `hideWrongAnswers` (Boolean, default `false`).
  - **Supervision**: `enableSupervision` (Boolean, default `true`), `blockCopyPaste` (Boolean, default `true`), `requireWebcam` (Boolean, default `false`).
  - `totalPoints` (Float, default `10` — live sum of question points; no forced 10-point lock), `isPublished` (Boolean, default `false`), `createdAt`, `updatedAt`.
- **`ExamClass`** (M:N join)
  - `examId` (FK), `classId` (FK). `@@id([examId, classId])`.
- **`ExamSection`**
  - `id`, `examId` (FK), `title`, `passageHtml` (Text, nullable — reading-comprehension passage kept intact with its questions during shuffle), `keepTogether` (Boolean, default `true`), `orderIndex`.
- **`ExamQuestion`**
  - `id`, `examId` (FK), `sectionId` (FK -> `ExamSection`, nullable), `orderIndex`, `type` (`MCQ` | `TRUE_FALSE` | `SHORT_ANSWER` | `ESSAY`), `promptHtml` (Text), `points` (Float), `options` (Json, nullable — e.g. `[{ key: "A", html: "...", locked: false }]` or `[{ key: "a", html: "...", isTrue: true }]`), `correctAnswer` (Json, nullable — e.g. `"A"`, `{ a: true, b: false, ... }`, or `["-1.25", "-5/4"]`), `explanationHtml` (Text, nullable).
- **`ExamAttempt`**
  - `id`, `examId` (FK), `rosterEntryId` (FK, nullable), `studentId` (FK, nullable), `guestName` (nullable), `guestToken` (nullable), `attemptNumber` (Int), `examCode` (String — e.g. `"101"` per-student shuffled variant code).
  - `status`: `IN_PROGRESS` | `SUBMITTED` | `GRADED`.
  - `startedAt`, `expiresAt`, `submittedAt` (nullable).
  - `questionOrder` (Json — frozen array of question IDs), `optionOrder` (Json — frozen map `questionId -> optionKeys[]`), `flaggedQuestionIds` (Json, default `[]`).
  - `autoScore` (Float, nullable), `manualScore` (Float, nullable), `totalScore` (Float, nullable).
  - `violationCount` (Int, default `0`).
- **`ExamAnswer`**
  - `id`, `attemptId` (FK), `questionId` (FK), `answerData` (Json — selected key(s), text, or uploaded file keys), `isCorrect` (Boolean, nullable), `pointsEarned` (Float, nullable), `teacherFeedback` (nullable).
  - `@@unique([attemptId, questionId])`.
- **`SupervisionLog`**
  - `id`, `attemptId` (FK), `eventType` (`FULLSCREEN_EXIT` | `TAB_SWITCH` | `WINDOW_BLUR` | `COPY_ATTEMPT` | `WEBCAM_SNAPSHOT`), `durationSeconds` (Int, nullable), `details` (nullable), `snapshotKey` (nullable), `createdAt`.

---

## 4. Detailed Feature Flows

### 4.1 Accounts, Auth & Class Management
1. **Teacher Registration & Seed**:
   - `POST /api/auth/register` with `role: "TEACHER"` requires `inviteCode === process.env.TEACHER_INVITE_CODE` (constant-time comparison). Returns `403` if missing or invalid.
   - `prisma/seed.ts`: If `SEED_TEACHER_EMAIL` and `SEED_TEACHER_PASSWORD` are set, upserts a `TEACHER` account (`SEED_TEACHER_NAME` defaults to `"Giáo viên"`). This lets the deployer hand ready-to-use credentials to their teacher.
2. **Student Registration & Login**:
   - `POST /api/auth/register` with `role: "STUDENT"` requires no invite code.
   - `POST /api/auth/login` verifies `email` or `phone` + `password`, sets HTTP-only `azota_session` cookie (7-day expiry, `SameSite=Lax`, `Secure` in prod).
3. **Class & Excel Roster Import**:
   - Teacher creates class -> server generates unique 6-char `classCode` (excluding ambiguous chars `0/O, 1/I/L`).
   - Teacher uploads `.xlsx` -> `POST /api/classes/[id]/roster/import` parses via `xlsx`:
     - Keeps header row; matches `Họ và tên` (or `Họ tên`) as required; optional `Số điện thoại` (strips non-digits), `Ngày sinh`, `Ghi chú`.
     - Returns preview + inserts `ClassRosterEntry` rows. Teacher can also add/edit/delete individual entries or download a sample `.xlsx` template.
4. **Student `"Đây là tôi"` Binding & `"Yêu cầu xác thực lại"`**:
   - Logged-in student enters `classCode` or opens a class-assigned `/bt/[slug]` or `/thi/[slug]`.
   - If unbound in that class, UI lists unbound `ClassRosterEntry` rows with live search. Student selects their name and clicks `"Đây là tôi"`.
   - `POST /api/classes/[id]/roster/[entryId]/claim` executes an atomic update (`where: { id: entryId, classId, studentId: null }`) so two students cannot claim the same row.
   - Teacher clicks `"Yêu cầu xác thực lại"` (`POST /api/classes/[id]/roster/[entryId]/unverify`) -> sets `studentId = null`, `boundAt = null`, `reverifyRequestedAt = now()`.
5. **Guest / No-login Mode**:
   - When `requireLogin === false`, unauthenticated students open `/bt/[slug]` or `/thi/[slug]`, select their name from the roster (if class-assigned) or enter `guestName` (if open), and receive an HTTP-only `azota_guest` cookie containing a signed `guestToken` so they can view their own submission/result later.

### 4.2 Homework (`Bài tập`)
1. **Create & Publish**: Teacher sets title, description, deadline, `allowLateSubmission`, `requireLogin`, target classes, and uploads prompt files (images, PDF, Word, Excel, audio, video). System generates `/bt/[slug]`.
2. **Student View & Submit**:
   - Views prompt & inline attachments without forced download.
   - Submission blocked if `now > deadline && !allowLateSubmission && !submission?.resubmitRequested`.
   - Student submits via:
     - **File upload** (`Chọn file`): multi-file picker.
     - **Camera capture** (`Chụp ảnh`): `<input accept="image/*" capture="environment">` or WebRTC `getUserMedia` modal.
     - **Canvas drawing**: Built-in sketchpad exporting PNG.
3. **Teacher Interactive Grading (`Chấm bài`)**:
   - Folder tree (`Quản lý thư mục`) organizes Homeworks into hierarchical folders.
   - Opens `DS nộp bài` -> selects student -> renders each `SubmissionFile` page inside the Grading Canvas:
     - Images render directly; PDF renders page-by-page via `pdfjs-dist`; `.docx` renders via `mammoth` into a fixed-width container overlaid by an SVG/Canvas annotation layer.
     - **Photo Rotation (`Xoay ảnh`)**: Teacher can rotate misoriented student photos by 90° increments (`rotationDeg`), persisted per `SubmissionFile`.
     - **Annotation Coordinates**: Stored normalized `[0..1]` (`{ page, type: "CHECK" | "CROSS" | "PATH" | "TEXT", x, y, ... }`) so marks stay aligned at any zoom level.
     - **Click-to-mark tool (default)**: 1st click places Green Check (`✓`); clicking an existing Check toggles it to Red X (`✗`); clicking a Red X removes it.
     - **Toolbar**: Freehand pen, circle/highlight, text comment (`Lời bình`) with reusable **`Kho nhận xét`** quick-comment templates, eraser, undo/redo, zoom/pan, page switcher.
     - **Score & Feedback**: Auto-computes suggested score `checks / (checks + crosses) * maxScore`; teacher enters/overrides `score`, writes `Lời phê`, optionally attaches feedback file, clicks `"Lưu dữ liệu"` (`status = GRADED`).
     - **`"Yêu cầu nộp lại bài"`**: Sets `status = RESUBMIT_REQUESTED`, `resubmitRequested = true`, unlocking submission for that student.

### 4.3 Exam (`Đề thi`)
1. **Two Exam Creation Modes**:
   - **Mode A — Split-Screen PDF + Answer Sheet (`Đề PDF nguyên bản + Phiếu trả lời bên phải`)**: Teacher uploads a `.pdf` (`mode = PDF_SHEET`, `sourceFileKey` stored). Original PDF renders intact in the left pane (preserving complex math/diagrams); teacher configures question count, types (`MCQ`, `TRUE_FALSE`, `SHORT_ANSWER`, `ESSAY`), answer keys, and points in the right-hand answer grid. Students see the PDF on the left and fill the interactive answer sheet on the right.
   - **Mode B — Smart `.docx` & `.pdf` Parser (`Tách câu tự động`, `POST /api/exams/parse`)**:
     - **`.docx` parsing**: Uses `jszip` to read `word/document.xml` + `word/_rels/document.xml.rels` + `word/media/*`. Extracts paragraphs/runs with **bold** (`w:b`), *underline* (`w:u`), and **red text** (`w:color` matching red hexes like `FF0000`, `C00000`, `EE0000`, `D00000`), converts `<br>` line-break tags, preserves `$...$` / `$$...$$` LaTeX math, and uploads embedded images to `StorageProvider` as inline `<img>` tags in `promptHtml`.
     - **`.pdf` parsing**: Extracts text blocks via `pdfjs-dist` / `pdf-parse` for question/option splitting.
     - **Splitting rules**:
       - Sections / Groups: `^(Phần|Phan|Nhóm|Nhom|Part)\s+([IVX\d]+|[A-Z])[\.:]?\s*(.*)` or `^([IVX]+)\.\s+(.*)` (period `.` required). Questions inside a reading-comprehension group (`keepTogether = true`) stay together when `shuffleQuestions` is enabled.
       - Questions: `^(Câu|Bài|Question)\s+(\d+)[\.:]\s*(.*)` or `^(\d+)\.\s+(.*)` (period/colon required).
       - MCQ options: `^(\*)?(#)?([A-H])[\.:]\s*(.*)` (up to 8 options; `#` marks `locked: true` so that option is excluded from `shuffleOptions`, e.g. `#D. Tất cả đều đúng`).
       - True/False sub-items (2025 MoET Part II): `^(\*)?([a-d])\)\s*(.*)` (lowercase `a)`, `b)`, `c)`, `d)`).
       - Short Answer (Part III) / Essay (Part IV): Questions without options default to `ESSAY` (or `SHORT_ANSWER` when toggled/configured).
     - **Answer key detection (priority order)**:
       1. `*` prefix on option (`*A.`, `*#A.`, `*a)`).
       2. End-of-document answer table after `HẾT` (e.g., `1-A`, `2.B`, `1 A`, or table rows).
       3. Formatting on option label/run: bold, underline, or red text (only when uniquely/consistently applied within that question).
     - **Explanations**: Text following `Lời giải`, `Hướng dẫn chi tiết`, or `Giải thích chi tiết`.
2. **Flexible Question Counts & Per-Type / Per-Question Scoring (`Tùy ý tạo số lượng câu & chỉnh điểm từng dạng`)**:
   - **Arbitrary Question Counts**: Zero hardcoded question count caps or mandatory 4-part rigidity. Teachers can create any number of questions (`1..500+`) across any subset/combination of `MCQ`, `TRUE_FALSE`, `SHORT_ANSWER`, and `ESSAY`, in both `PARSED` and `PDF_SHEET` modes. Supports bulk-adding `N` questions of a chosen type at once (configurable MCQ option count `2..8` default `4`, configurable `TRUE_FALSE` sub-item count `1..8` default `4` `a..d`), plus adding/inserting/deleting single questions freely.
   - **Flexible Per-Type & Per-Question Scoring**:
     - Teachers configure points per question type (`MCQ`, `TRUE_FALSE`, `SHORT_ANSWER`, `ESSAY`) either by **points per question** (`pointsPerQuestion`, e.g. `0.25` for MCQ, `1.5` for True/False) OR **total points for that type** (`totalPointsForType`, auto-dividing across all questions of that type).
     - **Part I (`MCQ`)**: Standard single-choice auto-grading.
     - **Part II (`TRUE_FALSE` — `1..8` sub-items `a) b) c) d)...`)**:
       - `GRADUATED` (`Tính điểm theo mức độ`, default): 1/4 correct = 10%, 2/4 = 25%, 3/4 = 50%, 4/4 = 100% of `question.points` (generalized proportionally for other sub-item counts).
       - `EQUAL` (`Chia đều điểm`): `correctCount / totalSubItems * question.points`.
       - `CUSTOM` (`Tùy chỉnh từng mức`): `customSteps: Record<number, number>` mapping exact points earned for `1, 2, 3, 4...` correct sub-items.
     - **Part III (`SHORT_ANSWER`)**: Auto-graded against accepted answer(s) with whitespace trimming and comma/dot decimal normalization (`-1,25` === `-1.25`).
     - **Part IV (`ESSAY`)**: Student types text or uploads photo/file per question. Hybrid scoring: auto-graded types scored on submit; `ESSAY` graded manually by teacher, then summed into `totalScore`.
     - **Per-Question Overrides & Any Total Scale**: Individual questions (`ExamQuestion.points`) can be overridden freely (e.g. Essay Q1 = 1.5đ, Essay Q2 = 2.5đ), with live `totalPoints` (supports 10, 15, 20, 100, or any total, plus optional target-scale normalization).
3. **Manual Editor, Settings, QR & Exam Taking**:
   - Teacher reviews/edits sections, questions, KaTeX math preview, points (`"Chia đều điểm"`), and explanations.
   - Settings: class assignment, optional `password`, `requireLogin`, `openAt`/`closeAt`, `durationMinutes`, `maxAttempts`, `shuffleQuestions`, `shuffleOptions`, visibility rules (`showScoreMode`, `showAnswerMode`, `minScoreToViewAnswer`, `hideWrongAnswers`), supervision toggles.
   - Generates `/thi/[slug]` + downloadable **QR Code** (`qrcode`).
   - **Auto-save, Resume & UX**:
     - On start (`POST /api/thi/[slug]/start`): verifies window, password, attempts; freezes `questionOrder`, `optionOrder`, and `examCode` (`Mã đề`) on `ExamAttempt`.
     - Answers & flags (`Đặt cờ`) auto-save via debounced `PATCH /api/attempts/[id]/answers` (with `localStorage` fallback). Reopening after `F5` or network drop resumes the active attempt (`Làm tiếp bài đang dở`) with server-authoritative remaining time (`expiresAt - now`).
     - Question navigation palette shows answered, unanswered, and flagged questions; submit button shows an unanswered-questions confirmation modal before finalizing.
   - **Post-Exam Analytics (`Phổ điểm` & Item Analysis)**:
     - Teacher views score distribution histogram (`Phổ điểm`), per-question accuracy (`Tỷ lệ đúng/sai từng câu`), per-student attempt details, and multi-sheet `.xlsx` export.

### 4.4 Supervision / Anti-cheat (`Giám sát thi`)
- **Desktop vs Mobile**: Client detects mobile/tablet (`navigator.maxTouchPoints > 0 && window.innerWidth < 1024` or mobile UA). Fullscreen enforcement and fullscreen-exit logging are **disabled on mobile/tablet** to avoid virtual keyboard / orientation false positives.
- **Desktop Enforcement & 5-Second Grace Window**: Prompts `document.documentElement.requestFullscreen()` before showing questions. Listens to `fullscreenchange`, `visibilitychange` (`document.hidden`), and `window.blur`. Includes a **5-second grace window** on `fullscreenchange`/`blur` so an accidental brief `Esc` (<5s) that returns to fullscreen is not logged as a violation.
- **OS File-Picker Pause**: When student clicks upload for an `ESSAY` question, client sets `uploadGraceActive = true` (auto-resets on file-picker return or after 60s), ignoring `window.blur` / fullscreen exit during the OS dialog.
- **Copy/Paste/Right-Click Block**: When `blockCopyPaste === true`, blocks `contextmenu`, `copy`, `cut`, `paste`, `selectstart`, and `Ctrl+C`/`Ctrl+V`/`Ctrl+P`/`F12` best-effort.
- **Violation Handling (Azota-exact)**: Logs event via `POST /api/attempts/[id]/violations` (with `durationSeconds` away), increments `violationCount`, and shows a warning banner (`"Cảnh báo: Bạn vừa rời khỏi màn hình làm bài (Lần X)"`). **Never auto-submits or auto-cancels the exam.**
- **Optional Webcam Supervision**: When `requireWebcam === true`, requires pre-exam camera/mic permission & preview check before starting; captures low-res JPEG snapshots every 60s (and on tab-switch violations) stored as `SupervisionLog` (`eventType: "WEBCAM_SNAPSHOT"`, `snapshotKey`), stopping immediately on submit.
- **Post-Exam Teacher Review & Export**: No real-time live violation alerts during the exam. Teacher views per-student violation counts, timestamped logs, and webcam snapshots in the post-exam results page (with notice: *"Dữ liệu giám sát chỉ mang tính chất tham khảo"*) and exports results + violations to `.xlsx`.

### 4.5 File Upload & In-Browser Rendering
- **Allowed Formats**:
  - Images: `.jpg`, `.jpeg`, `.png`, `.webp`
  - Documents: `.pdf`, `.doc`, `.docx`, `.xls`, `.xlsx`
  - Audio: `.mp3`, `.wav`, `.m4a`, `.ogg`
  - Video: `.mp4`, `.webm`, `.mov`
  - Explicitly rejected: `.wmv`, executables/scripts (`.exe`, `.sh`, `.js`, `.html`, `.svg`).
- **Limits**: 25 MB per file (configurable via `MAX_UPLOAD_MB`), validated by extension + MIME/magic bytes.
- **In-Browser Rendering**:
  - Images -> `<img>` / `<canvas>`
  - PDF -> `pdfjs-dist` paginated `<canvas>` viewer
  - `.docx` -> `mammoth` HTML rendered inside a clean styled container
  - `.doc` (legacy binary) -> falls back to download-only notice in the viewer (`mammoth` renders `.docx` only)
  - `.xlsx` / `.xls` -> `xlsx` HTML table preview
  - Audio / Video -> native `<audio controls>` / `<video controls>`

---

## 5. API Route Groups

| Group | Key Endpoints | Auth / RBAC |
|---|---|---|
| **Auth** | `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me` | Public / Session |
| **Classes** | `GET/POST /api/classes`, `GET/PATCH/DELETE /api/classes/[id]`, `POST /api/classes/join`, `POST /api/classes/[id]/roster/import`, `POST /api/classes/[id]/roster`, `POST /api/classes/[id]/roster/[entryId]/claim`, `POST /api/classes/[id]/roster/[entryId]/unverify` | Teacher (owner) / Student (join & claim) |
| **Homework** | `GET/POST /api/homeworks`, `GET/PATCH/DELETE /api/homeworks/[id]`, `GET /api/bt/[slug]`, `POST /api/bt/[slug]/submit`, `GET /api/homeworks/[id]/submissions`, `PATCH /api/submissions/[id]/grade`, `POST /api/submissions/[id]/resubmit` | Teacher (owner) / Student or Guest |
| **Exams** | `POST /api/exams/parse`, `GET/POST /api/exams`, `GET/PATCH/DELETE /api/exams/[id]`, `GET /api/thi/[slug]`, `POST /api/thi/[slug]/start`, `PATCH /api/attempts/[id]/answers`, `POST /api/attempts/[id]/submit`, `POST /api/attempts/[id]/violations`, `GET /api/exams/[id]/results`, `GET /api/exams/[id]/export`, `PATCH /api/attempts/[id]/grade` | Teacher (owner) / Student or Guest |
| **Files** | `POST /api/files/upload`, `GET /api/files/[...key]` (local driver streaming with auth/token check) | Authenticated or valid Guest token |
| **Folders & Templates** | `GET/POST /api/folders`, `PATCH/DELETE /api/folders/[id]`, `GET/POST /api/comment-templates`, `DELETE /api/comment-templates/[id]` | Teacher (owner) |

---

## 6. Key UI Routes

- **Auth**: `/login`, `/register`
- **Teacher**:
  - `/teacher` — Dashboard (quick stats, recent homeworks & exams)
  - `/teacher/classes` & `/teacher/classes/[id]` — Class list, `classCode` copy, Excel roster import, `"Yêu cầu xác thực lại"`
  - `/teacher/homework` & `/teacher/homework/new` & `/teacher/homework/[id]` — Create/edit, `DS nộp bài`, interactive `Chấm bài` canvas
  - `/teacher/exams` & `/teacher/exams/new` & `/teacher/exams/[id]` — Upload `.docx`/`.pdf`, manual editor, settings, QR/link, post-exam results & violation logs, `.xlsx` export
- **Student**:
  - `/student` — Joined classes, assigned homework & exams
- **Shared Entry Links**:
  - `/bt/[slug]` — Homework view, `"Đây là tôi"` / Guest name entry, upload/camera/canvas submit, graded result & `Lời phê` view
  - `/thi/[slug]` — Exam lobby (password, rules, webcam/fullscreen check), exam runner, post-exam score/answer view (respecting visibility rules)

---

## 7. Security & Deployment Guide

### Security Controls
- **RBAC**: Every teacher mutation verifies `resource.teacherId === session.userId`. Students/guests can only read/mutate their own `HomeworkSubmission` or `ExamAttempt` (verified by `studentId` or signed `guestToken`).
- **Invite Code**: `TEACHER_INVITE_CODE` required for teacher registration.
- **Upload Safety**: Allowlisted extensions + MIME verification, UUID-prefixed storage keys, `path.resolve` containment check in local driver to block path traversal, `Content-Disposition: inline` only for safe media/PDFs and `X-Content-Type-Options: nosniff`.
- **Exam Integrity**: Correct answers & explanations are **never** sent to the client during `IN_PROGRESS` attempts; visibility is enforced server-side in `GET /api/thi/[slug]` / attempt result endpoints.

### Environment Variables
```env
# Database (Neon Postgres in prod, local Postgres in dev)
DATABASE_URL="postgresql://user:pass@localhost:5432/azota"

# Auth
AUTH_SECRET="replace-with-32-byte-random-hex"
TEACHER_INVITE_CODE="your-secret-teacher-invite-code"

# Optional Seeded Default Teacher
SEED_TEACHER_EMAIL="teacher@example.com"
SEED_TEACHER_PASSWORD="StrongPassword123!"
SEED_TEACHER_NAME="Cô Giáo"

# Storage ("local" | "vercel-blob" | "s3")
STORAGE_DRIVER="local"
BLOB_READ_WRITE_TOKEN=""
MAX_UPLOAD_MB="25"
```

### Deployment (GitHub -> Vercel + Neon + Vercel Blob)
1. **Neon Postgres**: Create a Neon project, copy the pooled `DATABASE_URL`.
2. **GitHub**: Push `azota-app` to a GitHub repository.
3. **Vercel**: Import the repo in Vercel (set Root Directory to `azota-app` if in a monorepo).
4. **Vercel Blob**: Add a Blob store in Vercel Storage tab -> automatically populates `BLOB_READ_WRITE_TOKEN`. Set `STORAGE_DRIVER="vercel-blob"`.
5. **Env Vars**: Set `DATABASE_URL`, `AUTH_SECRET`, `TEACHER_INVITE_CODE`, and optional `SEED_TEACHER_*` in Vercel Project Settings.
6. **Build & Migrate**: Set Vercel Build Command to `npx prisma migrate deploy && npm run build` (and run `npx prisma db seed` once if using the seeded teacher account).
