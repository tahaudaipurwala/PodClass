# Phase 12, task 6: sign-in (accounts, sessions, the gate)

## 1. Concept
Anyone who can reach a PodClass server can spend your AI quota. Sign-in puts a door in front of it: accounts with hashed passwords, a session cookie, and a guard in the gateway that refuses requests without a valid session.

## 2. Architecture
`util/crypto` (OpenSSL: PBKDF2, CSPRNG, SHA-256, constant-time compare) <- `AuthService` (rules, lockout) <- `IAuthRepository` (SQLite, schema v10: `users`, `auth_sessions`) <- `auth_routes` + `make_auth_guard` -> `GatewayOptions.guard`. Web: `LoginPage`, gate in `App`.

## 3. Workflow
Register (invite code, or none for the very first account) or log in -> server makes a 256-bit random token, stores only its SHA-256, sends it in an `HttpOnly; SameSite=Lax` cookie (14 days) -> each request: guard hashes the cookie token and looks it up -> valid: handler runs; otherwise 401. Logout deletes the session row and clears the cookie.

## 4. Technology
PBKDF2-HMAC-SHA256, 600,000 rounds, 16-byte random salt per account (OWASP's 2023 figure for this function). Argon2id would be preferable, but it is not an existing dependency; PBKDF2 comes with OpenSSL, which is already linked. Cookie rather than a header because audio tags and event streams cannot send headers.

## 5. Files
`util/crypto.*`, `storage/auth_repository.hpp` + additions in `sqlite_lesson_repository.*`, `services/auth_service.*`, `api/auth_routes.*`, gateway `guard`, settings `PODCLASS_AUTH`/`PODCLASS_INVITE_CODE`/`PODCLASS_COOKIE_SECURE`, `ErrorCode::Unauthorized` (401), web `LoginPage.tsx`, `App.tsx`, client; tests `auth_test.cpp`.

## 6-7. Important code
- Login does the same hashing work for unknown usernames, so response time does not reveal which names exist; wrong password and unknown user return the identical error.
- Five failures lock a name for 5 minutes, for real and made-up names alike; the lockout map is capped so a flood of fake names cannot grow memory.
- A stolen database gives password hashes and session *hashes*; the clear token exists only in the browser cookie.
- CSRF: `SameSite=Lax` plus the existing rule that every body must be JSON (a cross-site form cannot send it).

## 8. Run
`.env`: `PODCLASS_AUTH=required`, `PODCLASS_INVITE_CODE=...`. Open the site: sign-in page. First account: no invite needed.

## 9. Expected output
Live check against the real server: no cookie -> 401 on `/lessons`, 200 on `/health`; wrong invite -> 401; register -> 200 + `HttpOnly` cookie; with cookie -> 200; `/auth/me` names the user; after logout -> 401. Registration took 1.1 s in the sanitizer build (600,000 rounds).

## 10. Debug
- Locked out: wait 5 minutes (the lock is in memory; a restart clears it).
- Cookie not kept over plain http with `PODCLASS_COOKIE_SECURE=1`: set it only when serving HTTPS.
- Forgot the only account's password: no reset flow exists; delete the row from `users` in the database file, then register again.

## 11. Test
15 new backend tests (PBKDF2 matches the RFC 7914 vector prefix; SHA-256 known answer; first-account rule; invite; username/password rules; case-insensitive unique names; expiry and logout; only token hash stored; identical errors; lockout and recovery; no clear-text password; gateway: gate closed/open, cookie flags, forged cookie, off mode unchanged, bad login). 5 new web tests. Totals: 612 backend unit, 26 integration, 338 web, 57 browser.

## 12. Next
Per-user data: an owner column on lessons, podcasts, sessions and review cards, filtered in every list, get and delete.

## 13. Git
Commit on `main`.

## Honest limits
- **Shared library**: all signed-in people see the same lessons, podcasts, cards and sessions. This is access control, not multi-tenancy.
- No password reset, no email verification, no two-factor, no "sign out everywhere", no account deletion screen.
- The Android and iOS apps cannot sign in (cross-origin cookie), so use them only with sign-in off.
- The failed-login counter is in memory and per username, not per IP; the gateway's per-IP rate limit is the only other brake.
- Not reviewed by a security professional. PBKDF2 is acceptable, not the best choice.
- Not tested behind a real HTTPS proxy.
