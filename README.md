# Mekdela Amba Campus Gubae (መቅደላ አምባ ግቢ ጉባኤ) Student Registration System

This project contains the Mekdela Amba Campus Gubae public website (`/`, `/about`, and `/contact`), a shared login page at `/login`, a single student registration form at `/register`, role-based dashboards at `/admin/dashboard` and `/student/dashboard`, and a Node.js/Express API backed by PostgreSQL. Student and location records are loaded from the database. Migration `002_department_management.sql` provisions the approved 18 unique department names.

## Run locally

1. Copy `.env.example` to `.env` and set the backend and database values described below.
2. Install dependencies with `npm install`.
3. Start the API with `npm run dev:api` and the frontend with `npm run dev` in separate terminals. The public homepage opens at `/`; use `/login` for both account roles and `/register` for student account creation. Legacy `/admin`, `/student`, and `/student/login` URLs redirect to the current routes.

## Backend and Neon setup

- The dedicated Neon project is `mekdela-student-registration`, with database `student_registration` on its `production` branch. Keep `smart-erp-database` and `eventhub-postgresql-test` separate.
- Set `DATABASE_URL` to the Neon pooled connection URL for runtime and `DIRECT_URL` to the direct connection URL for migrations. Both URLs must use TLS (`sslmode=require`); the API validates the Neon pooled runtime endpoint and verifies TLS certificates. Never put either URL in frontend variables.
- Keep any local Vite proxy target in `.env.development` as `VITE_API_BASE_URL`; do not put a localhost API URL in the generic `.env`, which is also loaded for production builds.
- Set `SESSION_SECRET` to at least 32 random bytes using a local password/secret manager. Set `PORT` (default `5000`), and in production set `NODE_ENV=production` plus `CORS_ORIGINS` to the exact frontend origin(s). Development allows HTTP loopback origins on Vite's selected port; production remains restricted to the explicit allowlist. Production cookies are `Secure`, `HttpOnly`, and `SameSite=None` for credentialed cross-origin frontend/API requests; browser mutations reject untrusted origins.
- `MIGRATION_DATABASE_NAME` must remain `student_registration`. `npm run db:migrate` uses `DIRECT_URL`, checks the actual database name and read/write status, applies only unapplied numbered migrations, and records them in `schema_migrations`. Do not point it at another project.
- To provision the first admin, set `INITIAL_ADMIN_USERNAME` and `INITIAL_ADMIN_PASSWORD` locally, then run `npm run admin:create`. It only works while the `admins` table is empty; it is not a public registration route. Remove those bootstrap values afterward. New passwords must contain at least 12 characters and no more than 72 UTF-8 bytes; they are stored as bcrypt hashes.
- Migration `002_department_management.sql` adds the department active status and inserts the 18 approved department names with conflict-safe matching. Registration department choices come from the database; region, zone, and woreda names are entered by users and no sample locations are seeded.
- Migrations `004_user_management.sql` and `005_admin_profile.sql` add account active-status fields and nullable administrator first/last names. These are additive migrations and preserve existing account and student records.
- `GET /api/departments` returns the current active departments for public registration; the registration form refreshes the list on focus, periodically, and when another dashboard tab changes reference data. Administrators can add, rename, activate, deactivate, and safely delete departments. A department with linked students cannot be deleted and should be deactivated instead.
- Public contact submissions are validated, rate-limited, and stored before email delivery is attempted. Delivery failures do not remove the saved message and are reported in the response. Do not enter sensitive personal information. The administrator inbox page and listing endpoint have been removed.
- For deployment, see [Vercel and Render deployment](#vercel-and-render-deployment). The Render service does not build the frontend.

## Vercel and Render deployment

This repository is a single npm package, not an npm workspaces monorepo. Deploy the same repository root as two services:

- **Render API:** Root Directory `.`; Build Command `npm ci --omit=dev`; Start Command `npm start`. The root `render.yaml` contains this configuration and uses `/api/health` as its health check. It does not run Vite or build the frontend.
- **Vercel frontend:** Use the repository root, build with `npm ci && npm run build`, and publish `dist`. `vercel.json` forwards `/api/*` to the Render API and serves the SPA fallback from `/index.html`.
- Set Vercel's `VITE_API_URL` environment variable to the actual HTTPS Render service origin (for example `https://<your-render-service>.onrender.com`) or that origin followed by `/api`. Production builds fail when this variable is missing, malformed, non-HTTPS, loopback, or has an unsupported path. Never use a placeholder in the deployed Vercel environment.
- Render requires `DATABASE_URL`, `SESSION_SECRET`, `NODE_ENV=production`, `DB_DIALECT=postgres`, and `CORS_ORIGINS=https://mekdela-amba-gubae.vercel.app`. Render supplies `PORT`; the API listens on `0.0.0.0`. The allowlisted origin is credentialed, and production session cookies remain `Secure`, `HttpOnly`, and `SameSite=None`; mutation origin checks remain enabled.
- SMTP settings are optional and only needed for contact email delivery. `DIRECT_URL` and `MIGRATION_DATABASE_NAME` are for separately approved migration runs; they are not needed to start the Render API. Do not configure test or bootstrap-admin credentials on production services.

## Administrator API

All admin routes must enforce administrator authorization. Use a secure, HTTP-only session cookie; the frontend sends cookies with requests and does not store credentials or tokens in browser storage.

| Method | Path | Purpose |
|---|---|---|
| `POST` | `/api/auth/admin/login` | Legacy administrator login endpoint retained for compatibility; the user-facing application uses `/api/auth/login`. |
| `GET` | `/api/auth/admin/me` | Return the authenticated administrator identity, including username, supported profile names, role, and active status. |
| `POST` | `/api/auth/admin/logout` | Invalidate the admin session. |
| `GET` | `/api/admin/settings/profile` | Return the signed-in administrator's own profile; no password data is returned. |
| `PUT` | `/api/admin/settings/profile` | Update the signed-in administrator's first name and, optionally, username. |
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
| `POST` | `/api/auth/student/login` | Legacy student login endpoint retained for compatibility; the user-facing application uses `/api/auth/login`. |
| `GET` | `/api/auth/student/me` | Return the authenticated student account. |
| `POST` | `/api/auth/student/logout` | Invalidate the student session. |
| `PUT` | `/api/auth/student/account` | Update the signed-in student's account username from `{ "username": "..." }`; derive the account ID from the authenticated session, not a client-supplied ID. |
| `PUT` | `/api/auth/student/password` | Verify `{ "currentPassword": "...", "newPassword": "..." }`, enforce the backend password policy, and change only the signed-in student's password. |
| `GET` | `/api/student/departments` | Return active departments and the signed-in student's current inactive department, if any, so existing records remain editable. |
| `GET` | `/api/student/locations/regions` | Return actual regions as an array or `{ "items": [...] }`. Each item has `id` and `name`. |
| `GET` | `/api/student/locations/zones?regionId=...` | Return zones belonging to the requested region. |
| `GET` | `/api/student/locations/woredas?zoneId=...` | Return woredas belonging to the requested zone. |
| `GET` | `/api/student/profile` | Return `{ "profile": null }` when the signed-in student has not registered; otherwise return their registration profile and `registrationDate` (or `registeredAt`). |
| `GET` | `/api/student/dashboard` | Return database-derived `{ "statistics": { "totalStudents": 0, "registeredStudents": 0, "pendingStudents": 0 } }`. |
| `PUT` | `/api/student/profile` | Update only the existing profile belonging to the authenticated student and return `{ "profile": ... }`; return `404` if no own registration exists. |

Students can view and update only their own existing registration. Student profile reads and updates must identify the record from the authenticated session's account ID; never accept a student or registration ID from the client, and return only that student's record. The student dashboard API does not expose student-list, create-registration, or delete-registration operations; new accounts use the public shared registration endpoint described below. Profile update bodies contain exactly `phoneNumber`, `departmentId`, `regionName`, `zoneName`, and `woredaName`; names and age/year level are not editable through this endpoint. The server validates required fields, phone numbers, and department/location relationships, rejects updates when no own registration exists, and returns meaningful error messages/status codes (including `401` for expired sessions and `409` when the phone number conflicts with another student). Check phone uniqueness while excluding the current student's existing record; preserve legacy student records and do not delete or merge data automatically. Do not use destructive migrations to add location relationships.

## Shared login and registration

The public application provides exactly one login page (`/login`) and one student registration form (`/register`). Login accepts `{ "identifier": "...", "password": "..." }`; the server checks existing administrator usernames and student first names against stored password hashes, derives the role from the matching database record, and returns a role-specific identity. The browser does not submit a role. A successful login redirects to `/admin/dashboard` or `/student/dashboard`; both dashboards and their APIs still enforce server-side role authorization.

| Method | Path | Purpose |
|---|---|---|
| `POST` | `/api/auth/login` | Shared role-derived login; creates the existing secure session only for one unambiguous credential match. |
| `GET` | `/api/auth/me` | Return the identity associated with the active server-side session, or `{ "user": null }` when signed out. |
| `POST` | `/api/auth/logout` | Invalidate the current shared session. |
| `POST` | `/api/auth/register` | Public student-only registration. Accepts first name, last name, phone number, age, year level, department ID (nullable for Remedial and 12th Grade), typed region/zone/woreda names, and a password of at least 12 characters and at most 72 UTF-8 bytes. It case-insensitively reuses matching location records or creates missing records within the entered parent hierarchy in the same transaction, checks phone uniqueness, stores a bcrypt hash, rejects extra fields such as `role`, and does not create a login session. |
| `GET` | `/api/locations/regions` | Return database-backed public registration regions. |
| `GET` | `/api/locations/zones?regionId=...` | Return zones belonging to the selected region. |
| `GET` | `/api/locations/woredas?zoneId=...` | Return woredas belonging to the selected zone. |

Region, zone, and woreda are text inputs on the public form. Matching is case-insensitive, and zone and woreda records are scoped to their entered parent. Missing location names are added only when student registration succeeds; names are user-submitted and are not independently verified. Successful registration sends the user to `/login`; it does not automatically sign them in. The old `/admin` dashboard URL redirects to `/admin/dashboard`, while old login and registration URLs redirect to `/login` and `/register`.

New-password creation and password changes require at least 12 characters and no more than 72 UTF-8 bytes; login and current-password verification remain compatible with existing passwords. The frontend accepts letters, numbers, and permitted special characters without additional composition rules, submits only `password`, and does not persist password values in browser storage or React state. Password inputs do not truncate over-limit values; overlong values are rejected. The backend must hash passwords and exclude passwords and hashes from all responses/logs. For First Name login, find all exact first-name matches and verify the submitted password against each candidate's hash; create a session only if exactly one candidate matches. Return `401` for no match and `409` for multiple password matches. Never select an arbitrary first-name match. Existing student accounts without passwords need a secure, administrator-authorized password setup/reset process; do not create a public student registration flow.

For cross-origin deployments, configure the API's CORS allowlist and credential support for the frontend origin. All student endpoints must enforce student authorization and must not expose other students' profile data. The dashboard statistics endpoint should return actual aggregate values only. Account and password mutations must derive student identity from the authenticated session, validate on the backend, protect cookie-authenticated requests against CSRF, and never return password hashes or secrets.

## Additional routes

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/health` | Check API availability and a live database query. |
| `GET` | `/api/departments` | Return active database departments for public selection. |
| `POST` | `/api/contact/messages` | Validate and store a public contact message, then attempt email delivery; limited to five submissions per IP per 15 minutes. Returns whether email delivery succeeded; stored messages remain available in the database even if delivery fails. |
| `POST` | `/api/admin/locations/regions` | Add a region; admin session required. |
| `POST` | `/api/admin/locations/zones` | Add a zone with its `regionId`; admin session required. |
| `POST` | `/api/admin/locations/woredas` | Add a woreda with its `zoneId`; admin session required. |

Database foreign keys enforce region → zone → woreda consistency and prevent deleting reference records that are in use. Student registration and profile updates resolve text location names to records within the entered parent hierarchy. Audit entries exclude passwords and phone/email values.

The project does not include an official university logo asset or a preloaded location dataset. Public registration can create user-submitted location records; administrators can add or maintain reference data through the admin-only endpoints.

## Tests and verification

- `npm test` runs the existing frontend tests, backend validation/security tests, and an opt-in real-PostgreSQL integration workflow.
- The integration workflow requires a dedicated test database URL (`TEST_DATABASE_URL`), a provisioned test admin username/password, and test session secret (`TEST_SESSION_SECRET`); `TEST_DATABASE_NAME` can optionally override the expected database name. It verifies all migrations, the exact 18 unique active departments, admin-only department CRUD, case-insensitive duplicate rejection, safe deletion, student relationship preservation after renaming, active-department visibility to registration, inactive-department exclusion, contact message storage and admin-only review, authenticated student search/filter/sort/pagination and detail fields, unified admin/student authentication and role redirects, public student registration and duplicate phone rejection, administrator profile access/update, password verification and session rotation, role authorization, and database-backed dashboard analytics. It creates uniquely named temporary rows and removes only those rows in `finally`; run it against a disposable test database/branch, not production.
- `npm run build` builds the existing React frontend. `npm run start` starts the API. `GET /api/health` reports a database connection only after a real `SELECT 1`.
- Use a disposable test database/branch for integration writes. Do not use production for test data or bootstrap an administrator without approved credentials.
