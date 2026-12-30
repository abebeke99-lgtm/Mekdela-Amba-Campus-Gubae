# Mekdela Amba Campus Gubae (መቅደላ አምባ ግቢ ጉባኤ) Student Registration System

This project contains the Mekdela Amba Campus Gubae public website (`/`, `/about`, and `/contact`), a shared login page at `/login`, a single student registration form at `/register`, role-based dashboards at `/admin/dashboard` and `/student/dashboard`, and a Node.js/Express API backed by PostgreSQL. Student and location records are loaded from the database. Migration `002_department_management.sql` provisions the approved 18 unique department names.

## Run locally

1. Copy `.env.example` to `.env` and configure `DATABASE_URL` plus a `SESSION_SECRET` of at least 32 random bytes. The local proxy defaults to `http://127.0.0.1:4000`; if the API uses another port, set `VITE_API_BASE_URL` in `.env.development` to match `PORT`.
2. Install dependencies with `npm install`.
3. Run `npm run dev:all` to start the API and frontend together. The public homepage opens at `/`; use `/login` for both account roles and `/register` for student account creation. Legacy `/admin`, `/admin/login`, `/student`, and `/student/login` URLs redirect to the current routes. If either service exits, the combined command stops the other service too.

## Backend and Neon setup

- The dedicated Neon project is `mekdela-student-registration`, with database `student_registration` on its `production` branch. Keep `smart-erp-database` and `eventhub-postgresql-test` separate.
- Set `DATABASE_URL` to the Neon pooled connection URL for runtime and `DIRECT_URL` to the direct connection URL for migrations. Both URLs must use TLS (`sslmode=require`); the API validates the Neon pooled runtime endpoint and verifies TLS certificates. Never put either URL in frontend variables.
- Keep any local Vite proxy target in `.env.development` as `VITE_API_BASE_URL`. Production browser requests use relative `/api/*` URLs and do not need a frontend API URL.
- Set `SESSION_SECRET` to at least 32 random bytes using a local password/secret manager. Set `PORT` (default `4000`), and in production set `NODE_ENV=production` plus `CORS_ORIGINS` to the exact frontend origin(s). Development allows HTTP loopback origins on Vite's selected port; production remains restricted to the explicit allowlist. Production cookies are `Secure`, `HttpOnly`, and `SameSite=None` for credentialed cross-origin frontend/API requests; browser mutations reject untrusted origins.
- Production migrations remain pinned to `student_registration`. `npm run db:migrate` uses `DIRECT_URL`, checks the actual database name and read/write status, applies only unapplied numbered migrations, and records them in `schema_migrations`. Do not point production migration settings at another project.
- PostgreSQL integration tests require a separate database name and database role. For the disposable test database, set `TEST_DATABASE_NAME=student_registration_test`, `MIGRATION_DATABASE_NAME` to that same name, and `TEST_DIRECT_URL` to its direct connection URL; run the migration command with `NODE_ENV=test`. Test mode rejects the production database name, and the migration runner still verifies the actual connected database. Bootstrap the test administrator with the existing `admin:create` script pointed at `TEST_DATABASE_URL`, then run `npm test` with `TEST_DATABASE_URL`, `TEST_DATABASE_NAME`, `TEST_ADMIN_USERNAME`, `TEST_ADMIN_PASSWORD`, and `TEST_SESSION_SECRET` set. Test database credentials must differ from the runtime `DATABASE_URL` credentials. Keep all test credentials outside committed files.
- To provision the first admin, set `INITIAL_ADMIN_USERNAME` and `INITIAL_ADMIN_PASSWORD` locally, then run `npm run admin:create`. It only works while the `admins` table is empty; it is not a public registration route. Remove those bootstrap values afterward. New passwords must contain at least 8 characters and no more than 72 UTF-8 bytes; they are stored as bcrypt hashes.
- Migration `002_department_management.sql` adds the department active status and inserts the 18 approved department names with conflict-safe matching. Registration department choices come from the database; region, zone, and woreda names are entered by users and no sample locations are seeded.
- Migrations `004_user_management.sql` and `005_admin_profile.sql` add account active-status fields and nullable administrator first/last names. These are additive migrations and preserve existing account and student records.
- Migration `027_admin_avatar_and_brand_logo.sql` adds the administrator avatar path and site-logo path without removing or rewriting existing data. The administrator profile reuses the existing name, email, and phone columns; uploaded images are stored under `server/uploads` and only their paths are stored in PostgreSQL.
- Migrations `011`-`013` standardize gender and add the contact mobile-phone field.
- Migration `020_year_level.sql` retains `batch_sections`, its keys, and the student/admin foreign-key columns. It standardizes only recognized year-level labels and aborts transactionally if a student still has no verified year level or a value is unsupported; it never assigns a fallback academic level. Resolve those records from authoritative history before applying migrations.
- Students cannot change their own year level. An administrator can set it through the student editor after checking an authoritative academic record; the updated level is recorded in the student audit event.
- Migration `021_student_identity_uniqueness.sql` adds the phone and normalized-email uniqueness indexes. It fails transactionally if existing duplicate data violates either index.
- `GET /api/departments` returns the current active departments for public registration; the registration form refreshes the list on focus, periodically, and when another dashboard tab changes reference data. Administrators can add, rename, activate, deactivate, and safely delete departments. A department with linked students cannot be deleted and should be deactivated instead.
- Public contact submissions are validated, rate-limited, and stored before email delivery is attempted. Delivery failures do not remove the saved message and are reported in the response. Do not enter sensitive personal information. The paginated contact-message listing remains available through the admin-only API; the legacy inbox page URL redirects to the dashboard.
- For deployment, see [Vercel and Render deployment](#vercel-and-render-deployment). The Render service does not build the frontend.

## Vercel and Render deployment

This repository is a single npm package, not an npm workspaces monorepo. Deploy the same repository root as two services:

- **Render API:** Root Directory `.`; Build Command `npm ci --omit=dev`; Start Command `npm start`. The root `render.yaml` contains this configuration and uses `/health` as its health check. It does not run Vite or build the frontend.
- **Vercel frontend:** Use the repository root, build with `npm ci && npm run build`, and publish `dist`. `vercel.json` forwards `/api/*` and `/uploads/*` to Render and serves the SPA fallback from `/index.html`. No `VITE_API_URL` is needed in Vercel.
- Render requires `DATABASE_URL`, `SESSION_SECRET`, `NODE_ENV=production`, `DB_DIALECT=postgres`, and `CORS_ORIGINS` set to the exact active Vercel production origin. Render supplies `PORT`; the API listens on `0.0.0.0`. The allowlisted origin is credentialed, and production session cookies remain `Secure`, `HttpOnly`, and `SameSite=None`; mutation origin checks remain enabled.
- Administrator images are written to `server/uploads` by default. Set `UPLOADS_DIR` to a persistent mounted directory on deployments so saved avatar/logo paths continue working after a service restart or redeploy.
- SMTP settings are optional and only needed for contact email delivery. `DIRECT_URL` and `MIGRATION_DATABASE_NAME` are for separately approved migration runs; they are not needed to start the Render API. Do not configure test or bootstrap-admin credentials on production services.

## Administrator API

All admin routes must enforce administrator authorization. Use a secure, HTTP-only session cookie; the frontend sends cookies with requests and does not store credentials or tokens in browser storage.

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/admin/settings/profile` | Return the signed-in administrator's own profile; no password data is returned. |
| `PUT` | `/api/admin/settings/profile` | Update the signed-in administrator's first name and, optionally, username. |
| `GET` / `PUT` | `/api/admin/profile` | Read or update the signed-in administrator's name, email, and phone. |
| `POST` | `/api/admin/avatar` | Save the signed-in administrator's JPG, PNG, or WEBP profile photo (maximum 2 MB). |
| `PUT` | `/api/admin/password` | Verify the current password, hash the new password, and rotate the signed-in session. `/api/auth/admin/password` remains available for compatibility. |
| `GET` | `/api/settings/logo` | Publicly return the configured site-logo path, or `null` to use the default graduation-cap logo. |
| `POST` / `DELETE` | `/api/admin/logo` | Upload an administrator-selected logo or reset the site to its default logo. Uploads are verified by file signature and limited to JPG, PNG, or WEBP up to 2 MB. |
| `PUT` | `/api/admin/settings/username` | Change the signed-in administrator's username after current-password verification; usernames are 3–30 characters, case-insensitively unique, and may contain only letters, numbers, dots, and underscores. |
| `PUT` | `/api/auth/admin/password` | Verify the current password, bcrypt-hash the new password, and rotate the signed-in session while invalidating other admin sessions. |
| `GET` | `/api/admin/users/summary` | Return database-derived total users, students, active users, and inactive users. |
| `GET` | `/api/admin/users` | Return a searchable, filterable, sortable, paginated list of administrator and student accounts. |
| `GET` | `/api/admin/users/:role/:id` | Return one administrator or student account without password data. |
| `PATCH` | `/api/admin/users/:role/:id/status` | Activate or deactivate an account; the initial administrator cannot be deactivated. |
| `POST` | `/api/admin/users/:role/:id/password-reset` | Set a bcrypt-hashed temporary password and revoke the user's existing sessions. |
| `DELETE` | `/api/admin/users/:role/:id` | Delete a selected account when supported; the initial administrator cannot be deleted. |
| `GET` | `/api/admin/departments` | Return every department, active or inactive, with timestamps and database-derived `studentCount`. |
| `POST` | `/api/admin/departments` | Create a unique department with `{ "name": "...", "isActive": true }`; status defaults to active. |
| `PUT` | `/api/admin/departments/:id` | Update the department name and optionally its status; duplicate names are rejected case-insensitively. |
| `PATCH` | `/api/admin/departments/:id/status` | Activate or deactivate a department with `{ "isActive": true }` or `{ "isActive": false }`. |
| `DELETE` | `/api/admin/departments/:id` | Delete only if no student references it; returns `409` and recommends deactivation otherwise. Foreign keys remain restrictive. |
| `GET` | `/api/admin/dashboard/statistics` | Return actual aggregates including `totalDepartments`, `activeDepartments`, and `inactiveDepartments`; rate is 0-100 percent and `newStudents` counts registrations in the backend's active reporting period. |
| `GET` | `/api/admin/dashboard/analytics` | Return every department (including zero-student departments), department and region student counts, the eight most recent registrations, and monthly registration counts for the past 12 months. |
| `GET` | `/api/admin/locations/regions` | Return actual regions as an array or `{ "items": [...] }`; each item has `id` and `name`. |
| `GET` | `/api/admin/locations/zones?regionId=...` | Return zones belonging to the selected region. |
| `GET` | `/api/admin/locations/woredas?zoneId=...` | Return woredas belonging to the selected zone. |
| `GET` | `/api/admin/students?page=1&pageSize=5&search=...&departmentId=...&sortBy=registrationDate&sortOrder=desc` | Return `{ "items": [...], "total": 0 }` after server-side name/phone search and department filtering, before pagination. `sortBy` supports registration date, first name, last name, phone, department, and status. Student fields include `id`, `firstName`, `lastName`, `phoneNumber`, `departmentId`, `department.name`, region/zone/woreda IDs and names, `registrationDate`, and `registrationStatus`. |
| `GET` | `/api/admin/students/:id` | Return the selected database-backed student record, including registration date and location details, without password data. |
| `POST` | `/api/admin/students` | Existing protected administrator creation endpoint retained for compatibility. The user-facing registration form uses `/api/auth/register`; no administrator registration UI is exposed. |
| `PUT` | `/api/admin/students/:id` | Validate and update the seven student fields (and optionally `registrationStatus`, which is editable in the admin record modal); return the updated record. |
| `DELETE` | `/api/admin/students/:id` | Delete the selected student record and return a success response. |

The admin API must validate that each zone belongs to its selected region and each woreda belongs to its selected zone. Search/filter must happen before pagination. Word and report downloads fetch every page of actual student records for the selected department; they are not limited to the visible table page. Configure CORS to allow the frontend origin with credentials and protect cookie-authenticated mutations against CSRF.

## Student API

The backend must provide these authenticated endpoints. Authentication should use a secure, HTTP-only session cookie; the frontend sends cookies with requests and does not store passwords or tokens in browser storage.

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/students/me` | Return the complete signed-in student's own record, excluding password data. The student ID is derived only from the session. |

Student profile reads and updates identify the record from the authenticated session's account ID; never accept a student or registration ID from the client. Students can update permitted profile fields and their password, but cannot change their year level; year-level changes must be made by an administrator after checking an authoritative academic record. Other student-record access remains limited to the signed-in student's own record. The student dashboard shows this one record and no system-wide student counts. New accounts use the public shared registration endpoint described below. Gender is sent as `M` or `F` and displayed as Male or Female. Preserve legacy student records and do not delete or merge data automatically.

## Shared login and registration

The public application provides exactly one login page (`/login`) and one student registration form (`/register`). The login page has a single `Username or First Name` identifier field and password input. Login accepts `{ "identifier": "...", "password": "..." }`: the trimmed identifier must be 1–100 characters and the password must be 1–128 characters. Login does not apply new-password strength rules, so existing shorter passwords remain valid. Unknown login fields are ignored. The server checks administrator usernames case-insensitively and student first names against stored bcrypt hashes, derives the role from the matching database record, and returns a role-specific identity with `redirectTo`. The browser does not submit a role. A successful login redirects to `/admin/dashboard` or `/student/dashboard`; both dashboards and their APIs enforce role authorization.

| Method | Path | Purpose |
|---|---|---|
| `POST` | `/api/auth/login` | Shared role-derived login; creates the existing secure session, returns the role and dashboard redirect target, and returns a generic `401` on credential failure. Malformed input returns `400` with field-level `errors`. |
| `GET` | `/api/auth/me` | Return the identity associated with the active server-side session, or `401` JSON when signed out. |
| `POST` | `/api/auth/logout` | Invalidate the current shared session. |
| `POST` | `/api/auth/register` | Public student-only registration. Accepts first, middle, and last names, phone number, gender (`M` or `F`), a required `yearLevel` from Remedial, 12th Grade, 1st Year, 2nd Year, 3rd Year, 4th Year, or 5th Year, a department ID, typed region/zone/woreda names, and a password of at least 8 characters and at most 72 UTF-8 bytes. It case-insensitively reuses matching location records or creates missing records within the entered parent hierarchy in the same transaction, checks phone uniqueness, stores a bcrypt hash, rejects extra fields such as `role`, and does not create a login session. |
| `GET` | `/api/locations/regions` | Return database-backed public registration regions. |
| `GET` | `/api/locations/zones?regionId=...` | Return zones belonging to the selected region. |
| `GET` | `/api/locations/woredas?zoneId=...` | Return woredas belonging to the selected zone. |

Region, zone, and woreda are text inputs on the public form. Matching is case-insensitive, and zone and woreda records are scoped to their entered parent. Missing location names are added only when student registration succeeds; names are user-submitted and are not independently verified. Successful registration sends the user to `/login`; it does not automatically sign them in. The old `/admin` dashboard URL redirects to `/admin/dashboard`, while `/admin/login`, `/student`, and `/student/login` redirect to `/login`; old registration URLs redirect to `/register`.

New-password creation and administrator or student password changes require at least 8 characters and no more than 72 UTF-8 bytes; login accepts existing passwords independently of these new-password limits. The frontend does not persist password values in browser storage or React state. The backend hashes passwords and excludes passwords and hashes from all responses/logs. For first-name login, find all exact first-name matches and verify the submitted password against each candidate's hash; create a session only if exactly one candidate matches. Return the same generic `401` for no match or an ambiguous match. Never select an arbitrary first-name match. Student account changes are managed by an administrator.

For cross-origin deployments, configure the API's CORS allowlist and credential support for the frontend origin. Student record access must be limited to the authenticated student's own information. The student dashboard must not expose system-wide student counts.

## Additional routes

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/health` | Check API availability and a live database query. |
| `GET` | `/api/system/status` | Return API health (`status: "ok"`) and the current system availability state. |
| `GET` | `/api/departments` | Return active database departments for public selection. |
| `POST` | `/api/contact/messages` | Validate and store a public contact message, then attempt email delivery; limited to five submissions per IP per 15 minutes. Returns whether email delivery succeeded; stored messages remain available in the database even if delivery fails. |
| `POST` | `/api/admin/locations/regions` | Add a region; admin session required. |
| `POST` | `/api/admin/locations/zones` | Add a zone with its `regionId`; admin session required. |
| `POST` | `/api/admin/locations/woredas` | Add a woreda with its `zoneId`; admin session required. |

Database foreign keys enforce region → zone → woreda consistency and prevent deleting reference records that are in use. Student registration and profile updates resolve text location names to records within the entered parent hierarchy. Audit entries exclude passwords and phone/email values.

The site includes a default graduation-cap logo that administrators can replace from the account menu. Public registration can create user-submitted location records; administrators can add or maintain reference data through the admin-only endpoints.

## Tests and verification

- `npm run lint` checks the JavaScript and JSX source, tests, and build configuration with ESLint.
- `npm test` runs the existing frontend tests, backend validation/security tests, and an opt-in real-PostgreSQL integration workflow.
- The integration workflow requires a dedicated test database URL (`TEST_DATABASE_URL`), a provisioned test admin username/password, and test session secret (`TEST_SESSION_SECRET`); `TEST_DATABASE_NAME` can optionally override the expected database name. It verifies all migrations, the exact 18 unique active departments, admin-only department CRUD, case-insensitive duplicate rejection, safe deletion, student relationship preservation after renaming, active-department visibility to registration, inactive-department exclusion, contact message storage and admin-only review, authenticated student search/filter/sort/pagination and detail fields, unified admin/student authentication and role redirects, public student registration and duplicate phone rejection, administrator profile access, password verification and session rotation, role authorization, and database-backed dashboard analytics. It creates uniquely named temporary rows and removes only those rows in `finally`; run it against a disposable test database/branch, not production.
- `npm run build` builds the existing React frontend. `npm run start` starts the API. `GET /api/health` reports a database connection only after a real `SELECT 1`.
- Use a disposable test database/branch for integration writes. Do not use production for test data or bootstrap an administrator without approved credentials.
