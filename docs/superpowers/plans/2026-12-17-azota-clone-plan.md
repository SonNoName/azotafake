# Azota Clone (`azota-app`) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a zero-ad, Vietnamese-first Azota clone (`azota-app`) supporting Teacher/Student/Guest workflows, Class & Excel roster binding, Homework with interactive grading canvas, Dual-mode Exams (Split-screen PDF + Smart `.docx`/`.pdf` parser) with 2025 MoET 4-part scoring, Supervision, and post-exam analytics.

**Architecture:** Monolithic Next.js 15+ App Router (TypeScript + Tailwind CSS) backed by PostgreSQL + Prisma ORM, custom HTTP-only JWT sessions (`jose`) + guest tokens, and a pluggable `StorageProvider` (`local` disk in dev, `@vercel/blob` / S3 in prod). Pure domain logic (parsers, shufflers, auto-grading, analytics, supervision state machine) lives in `src/lib/` for fast Vitest unit testing alongside API route handler tests.

**Tech Stack:** Next.js 15+ (App Router, TypeScript, Tailwind CSS), PostgreSQL + Prisma (`@prisma/client`), Vitest, `jose`, `bcryptjs`, `jszip`, `fast-xml-parser`, `pdfjs-dist`, `pdf-parse`, `mammoth`, `xlsx`, `katex`, `qrcode`, `@vercel/blob`, `lucide-react`.

**Spec:** `azota-app/docs/superpowers/specs/2026-12-17-azota-clone-design.md`

## Global Constraints

- Zero ads; all user-facing UI copy must be clean Vietnamese matching Azota terminology (`Bài tập`, `Đề thi`, `Quản lý lớp`, `Đây là tôi`, `Yêu cầu xác thực lại`, `Chấm bài`, `Lời phê`, `Yêu cầu nộp lại bài`, `Giám sát thi`, `Phổ điểm`).
- Teacher registration requires `TEACHER_INVITE_CODE` env var; optional `SEED_TEACHER_EMAIL` + `SEED_TEACHER_PASSWORD` upserts a default teacher via `prisma/seed.ts`.
- Upload allowlist: `.jpg`, `.jpeg`, `.png`, `.webp`, `.pdf`, `.doc`, `.docx`, `.xls`, `.xlsx`, `.mp3`, `.wav`, `.m4a`, `.ogg`, `.mp4`, `.webm`, `.mov`; `.wmv` and executables/HTML/SVG are explicitly rejected; max 25 MB (`MAX_UPLOAD_MB`).
- Supervision **never** auto-submits or auto-cancels an exam on tab switch/fullscreen exit; fullscreen enforcement is disabled on mobile/tablet; desktop uses a 5-second grace window and pauses during OS file-picker uploads.
- Correct answers and explanations must never be returned to the client during `IN_PROGRESS` exam attempts.

## Review Focus

1. **`.docx` parser formatting & lock syntax:** Mixed bold/underline/red-text runs, `*` prefix, `#` option-shuffle lock (`#D.`), `<br>` tags, and end-of-doc `HẾT` answer table must resolve deterministically without losing `$...$` math or embedded images (pinned in Task 7).
2. **2025 MoET `TRUE_FALSE` graduated scoring & `SHORT_ANSWER` normalization:** `GRADUATED` (`0.1 / 0.25 / 0.5 / 1.0`) vs `EQUAL` scoring, plus comma/dot decimal equivalence (`-1,25` === `-1.25`) (pinned in Task 8).
3. **Concurrent `"Đây là tôi"` roster claim race:** Two students claiming the same `ClassRosterEntry` simultaneously must result in exactly one `200` and one `409 Conflict` via atomic `where: { id, classId, studentId: null }` (pinned in Task 4).
4. **Storage path traversal & rejected file types:** Requests with `../` in storage keys or `.wmv`/`.svg`/`.exe` uploads must be rejected with `400`/`403` before touching disk or Blob storage (pinned in Task 3).
5. **Supervision 5-second grace window & OS file-picker pause:** A `<5s` fullscreen exit or a `window.blur` while `uploadGraceActive === true` must NOT log a violation; `>=5s` exit or tab switch MUST log without auto-submitting (pinned in Task 10).

---

## File Structure

- `azota-app/package.json`, `vitest.config.ts`, `next.config.ts`, `.env.example`, `.gitignore` — Project config & test runner.
- `azota-app/prisma/schema.prisma`, `prisma/seed.ts`, `src/lib/db.ts` — All Prisma models (`User`, `Classroom`, `ClassRosterEntry`, `Folder`, `CommentTemplate`, `Homework`, `HomeworkClass`, `HomeworkAttachment`, `HomeworkSubmission`, `SubmissionFile`, `Exam`, `ExamClass`, `ExamSection`, `ExamQuestion`, `ExamAttempt`, `ExamAnswer`, `SupervisionLog`) and teacher seed.
- `azota-app/src/lib/types/exam.ts` — Shared TypeScript contracts (`QuestionType`, `TrueFalseScoringMode`, `TypeScoringRule`, `ExamScoringConfig`, `ParsedQuestion`, `ParsedSection`, `ParsedExamResult`, `GradedQuestionResult`, `GradedAttemptResult`) for parallel Stage 2 workers.
- `azota-app/src/lib/auth.ts` — Password hashing (`bcryptjs`), JWT sign/verify (`jose`), `getSessionUser()`, `requireRole()`, `getOrCreateGuestToken()`.
- `azota-app/src/lib/storage/types.ts`, `local.ts`, `vercel-blob.ts`, `index.ts`, `validate.ts` — `StorageProvider` interface, local disk & Vercel Blob drivers, MIME/extension/size validation.
- `azota-app/src/lib/parsers/roster-xlsx.ts` — `.xlsx` roster parser & sample template generator.
- `azota-app/src/lib/parsers/docx-exam.ts`, `pdf-exam.ts` — Smart `.docx` XML & `.pdf` exam parsers.
- `azota-app/src/lib/exam-shuffle.ts` — Deterministic per-attempt shuffling (`keepTogether` sections, `#` locked options, `examCode`).
- `azota-app/src/lib/grading.ts` — 2025 MoET 4-part auto-grading & homework check/cross score suggestion.
- `azota-app/src/lib/supervision.ts` — Desktop/mobile detection, 5s grace window, OS file-picker pause state machine.
- `azota-app/src/lib/analytics.ts` — `Phổ điểm` histogram, per-question accuracy, multi-sheet `.xlsx` export.
- `azota-app/src/app/api/**` — REST route handlers grouped by Auth, Classes, Folders/Templates, Homeworks/Submissions, Exams/Attempts, and Files.
- `azota-app/src/components/**` — Viewer (`PdfViewer`, `DocxViewer`, `MediaViewer`), Grading Canvas (`GradingCanvas`), Exam (`ExamEditor`, `PdfSheetEditor`, `ExamRunner`, `SupervisionGuard`), and Dashboards.

---

### Task 1: Project Scaffolding, Prisma Schema & Seed

**Files:**
- Create: `azota-app/package.json`
- Create: `azota-app/vitest.config.ts`
- Create: `azota-app/.env.example`
- Create: `azota-app/prisma/schema.prisma`
- Create: `azota-app/prisma/seed.ts`
- Create: `azota-app/src/lib/db.ts`
- Test: `azota-app/tests/seed.test.ts`

**Interfaces:**
- Produces: `prisma` (`PrismaClient` singleton in `src/lib/db.ts`), `seedDefaultTeacher(client: PrismaClient, env: NodeJS.ProcessEnv): Promise<User | null>` in `prisma/seed.ts`.

- [ ] **Step 1: Initialize Next.js + TypeScript + Tailwind + Vitest + Prisma dependencies in `azota-app/package.json`**
  Include `next`, `react`, `react-dom`, `@prisma/client`, `prisma`, `jose`, `bcryptjs`, `jszip`, `fast-xml-parser`, `pdfjs-dist`, `pdf-parse`, `mammoth`, `xlsx`, `katex`, `qrcode`, `@vercel/blob`, `lucide-react`, and devDependencies `vitest`, `@vitejs/plugin-react`, `typescript`, `@types/node`, `@types/bcryptjs`, `@types/qrcode`.
- [ ] **Step 2: Write `azota-app/prisma/schema.prisma` with all models from Spec §3**
  Define `User`, `Classroom`, `ClassRosterEntry`, `Folder`, `CommentTemplate`, `Homework`, `HomeworkClass`, `HomeworkAttachment`, `HomeworkSubmission`, `SubmissionFile`, `Exam`, `ExamClass`, `ExamSection`, `ExamQuestion`, `ExamAttempt`, `ExamAnswer`, `SupervisionLog`, and enums (`Role`, `FolderType`, `SubmissionStatus`, `SourceType`, `ExamMode`, `TrueFalseScoringMode`, `ShowScoreMode`, `ShowAnswerMode`, `QuestionType`, `AttemptStatus`, `SupervisionEventType`).
- [ ] **Step 3: Write failing test for `seedDefaultTeacher` in `azota-app/tests/seed.test.ts`**
  Assert that when `SEED_TEACHER_EMAIL` and `SEED_TEACHER_PASSWORD` are unset it returns `null`, and when set it calls `user.upsert` with `role: "TEACHER"` and a bcrypt-hashed password.
- [ ] **Step 4: Run `npx vitest run tests/seed.test.ts` and verify it fails**
  Expected: FAIL (`seedDefaultTeacher` not found).
- [ ] **Step 5: Implement `src/lib/db.ts` and `prisma/seed.ts`**
  Validate schema with `npx prisma validate`.
- [ ] **Step 6: Run `npx vitest run tests/seed.test.ts` and `npx prisma validate` to verify pass**
  Expected: PASS.
- [ ] **Step 7: Commit**
  `git add azota-app && git commit -m "chore: scaffold azota-app with prisma schema and seed"`

---

### Task 2: Auth, JWT Sessions, RBAC & Guest Tokens

**Files:**
- Create: `azota-app/src/lib/auth.ts`
- Create: `azota-app/src/app/api/auth/register/route.ts`
- Create: `azota-app/src/app/api/auth/login/route.ts`
- Create: `azota-app/src/app/api/auth/logout/route.ts`
- Create: `azota-app/src/app/api/auth/me/route.ts`
- Create: `azota-app/src/app/(auth)/login/page.tsx`
- Create: `azota-app/src/app/(auth)/register/page.tsx`
- Test: `azota-app/tests/auth.test.ts`

**Interfaces:**
- Consumes: `prisma` (`src/lib/db.ts`).
- Produces: `hashPassword(plain: string): Promise<string>`, `verifyPassword(plain: string, hash: string): Promise<boolean>`, `signSessionToken(payload: SessionPayload): Promise<string>`, `verifySessionToken(token: string): Promise<SessionPayload | null>`, `getSessionUser(): Promise<SessionPayload | null>`, `signGuestToken(guestId: string): Promise<string>`, `verifyGuestToken(token: string): Promise<string | null>`, `verifyTeacherInviteCode(code: string): boolean`.

- [ ] **Step 1: Write failing tests in `azota-app/tests/auth.test.ts`**
  Test: (a) `signSessionToken` + `verifySessionToken` round-trip, (b) tampered token returns `null`, (c) `verifyTeacherInviteCode` uses constant-time check and rejects wrong/empty codes, (d) `POST /api/auth/register` returns `403` when `role === "TEACHER"` and invite code is wrong, `201` when valid.
- [ ] **Step 2: Run `npx vitest run tests/auth.test.ts` to verify failure**
- [ ] **Step 3: Implement `src/lib/auth.ts` and `/api/auth/*` routes**
  Set HTTP-only `azota_session` cookie (7 days, `SameSite=Lax`, `Secure` in prod).
- [ ] **Step 4: Build Vietnamese `/login` and `/register` pages**
  Toggle between `"Tôi là học sinh"` and `"Tôi là giáo viên"` (revealing `Mã mời giáo viên` input).
- [ ] **Step 5: Run `npx vitest run tests/auth.test.ts` to verify pass**
- [ ] **Step 6: Commit**
  `git commit -m "feat: add auth, teacher invite code guard, and guest tokens"`

---

### Task 3: Pluggable Storage Adapter & Upload Validation

**Files:**
- Create: `azota-app/src/lib/storage/types.ts`
- Create: `azota-app/src/lib/storage/validate.ts`
- Create: `azota-app/src/lib/storage/local.ts`
- Create: `azota-app/src/lib/storage/vercel-blob.ts`
- Create: `azota-app/src/lib/storage/index.ts`
- Create: `azota-app/src/app/api/files/upload/route.ts`
- Create: `azota-app/src/app/api/files/[...key]/route.ts`
- Test: `azota-app/tests/storage-upload.test.ts`

**Interfaces:**
- Consumes: `getSessionUser`, `verifyGuestToken` (`src/lib/auth.ts`).
- Produces: `StorageProvider` (`upload`, `getBuffer`, `delete`, `getUrl`), `getStorageProvider(): StorageProvider`, `validateUploadFile(fileName: string, mimeType: string, sizeBytes: number): { ok: true; ext: string } | { ok: false; error: string }`.

- [ ] **Step 1: Write failing tests in `azota-app/tests/storage-upload.test.ts`**
  Cover Review Focus #4: (a) `.wmv`, `.svg`, `.exe`, `.html` rejected, (b) `> 25MB` rejected, (c) `LocalStorageProvider.getBuffer("../etc/passwd")` throws path-traversal error, (d) valid `.png`/`.pdf`/`.docx` uploads and reads back identically.
- [ ] **Step 2: Run `npx vitest run tests/storage-upload.test.ts` to verify failure**
- [ ] **Step 3: Implement `validate.ts`, `local.ts`, `vercel-blob.ts`, `index.ts`, and `/api/files/*`**
  Use `path.resolve` containment check in `local.ts` and `X-Content-Type-Options: nosniff` on download/stream responses.
- [ ] **Step 4: Run `npx vitest run tests/storage-upload.test.ts` to verify pass**
- [ ] **Step 5: Commit**
  `git commit -m "feat: add pluggable storage adapter and upload validation"`

---

### Task 4: Class Management, `.xlsx` Roster Import & `"Đây là tôi"` Binding

**Files:**
- Create: `azota-app/src/lib/parsers/roster-xlsx.ts`
- Create: `azota-app/src/app/api/classes/route.ts`
- Create: `azota-app/src/app/api/classes/[id]/route.ts`
- Create: `azota-app/src/app/api/classes/join/route.ts`
- Create: `azota-app/src/app/api/classes/[id]/roster/import/route.ts`
- Create: `azota-app/src/app/api/classes/[id]/roster/route.ts`
- Create: `azota-app/src/app/api/classes/[id]/roster/[entryId]/claim/route.ts`
- Create: `azota-app/src/app/api/classes/[id]/roster/[entryId]/unverify/route.ts`
- Create: `azota-app/src/app/(teacher)/teacher/classes/page.tsx`
- Create: `azota-app/src/app/(teacher)/teacher/classes/[id]/page.tsx`
- Test: `azota-app/tests/roster-claim.test.ts`

**Interfaces:**
- Consumes: `prisma`, `getSessionUser`.
- Produces: `parseRosterWorkbook(buffer: Buffer): RosterRowInput[]`, `generateClassCode(): string`.

- [ ] **Step 1: Write failing tests in `azota-app/tests/roster-claim.test.ts`**
  Cover: (a) `parseRosterWorkbook` keeps header row, requires `Họ và tên`, normalizes `Số điện thoại` to digits-only, (b) Review Focus #3: atomic claim (`updateMany` where `studentId: null`) returns `count: 1` for first student and `count: 0` (`409 Conflict`) for second concurrent claim, (c) teacher `unverify` clears `studentId` and sets `reverifyRequestedAt`.
- [ ] **Step 2: Run `npx vitest run tests/roster-claim.test.ts` to verify failure**
- [ ] **Step 3: Implement `roster-xlsx.ts`, `/api/classes/*` routes, and `/teacher/classes/*` UI**
  Include downloadable `.xlsx` template and `"Yêu cầu xác thực lại"` button per bound student.
- [ ] **Step 4: Run `npx vitest run tests/roster-claim.test.ts` to verify pass**
- [ ] **Step 5: Commit**
  `git commit -m "feat: add class management, xlsx roster import, and roster binding"`

---

### Task 5: Folder Tree (`Quản lý thư mục`) & Quick Comment Templates (`Kho nhận xét`)

**Files:**
- Create: `azota-app/src/app/api/folders/route.ts`
- Create: `azota-app/src/app/api/folders/[id]/route.ts`
- Create: `azota-app/src/app/api/comment-templates/route.ts`
- Create: `azota-app/src/app/api/comment-templates/[id]/route.ts`
- Create: `azota-app/src/components/ui/FolderTree.tsx`
- Test: `azota-app/tests/folders-templates.test.ts`

**Interfaces:**
- Consumes: `prisma`, `getSessionUser`.
- Produces: Folder CRUD API (`HOMEWORK` | `EXAM`), CommentTemplate CRUD API, `FolderTree` UI component.

- [ ] **Step 1: Write failing tests in `azota-app/tests/folders-templates.test.ts`**
  Assert teacher-scoped folder creation/nesting, ownership check (`403` for other teachers), and comment template CRUD.
- [ ] **Step 2: Run `npx vitest run tests/folders-templates.test.ts` to verify failure**
- [ ] **Step 3: Implement `/api/folders/*`, `/api/comment-templates/*`, and `FolderTree.tsx`**
- [ ] **Step 4: Run `npx vitest run tests/folders-templates.test.ts` to verify pass**
- [ ] **Step 5: Commit**
  `git commit -m "feat: add folder tree and reusable comment templates"`

---

### Task 6: Homework (`Bài tập`), Student Submission, In-Browser Viewers & Grading Canvas

**Files:**
- Create: `azota-app/src/lib/homework-grading.ts`
- Create: `azota-app/src/app/api/homeworks/route.ts`
- Create: `azota-app/src/app/api/homeworks/[id]/route.ts`
- Create: `azota-app/src/app/api/homeworks/[id]/submissions/route.ts`
- Create: `azota-app/src/app/api/bt/[slug]/route.ts`
- Create: `azota-app/src/app/api/bt/[slug]/submit/route.ts`
- Create: `azota-app/src/app/api/submissions/[id]/grade/route.ts`
- Create: `azota-app/src/app/api/submissions/[id]/resubmit/route.ts`
- Create: `azota-app/src/components/viewer/FileViewer.tsx`
- Create: `azota-app/src/components/grading/GradingCanvas.tsx`
- Create: `azota-app/src/app/bt/[slug]/page.tsx`
- Create: `azota-app/src/app/(teacher)/teacher/homework/page.tsx`
- Create: `azota-app/src/app/(teacher)/teacher/homework/new/page.tsx`
- Create: `azota-app/src/app/(teacher)/teacher/homework/[id]/page.tsx`
- Test: `azota-app/tests/homework.test.ts`

**Interfaces:**
- Consumes: `prisma`, `getSessionUser`, `getOrCreateGuestToken`, `StorageProvider`, `FolderTree`.
- Produces: `suggestHomeworkScore(annotations: AnnotationItem[], maxScore: number): number | null`, `canSubmitHomework(hw: { deadline: Date | null; allowLateSubmission: boolean }, existing: { resubmitRequested: boolean } | null, now: Date): { allowed: boolean; isLate: boolean }`.

- [ ] **Step 1: Write failing tests in `azota-app/tests/homework.test.ts`**
  Test: (a) `canSubmitHomework` blocks past-deadline when `allowLateSubmission === false` and `resubmitRequested === false`, allows when `resubmitRequested === true`, (b) `suggestHomeworkScore` computes `checks / (checks + crosses) * maxScore` rounded to 2 decimals, (c) normalized `[0..1]` annotation & `rotationDeg` persistence.
- [ ] **Step 2: Run `npx vitest run tests/homework.test.ts` to verify failure**
- [ ] **Step 3: Implement `homework-grading.ts`, homework/submission APIs, `FileViewer.tsx` (image, `pdfjs-dist`, `mammoth` `.docx`, `xlsx`, audio/video, `.doc` fallback notice), `GradingCanvas.tsx` (1-click check, 2-click cross, freehand, text + `Kho nhận xét`, `Xoay ảnh`, `Lời phê`, `Yêu cầu nộp lại bài`), and `/bt/[slug]` + `/teacher/homework/*` pages**
- [ ] **Step 4: Run `npx vitest run tests/homework.test.ts` to verify pass**
- [ ] **Step 5: Commit**
  `git commit -m "feat: add homework workflow, in-browser viewers, and grading canvas"`

---

### Task 7: Smart `.docx` & `.pdf` Exam Parser

**Files:**
- Create: `azota-app/src/lib/parsers/docx-exam.ts`
- Create: `azota-app/src/lib/parsers/pdf-exam.ts`
- Create: `azota-app/src/app/api/exams/parse/route.ts`
- Test: `azota-app/tests/docx-parser.test.ts`

**Interfaces:**
- Consumes: `StorageProvider` (`src/lib/storage/index.ts`).
- Produces: `ParsedExamResult` (`{ sections: ParsedSection[], questions: ParsedQuestion[], warnings: string[] }`), `parseDocxExam(buffer: Buffer, uploadImage: (name: string, buf: Buffer, mime: string) => Promise<string>): Promise<ParsedExamResult>`, `parsePdfExam(buffer: Buffer): Promise<ParsedExamResult>`.

- [ ] **Step 1: Write failing tests in `azota-app/tests/docx-parser.test.ts`**
  Cover Review Focus #1: build synthetic `.docx` buffers via `jszip` testing: (a) `Phần 1.` / `Nhóm 1.` sections (`keepTogether`), (b) `Câu 1.` MCQ with red/bold/underline option & `*#D.` locked option, (c) `a) b) c) d)` True/False cluster, (d) end-of-doc `HẾT` answer table (`1-A`, `2.B`), (e) `Lời giải` extraction, `<br>` tags, `$...$` math preservation, and `word/media/*` image extraction.
- [ ] **Step 2: Run `npx vitest run tests/docx-parser.test.ts` to verify failure**
- [ ] **Step 3: Implement `docx-exam.ts`, `pdf-exam.ts`, and `POST /api/exams/parse`**
- [ ] **Step 4: Run `npx vitest run tests/docx-parser.test.ts` to verify pass**
- [ ] **Step 5: Commit**
  `git commit -m "feat: add smart docx XML and pdf exam parsers"`

---

### Task 8: Flexible Per-Type/Per-Question Auto-Grading, Arbitrary Question Counts, Shuffling & Exam CRUD/Settings/QR

**Files:**
- Create: `azota-app/src/lib/grading.ts`
- Create: `azota-app/src/lib/exam-shuffle.ts`
- Create: `azota-app/src/app/api/exams/route.ts`
- Create: `azota-app/src/app/api/exams/[id]/route.ts`
- Create: `azota-app/src/components/exam/ExamEditor.tsx`
- Create: `azota-app/src/components/exam/PdfSheetEditor.tsx`
- Create: `azota-app/src/app/(teacher)/teacher/exams/page.tsx`
- Create: `azota-app/src/app/(teacher)/teacher/exams/new/page.tsx`
- Create: `azota-app/src/app/(teacher)/teacher/exams/[id]/page.tsx`
- Test: `azota-app/tests/grading.test.ts`

**Interfaces:**
- Consumes: `prisma`, `getSessionUser`, `parseDocxExam`, `parsePdfExam`, `FolderTree`, `src/lib/types/exam.ts`.
- Produces: `applyTypeScoringConfig(questions: ExamQuestionInput[], scoringConfig: ExamScoringConfig): ExamQuestionInput[]`, `gradeAttemptAnswers(questions: ExamQuestion[], answers: Map<string, unknown>, trueFalseMode: TrueFalseScoringMode, scoringConfig?: ExamScoringConfig | null): GradedAttemptResult`, `buildAttemptOrder(sections: ExamSection[], questions: ExamQuestion[], shuffleQuestions: boolean, shuffleOptions: boolean): { questionOrder: string[]; optionOrder: Record<string, string[]>; examCode: string }`.

- [ ] **Step 1: Write failing tests in `azota-app/tests/grading.test.ts`**
  Cover Review Focus #2 + arbitrary counts + per-type/per-question scoring + shuffling: (a) `MCQ` exact match, (b) `TRUE_FALSE` `GRADUATED` (`1/4->10%`, `2/4->25%`, `3/4->50%`, `4/4->100%`), `EQUAL`, and `CUSTOM` (`customSteps: { 1: 0.2, 2: 0.5, 3: 0.8, 4: 1.5 }`), (c) `SHORT_ANSWER` comma/dot normalization (`-1,25` === `-1.25`), (d) `applyTypeScoringConfig` (`pointsPerQuestion` vs `totalPointsForType`, preserving per-question overrides & arbitrary `totalPoints` like 15 or 100), (e) `ESSAY` leaves `manualScore` pending, (f) `buildAttemptOrder` keeps `keepTogether` section questions contiguous and keeps `locked: true` (`#`) options in place.
- [ ] **Step 2: Run `npx vitest run tests/grading.test.ts` to verify failure**
- [ ] **Step 3: Implement `grading.ts`, `exam-shuffle.ts`, `/api/exams/*`, `ExamEditor.tsx` & `PdfSheetEditor.tsx` (both supporting bulk-add `N` questions of any type with configurable option/sub-item counts, per-type point rules, and per-question point overrides), and `/teacher/exams/*` pages (with QR code generation)**
- [ ] **Step 4: Run `npx vitest run tests/grading.test.ts` to verify pass**
- [ ] **Step 5: Commit**
  `git commit -m "feat: add flexible per-type/per-question grading, shuffling, and dual-mode exam editor"`

---

### Task 9: Student Exam Runner (`PARSED` & `PDF_SHEET`), Auto-Save, `F5` Resume & Visibility

**Files:**
- Create: `azota-app/src/lib/exam-visibility.ts`
- Create: `azota-app/src/app/api/thi/[slug]/route.ts`
- Create: `azota-app/src/app/api/thi/[slug]/start/route.ts`
- Create: `azota-app/src/app/api/attempts/[id]/answers/route.ts`
- Create: `azota-app/src/app/api/attempts/[id]/submit/route.ts`
- Create: `azota-app/src/app/api/attempts/[id]/grade/route.ts`
- Create: `azota-app/src/components/exam/ExamRunner.tsx`
- Create: `azota-app/src/app/thi/[slug]/page.tsx`
- Test: `azota-app/tests/exam-runner.test.ts`

**Interfaces:**
- Consumes: `prisma`, `auth`, `buildAttemptOrder`, `gradeAttemptAnswers`, `PdfViewer`.
- Produces: `filterAttemptResultForViewer(exam: Exam, attempt: ExamAttempt, now: Date): VisibleAttemptResult`.

- [ ] **Step 1: Write failing tests in `azota-app/tests/exam-runner.test.ts`**
  Assert: (a) `IN_PROGRESS` responses strip `correctAnswer` and `explanationHtml`, (b) reopening `/api/thi/[slug]/start` with an active `IN_PROGRESS` attempt resumes it (`Làm tiếp bài đang dở`) with frozen `questionOrder`/`examCode` and remaining time, (c) `filterAttemptResultForViewer` enforces `showScoreMode`, `showAnswerMode` (`MIN_SCORE`, `AFTER_CLOSE`), and `hideWrongAnswers`.
- [ ] **Step 2: Run `npx vitest run tests/exam-runner.test.ts` to verify failure**
- [ ] **Step 3: Implement `exam-visibility.ts`, `/api/thi/[slug]/*`, `/api/attempts/[id]/*`, `ExamRunner.tsx` (both `PARSED` & split-screen `PDF_SHEET`, debounced auto-save + `localStorage` fallback, question palette + `Đặt cờ`, unanswered confirmation modal), and `/thi/[slug]/page.tsx`**
- [ ] **Step 4: Run `npx vitest run tests/exam-runner.test.ts` to verify pass**
- [ ] **Step 5: Commit**
  `git commit -m "feat: add student exam runner, auto-save resume, and visibility rules"`

---

### Task 10: Supervision Engine & Post-Exam Analytics (`Phổ điểm` + Excel Export)

**Files:**
- Create: `azota-app/src/lib/supervision.ts`
- Create: `azota-app/src/lib/analytics.ts`
- Create: `azota-app/src/app/api/attempts/[id]/violations/route.ts`
- Create: `azota-app/src/app/api/exams/[id]/results/route.ts`
- Create: `azota-app/src/app/api/exams/[id]/export/route.ts`
- Create: `azota-app/src/components/exam/SupervisionGuard.tsx`
- Create: `azota-app/src/components/exam/ExamAnalytics.tsx`
- Test: `azota-app/tests/supervision-analytics.test.ts`

**Interfaces:**
- Consumes: `prisma`, `getSessionUser`, `StorageProvider`.
- Produces: `createSupervisionTracker(opts: { isMobile: boolean; graceMs?: number; onViolation: (ev: ViolationEvent) => void })`, `computeExamAnalytics(attempts: ExamAttempt[], questions: ExamQuestion[]): ExamAnalyticsSummary`, `buildExamExportWorkbook(exam: Exam, attempts: ExamAttempt[]): Buffer`.

- [ ] **Step 1: Write failing tests in `azota-app/tests/supervision-analytics.test.ts`**
  Cover Review Focus #5 + analytics: (a) `<5000ms` fullscreen exit/return does NOT call `onViolation`; `>=5000ms` DOES call `onViolation`, (b) `setUploadGrace(true)` suppresses `window.blur` violation, (c) `isMobile: true` disables fullscreen-exit tracking, (d) `computeExamAnalytics` produces accurate `Phổ điểm` buckets and per-question accuracy, (e) `buildExamExportWorkbook` outputs multi-sheet `.xlsx` with scores + violation counts.
- [ ] **Step 2: Run `npx vitest run tests/supervision-analytics.test.ts` to verify failure**
- [ ] **Step 3: Implement `supervision.ts`, `analytics.ts`, `/api/attempts/[id]/violations`, `/api/exams/[id]/results`, `/api/exams/[id]/export`, `SupervisionGuard.tsx` (with pre-exam webcam preview + 60s snapshots, copy/paste block, non-blocking warning banner), and `ExamAnalytics.tsx`**
- [ ] **Step 4: Run `npx vitest run tests/supervision-analytics.test.ts` to verify pass**
- [ ] **Step 5: Commit**
  `git commit -m "feat: add supervision guard with 5s grace window and post-exam analytics"`

---

### Task 11: Dashboards, Vietnamese Polish & Full Verification

**Files:**
- Create: `azota-app/src/app/page.tsx`
- Create: `azota-app/src/app/(teacher)/teacher/page.tsx`
- Create: `azota-app/src/app/(student)/student/page.tsx`
- Create: `azota-app/README.md`

- [ ] **Step 1: Build Teacher Dashboard (`/teacher`), Student Dashboard (`/student`), and clean Vietnamese landing page (`/`)**
- [ ] **Step 2: Write `azota-app/README.md` with local setup & GitHub -> Vercel + Neon + Vercel Blob deployment guide**
- [ ] **Step 3: Run full test suite & production build**
  Run: `npx vitest run` and `npm run build`
  Expected: All Vitest suites PASS; `next build` exits `0` with zero TypeScript/ESLint errors.
- [ ] **Step 4: Commit**
  `git commit -m "feat: add teacher/student dashboards and deployment guide"`

---

## Self-Review

1. **Spec coverage:** Every section of `2026-12-17-azota-clone-design.md` maps to a task: §3 Schema (Task 1), §4.1 Auth/Classes/Roster (Tasks 2 & 4), §3.3.5 Folders/Templates (Task 5), §4.2 Homework/Canvas/Viewers (Task 6), §4.3 Dual-mode Exams/Parser/2025 MoET/UX (Tasks 7, 8, 9), §4.4 Supervision/Analytics (Task 10), §4.5 Upload/Rendering (Tasks 3 & 6), §6–7 Dashboards/Deployment (Task 11).
2. **Type consistency:** `StorageProvider`, `ParsedExamResult`, `gradeAttemptAnswers`, `buildAttemptOrder`, `createSupervisionTracker`, `computeExamAnalytics` match across `Interfaces` blocks.
3. **Review Focus:** All 5 high-risk edge cases are explicitly pinned to test files in Tasks 3, 4, 7, 8, and 10.
