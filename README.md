# Campusly — School Management System

A full-stack school management application built with **React 18**, **TypeScript**, **Vite**, **Node.js**, **Express**, and **PostgreSQL 16**. It supports one school workspace with four role-based sign-in portals (**Admin**, **Teacher**, **Student**, **Parent**), a **public online admission form** (`/apply`), a **browser-local demo mode**, and full API request/response activity logging.

> For grade report documentation, see also [GRADE_REPORTS.md](./GRADE_REPORTS.md).

---

## Table of Contents

- [Tech Stack](#tech-stack)
- [Quick Start (Local Setup)](#quick-start-local-setup)
- [Default Sample Accounts & Demo Mode](#default-sample-accounts--demo-mode)
- [Environment Variables](#environment-variables)
- [npm Scripts](#npm-scripts)
- [Portals & Role Access](#portals--role-access)
- [Modules & Features](#modules--features)
- [API Route Overview](#api-route-overview)
- [API Activity Logging & File Uploads](#api-activity-logging--file-uploads)
- [Build & Production Serve](#build--production-serve)
- [Verification & Smoke Test](#verification--smoke-test)
- [Project Structure](#project-structure)
- [Important Notes & Simulated Providers](#important-notes--simulated-providers)
- [Troubleshooting](#troubleshooting)

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| Frontend | React 18, TypeScript, Vite 5, `lucide-react`, custom CSS |
| Backend | Node.js 20+, Express 4, `tsx` |
| Database | PostgreSQL 16 (`pg`), raw SQL schema (`server/schema.sql`) |
| Exports / Docs | `jsPDF` (PDF reports, receipts, ID cards, marksheets), UTF-8 BOM CSV (Excel-compatible) |
| QR Codes | Built-in pure TypeScript SVG generator (`shared/qr.ts`) |
| Local DB | Docker Compose (`compose.yaml`) or any PostgreSQL 16 instance |

---

## Quick Start (Local Setup)

### Prerequisites

- **Node.js 20+** and **npm**
- **PostgreSQL 16** — either via **Docker / Docker Compose** (recommended) or a local PostgreSQL installation

### Step 1: Clone and install dependencies

```bash
git clone <your-repository-url>
cd "Tracking attendance"
npm install
```

### Step 2: Configure environment variables

Copy `.env.example` to `.env`:

**macOS / Linux:**
```bash
cp .env.example .env
```

**Windows (PowerShell):**
```powershell
Copy-Item .env.example .env
```

Default `.env.example` contents:

```env
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/campusly
PORT=3001
```

If you use a local PostgreSQL installation on a different port, username, password, or database name, update `DATABASE_URL` accordingly.

### Step 3: Start PostgreSQL

**Option A — Docker Compose (recommended):**

```bash
docker compose up -d
```

This starts PostgreSQL 16 on port `5432` with database `campusly`, user `postgres`, password `postgres`, and a persistent volume (`campusly_data`).

**Option B — Existing local PostgreSQL:**

Ensure PostgreSQL is running and create the database (e.g., `campusly`) matching your `DATABASE_URL`.

### Step 4: Initialize the database schema & sample data

Run the core setup script to create tables (`server/schema.sql`) and seed starter school records and demo portal accounts:

```bash
npm run db:setup
```

If you pull updates later that add new tables or columns to `server/schema.sql`, apply them safely with:

```bash
npm run db:migrate
```

*(Optional)* Populate realistic test records across **all extended modules** (Academic, Fees, Attendance, Exams, Homework, Library, Transport, Parent Portal, Study Materials, Communications, Admissions, Inventory, and System Logs):

```bash
npm run db:seed:modules
```

You can also run targeted optional seed scripts if desired:

```bash
npm run db:seed:grades
npm run db:seed:timetable
npm run db:seed:fees
npm run db:seed:history
```

All setup and seed scripts are safe to rerun (they use `ON CONFLICT DO NOTHING` / deterministic IDs).

### Step 5: Start the development servers

```bash
npm run dev
```

This starts both servers concurrently:

- **Frontend (Vite):** `http://localhost:5173` (bound with `--host 0.0.0.0`)
- **Backend API (Express):** `http://localhost:3001` (or `PORT` from `.env`)

Vite proxies requests matching `^/api(?:/|$)` to `http://localhost:3001` (configured in `vite.config.ts`).

To run them in separate terminals instead:

```bash
npm run dev:server
npm run dev:client
```

---

## Default Sample Accounts & Demo Mode

Running `npm run db:setup` creates these sample login accounts (password defaults to `CampuslyDemo2026!`, or the value of `SEED_PASSWORD` if set before running `db:setup`):

| Portal Role | Email | Password | Linked Sample Record |
| --- | --- | --- | --- |
| **Admin** | `admin@campusly.edu` | `CampuslyDemo2026!` | Alex Morgan |
| **Teacher** | `teacher@campusly.edu` | `CampuslyDemo2026!` | Eleanor Davis (`t1`) |
| **Student** | `student@campusly.edu` | `CampuslyDemo2026!` | Olivia Bennett (`s1`) |
| **Parent** | `parent@campusly.edu` | `CampuslyDemo2026!` | Emma Bennett → Olivia Bennett (`s1`) |

> **Browser-local Demo Mode:** The **Explore demo** button on the sign-in screen works without PostgreSQL. Demo data is saved in `localStorage` inside your browser, does not touch PostgreSQL, and cannot sign in to the Express backend API.

---

## Environment Variables

| Variable | Default | Used By | Description |
| --- | --- | --- | --- |
| `DATABASE_URL` | *(required)* | Server, setup, migrate, seed | PostgreSQL connection string (e.g. `postgresql://postgres:postgres@localhost:5432/campusly`). |
| `PORT` | `3001` | `server/index.ts` | HTTP port for the Express API and production static server. |
| `NODE_ENV` | `development` | `server/index.ts` | Set to `production` to mark the `campus_session` cookie as `Secure` (requires HTTPS). |
| `SEED_PASSWORD` | `CampuslyDemo2026!` | `server/setup.ts`, `scripts/smoke.ts` | Password used for seeded demo accounts during initial setup and smoke testing. |
| `TEST_DATABASE_URL` | *(smoke test only)* | `scripts/smoke.ts` | Disposable PostgreSQL database URL used by `npm run test:smoke`. |

`.env` is gitignored — never commit real credentials.

---

## npm Scripts

| Script | Command | Purpose |
| --- | --- | --- |
| `npm run dev` | `concurrently -k "npm:dev:server" "npm:dev:client"` | Run Express API (`3001`) and Vite dev server (`5173`) together. |
| `npm run dev:server` | `tsx watch server/index.ts` | Run backend API only with file watching. |
| `npm run dev:client` | `vite --host 0.0.0.0` | Run frontend dev server only. |
| `npm run build` | `tsc --noEmit && vite build` | Type-check TypeScript and build production frontend bundle to `dist/`. |
| `npm start` | `tsx server/index.ts` | Serve the Express API and built `dist/` frontend in one process. |
| `npm run db:setup` | `tsx server/setup.ts` | Apply `server/schema.sql`, seed starter school records and demo accounts. |
| `npm run db:migrate` | `tsx server/migrate.ts` | Safely apply latest `server/schema.sql` updates without resetting data. |
| `npm run db:seed:grades` | `tsx server/seed-grades.ts` | Seed additional grade records. |
| `npm run db:seed:timetable` | `tsx server/seed-timetable.ts` | Seed additional timetable lessons. |
| `npm run db:seed:fees` | `tsx server/seed-fees.ts` | Seed additional fee records. |
| `npm run db:seed:history` | `tsx server/seed-history.ts` | Seed historical records. |
| `npm run db:seed:modules` | `tsx server/seed-modules.ts` | Seed idempotent fake testing records across all extended modules. |
| `npm run test:smoke` | `tsx scripts/smoke.ts` | Run end-to-end API smoke tests against `TEST_DATABASE_URL`. |

---

## Portals & Role Access

- **Admin (`/dashboard`, all modules):** Full management access across academics, admissions, students, teachers/staff, attendance, exams, fees, homework, library, transport, inventory, communications, reports, portal accounts, system settings/security, and API logs.
- **Teacher (`/dashboard`, `/teacher/my`, scoped modules):** Assigned classes, subjects, timetable, daily student attendance, exam marks entry & analytics (scoped to assigned classes), homework creation & evaluation, study material upload, library catalog (read-only), leave requests, parent messaging, and announcements.
- **Student (`/dashboard`, scoped modules):** Attendance, timetable, exam results, report cards/marksheets, homework viewing & submission, study materials download, fee details & receipts, library catalog (read-only), transport details (read-only), notifications inbox, leave requests, teacher messages, and announcements.
- **Parent (`/dashboard`, scoped modules):** Multi-child switcher/scope covering children's attendance, exam results, fee details & receipt downloads, homework (read-only), timetable, transport details (read-only), study materials, unified notifications inbox, leave applications, teacher messaging, and announcements.
- **Public Online Admission (`/apply`):** Accessible without signing in (linked from the login page). Lets families submit admission applications and check application status using Application Number + last 4 phone digits.

---

## Modules & Features

### Core & Portals
- **Dashboard** (`/dashboard`) — Role-specific summaries, metrics, and quick navigation.
- **Teacher Self-Service** (`/teacher/my`) — View assigned classes (`Class Teacher` vs `Subject Teacher`), assigned subjects, and apply for staff leave.
- **Parent & Student Portal Hub** (`/portal/receipts`, `/portal/notifications`, `/portal/leaves`, `/portal/messages`) — Fee receipts & published exam marksheet PDFs, unified notifications inbox (Announcements, Attendance SMS, Homework, Results, Bus Alerts, Push), student leave requests, and threaded parent-teacher messaging.
- **Study Materials** (`/materials`) — Upload/download files (PDF, images, docs, max 5 MB) or external `http(s)://` links, scoped by class.
- **Timetable & Announcements** (`/timetable`, `/announcements`) — Class/teacher schedules and audience-targeted notices.

### Students & Teachers
- **Students** (`/students`, `/students/register`, `/students/:id`, `/students/:id/edit`) — Auto-generated admission numbers, personal/parent/address/previous school/emergency/medical details, photo & document uploads (`uploads/students/`), categories, approval/rejection workflow, ID card PDF, history log, transfer/re-admission, duplicate detection, search/filter, and CSV/PDF exports.
- **Teachers & Staff** (`/teachers`, `/teachers/register`, `/teachers/:id`, `/teachers/:id/edit`) — Staff registration & directory, Employee ID cards, subject/class assignment, timetable, staff attendance, leave management, **Salary Management** (inside Teacher Profile → *Salary & Payroll* tab), payroll generation & payslip PDFs, staff documents (`uploads/teachers/`), and performance report PDFs.

### Academics, Attendance & Exams
- **Classes & Academic Management** (`/classes`, `/academic`, `/academic/subjects`, `/academic/syllabus`, `/academic/calendar`, `/academic/substitutes`) — Academic years, sections, bell periods, subjects, class-subject & class-teacher assignment, student enrollment, syllabus, lesson plans, calendar & holidays, and substitute teacher assignments.
- **Attendance Management** (`/attendance`, `/attendance/staff`, `/attendance/corrections`, `/attendance/reports`, `/attendance/devices`) — Daily student register (`Present` / `Absent` / `Late` / `Half Day` + bulk mark), teacher/staff attendance, correction requests with audit trail, monthly reports & attendance % (CSV/PDF), low-attendance alerts & parent SMS logs, **QR code attendance** (class sessions, badges, scanner), and **biometric device integration** (`x-device-key` webhook).
- **Examination & Results** (`/grades`, `/grades/exams`, `/grades/marks`, `/grades/results`, `/grades/analytics`) — Exam CRUD & schedules, configurable grade scales (`A+`–`F`), bulk Theory/Practical/Internal marks entry, automatic result calculation & ranking, marksheet & class result sheet PDF/CSV exports, pass/fail reports, performance analysis, and parent result notifications.
- **Homework & Assignments** (`/homework`, `/homework/submissions`, `/homework/reports`) — Assignment creation with file attachments (`uploads/homework/`), student submissions (text + file, auto `Late` flag), teacher grading/feedback/resubmit, deadlines, pending homework CSV report, and parent notifications.

### Operations & Finance
- **Fees & Accounts Management** (`/fees`, `/fees/payments`, `/fees/adjustments`, `/fees/refunds`, `/fees/reports`) — Fee structures & categories, student assignment, Cash/Online/Cheque/UPI/Card collection with `FEE-YYYY-0001` PDF receipts, installments, late fees/fines, discounts & scholarships, refunds, pending fees & defaulter CSV reports, and daily collection PDF reports.
- **Admission & Enquiry Management** (`/apply`, `/admissions`, `/admissions/reports`) — Public online form & status lookup, admin enquiries/leads (`ENQ-YYYY-0001`), follow-ups, stages/sources/priorities, document checklist, admission fee collection, waiting list, approval + transactional **Convert to Student**, and funnel/source/class CSV reports.
- **Library Management** (`/library`, `/library/circulation`, `/library/cards`, `/library/reports`) — Book inventory, categories, ISBN validation, transactional issue/return, student/teacher library cards with QR badges, due dates & renewals, fine calculation, available-book filter, and overdue/lost/damaged CSV reports.
- **Transport Management** (`/transport`, `/transport/routes`, `/transport/assignments`, `/transport/tracking`) — Vehicles (auto GPS API key), drivers & license expiry, routes & ordered stops, student transport assignments, monthly fee ledger, vehicle documents (`uploads/transport/`), maintenance logs, **GPS tracking webhook** (`x-device-key`, simulator & map links), and parent bus alert broadcasts.
- **Inventory & Asset Management** (`/inventory`, `/inventory/procurement`, `/inventory/reports`) — Categories (`Stationery`, `Uniform`, `Sports Equipment`, `Furniture`, `Computer & Hardware`, `Other`), Stock In/Out/Damaged/Adjust ledger, suppliers, purchase orders (`PO-YYYY-0001`, auto-stocks on receipt), valuation & low-stock CSV reports.

### Communications, Analytics & System Admin
- **Communication & Notifications** (`/communications`, `/communications/bulk`) — Unified composer & logs for SMS, Email, WhatsApp (includes direct `https://wa.me/` link), and in-app Push (delivered to `/portal/notifications`); bulk campaigns with `{{name}}` templates, birthday wishes, fee reminders, and holiday broadcasts.
- **Reports & Analytics Hub** (`/reports`) — Custom date ranges (`7d` / `30d` / `YTD` / custom) covering Overview, Students, Attendance, Fees & Defaulters, Class & Subject Performance, Teachers, Admissions, and Financials (Income vs Expenses), with Excel-compatible CSV and PDF exports.
- **Admin & System Management** (`/system/settings`, `/system/security`, `/system/logs`, `/accounts`, `/api-logs`) — Portal account creation, school profile & session settings, safe JSON backup & config restore (excludes passwords/sessions), SHA-256 API keys, role & module-wise CRUD permission matrix, password management, login history, audit logs, HTTP 4xx/5xx error logs, unified SMS/Email logs, and raw API log viewer.

---

## API Route Overview

All authenticated routes use the HTTP-only `campus_session` cookie issued by `POST /api/login`.

### Core Endpoints (`server/index.ts`)
- `POST /api/login`, `POST /api/logout`, `GET /api/me`
- `GET /api/data` (role-scoped workspace bootstrap)
- `POST /api/records/:entity`, `PUT /api/records/:entity/:id`, `DELETE /api/records/:entity/:id`
- `POST /api/attendance/batch`
- `POST /api/class-subjects`, `PUT /api/class-subjects/:id`, `DELETE /api/class-subjects/:id`
- `POST /api/fee-structures`, `PUT /api/fee-structures/:id`, `DELETE /api/fee-structures/:id`
- `POST /api/fee-categories`, `PUT /api/fee-categories/:id`, `DELETE /api/fee-categories/:id`
- `GET /api/accounts`, `POST /api/accounts` *(Admin)*
- `GET /api/logs/files`, `GET /api/logs?apiFile=<name>&date=YYYY-MM-DD` *(Admin)*

### Module Routers
| Mount Path | File |
| --- | --- |
| `/api/students` | `server/students-extra.ts` |
| `/api/teachers` | `server/teachers-extra.ts` |
| `/api/academic` | `server/academic.ts` |
| `/api/fees-mgmt` | `server/fees-mgmt.ts` |
| `/api/attendance-mgmt` | `server/attendance-mgmt.ts` |
| `/api/exams-mgmt` | `server/exams.ts` |
| `/api/homework` | `server/homework.ts` |
| `/api/library` | `server/library.ts` |
| `/api/transport` | `server/transport.ts` |
| `/api/portal` | `server/portal.ts` |
| `/api/materials` | `server/materials.ts` |
| `/api/teacher-portal` | `server/teacher-portal.ts` |
| `/api/communications` | `server/communications.ts` |
| `/api/admissions` | `server/admissions.ts` |
| `/api/inventory` | `server/inventory.ts` |
| `/api/reports` | `server/reports.ts` |
| `/api/system` | `server/system.ts` |

### Public & Device Webhook Endpoints
- `GET /api/admissions/public/classes` — Public class list for `/apply`
- `POST /api/admissions/public/apply` — Public admission application submit
- `GET /api/admissions/public/status` — Public status check (Application No + last 4 phone digits)
- `POST /api/attendance-mgmt/biometric/punch` — Biometric punch ingest (authenticated via `x-device-key` header **or** Admin session)
- `POST /api/transport/gps/update` — Vehicle GPS ping ingest (authenticated via `x-device-key` header **or** Admin session)

---

## API Activity Logging & File Uploads

### API Logs (`/api-logs`)
- Every `/api/*` request and response (success, 4xx, and 5xx errors) is appended to `logs/sms_logs.log` (gitignored).
- Sensitive fields (`password`, `token`, `secret`, `cookie`, `authorization`, `api-key`, `device-key`) are redacted automatically, and large base64 payloads are summarized.
- Admins can view the raw formatted log text filtered by **API File Name** and **Date** at `/api-logs` (displayed verbatim in a black/white monospace read-only textarea).

### File Uploads (`uploads/`)
Uploaded files are validated (5 MB max + magic-byte checks), exempted from Express's global `100kb` JSON body limit, and stored under gitignored folders created automatically at runtime:

- `uploads/students/` — Student photos & admission documents
- `uploads/teachers/` — Staff photos & documents
- `uploads/homework/` — Homework attachments & student submissions
- `uploads/transport/` — Vehicle documents
- `uploads/materials/` — Study materials

---

## Build & Production Serve

1. Build the frontend bundle and type-check:
   ```bash
   npm run build
   ```
2. Start the server (serves both `/api/*` and `dist/`):
   ```bash
   NODE_ENV=production npm start
   ```
   On Windows PowerShell:
   ```powershell
   $env:NODE_ENV="production"
   npm start
   ```
3. Configure HTTPS and production environment variables (`DATABASE_URL`, `PORT`, `NODE_ENV=production`) on your host or reverse proxy. When `NODE_ENV=production`, session cookies set `Secure` and require HTTPS.

---

## Verification & Smoke Test

- **Type-check & build:**
  ```bash
  npm run build
  ```
- **API smoke test** (runs against a **disposable** initialized database — it writes test records):
  ```bash
  export TEST_DATABASE_URL=postgresql://postgres:postgres@localhost:5432/campusly_test
  DATABASE_URL="$TEST_DATABASE_URL" npm run db:setup
  npm run test:smoke
  ```
  On Windows PowerShell:
  ```powershell
  $env:TEST_DATABASE_URL="postgresql://postgres:postgres@localhost:5432/campusly_test"
  $env:DATABASE_URL=$env:TEST_DATABASE_URL
  npm run db:setup
  npm run test:smoke
  ```

---

## Project Structure

```text
Tracking attendance/
├── src/                    # React frontend (pages, module subfolders, styles, PDF helper)
│   ├── main.tsx            # App shell, navigation menus, role guards & URL routing
│   ├── api.ts              # Fetch helper for /api/*
│   ├── ApiLogs.tsx         # Raw sms_logs.log viewer (/api-logs)
│   ├── academic/           # Academic management UI
│   ├── admissions/         # Public /apply & admin admissions UI
│   ├── attendance/         # Staff, corrections, reports, QR & biometric UI
│   ├── communications/     # Unified composer, logs & bulk campaigns UI
│   ├── exams/              # Exams, marks entry, results & analytics UI
│   ├── fees/               # Payments, adjustments, refunds & reports UI
│   ├── homework/           # Homework, submissions & pending reports UI
│   ├── inventory/          # Items, procurement/POs & inventory reports UI
│   ├── library/            # Catalog, circulation, library cards & reports UI
│   ├── materials/          # Study materials UI
│   ├── portal/             # Parent/student receipts, notifications, leaves & messages UI
│   ├── reports/            # Reports & analytics hub UI
│   ├── students/           # Student registration, profile, edit & ID card UI
│   ├── system/             # Settings, roles/security & audit/error/msg logs UI
│   ├── teachers/           # Teacher/staff registration, payroll, portal & ID card UI
│   └── transport/          # Fleet, routes, assignments & GPS tracking UI
├── server/                 # Express API, PostgreSQL schema, migrations & seed scripts
│   ├── index.ts            # App entry point, auth, core CRUD & router mounts
│   ├── schema.sql          # Full PostgreSQL schema
│   ├── db.ts               # pg Pool, password hashing & token helpers
│   ├── api-logger.ts       # logs/sms_logs.log writer & reader
│   ├── setup.ts            # Core DB schema + starter seed + demo accounts
│   ├── migrate.ts          # Idempotent schema update runner
│   ├── seed-modules.ts     # Comprehensive fake test data across extended modules
│   └── *.ts                # Module API routers (students, teachers, academic, etc.)
├── shared/                 # Shared TypeScript models, QR encoder & seed helpers
├── scripts/smoke.ts        # End-to-end API smoke test script
├── logs/                   # Runtime API logs (sms_logs.log, gitignored)
├── uploads/                # Runtime file uploads (gitignored)
├── compose.yaml            # Local PostgreSQL 16 Docker Compose config
├── vite.config.ts          # Vite config & /api proxy to port 3001
├── .env.example            # Environment variable template
└── GRADE_REPORTS.md        # Additional documentation for grade reporting
```

---

## Important Notes & Simulated Providers

- **Outbound messaging (SMS / Email / WhatsApp / Push):** External carrier/SMTP gateways are **not** required for local development. Messages are logged in PostgreSQL (`Simulated (Log)` / `Simulated (SMS Log)` / `Simulated (SMTP Log)`). WhatsApp entries also provide direct `https://wa.me/` links, and in-app **Push** messages appear immediately in `/portal/notifications`.
- **Online fee payments:** Records payment method (`Cash`, `Online`, `Cheque`, `UPI`, `Card`) and external transaction reference numbers — no live payment gateway is integrated.
- **JSON Backup & Restore:** Exports/restores configuration and school metadata safely while excluding user password hashes and active sessions.

---

## Troubleshooting

- **Cannot connect to PostgreSQL (`ECONNREFUSED` / `ETIMEDOUT`):** Verify Docker (`docker compose ps`) or your local PostgreSQL service is running, and confirm the host and port in `.env` (`DATABASE_URL`) match.
- **Relation/table does not exist errors:** Run `npm run db:migrate` (or `npm run db:setup` on a fresh database).
- **Empty dropdowns or pages when testing new modules:** Run `npm run db:seed:modules` to insert sample records across all modules.
- **`/api-logs` or other routes show blank/404 after editing backend code:** Ensure both servers are running via `npm run dev` and `vite.config.ts` still proxies `^/api(?:/|$)` to `http://localhost:3001`.
- **File upload rejected:** Maximum file size is **5 MB** and file signatures (magic bytes) are validated on the server.
- **Build warning about chunk size (>500 kB):** Vite's informational bundle-size warning does not indicate a build failure; verify exit code `0`.
