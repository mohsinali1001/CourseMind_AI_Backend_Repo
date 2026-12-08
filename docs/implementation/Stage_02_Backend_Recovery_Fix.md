# Stage 02 – Backend Supabase Password Recovery Integration

## 1. Original Backend Limitation

When Supabase sends its default password recovery email, the redirect URL lands on the frontend with URL-fragment credentials (`#access_token=...&refresh_token=...&expires_in=...&token_type=bearer&type=recovery`). After Stage 01 enabled the frontend to extract `access_token` and submit `{ access_token, password }` to `POST /api/v1/auth/reset-password`, the backend rejected those requests because it only supported `{ token_hash, password }`.

In addition, `authService.resetPassword` only verified credentials through `createAnonClient().auth.verifyOtp({ token_hash, type: 'recovery' })`, and its same-password check only inspected `updateError.message` (`/same_password|same password/i`) rather than also checking `updateError.code === 'same_password'`.

## 2. Existing Authentication Architecture

- **Route**: `POST /api/v1/auth/reset-password` in `src/modules/auth/auth.routes.js`, guarded by `authLimiter` and `validateRequest({ body: resetPasswordSchema })`.
- **Controller**: `authController.resetPassword` in `src/modules/auth/auth.controller.js` forwards `req.validated.body` to `authService.resetPassword` and responds via `sendSuccess(res, result)`.
- **Service**: `authService` in `src/modules/auth/auth.service.js` coordinates Supabase Auth verification, profile checks, and admin password updates.
- **Repository**: `authRepository.findProfileById` in `src/modules/auth/auth.repository.js` loads the user profile from `profiles` to inspect `account_status`.
- **Supabase Clients**: `src/config/supabase.js` configures stateless clients (`autoRefreshToken: false`, `persistSession: false`, `detectSessionInUrl: false`), exporting `supabaseAdmin` (service-role key) and `createAnonClient()` (per-call anonymous client).

## 3. Why Original Validation Rejected Access Tokens

Previously, `resetPasswordSchema` in `src/modules/auth/auth.validation.js` was defined as:

```js
z.object({
    token_hash: z.string().trim().min(1, 'Token hash is required'),
    password: passwordSchema,
}).strict();
```

Because `token_hash` was unconditionally required and `.strict()` disallowed any unrecognized property, `{ access_token, password }` failed Zod validation with `400 VALIDATION_ERROR` on both missing `token_hash` and unrecognized `access_token`.

## 4. Updated Validation Structure

`resetPasswordSchema` in `src/modules/auth/auth.validation.js` now defines optional trimmed `token_hash` and `access_token` fields alongside `passwordSchema`, keeps `.strict()`, and enforces mutual exclusivity via `.superRefine(...)`:

- **Valid `token_hash` payload**: `{ token_hash, password }` (`access_token` absent).
- **Valid `access_token` payload**: `{ access_token, password }` (`token_hash` absent).
- **Rejected cases**:
  - Both `token_hash` and `access_token` missing (`path: ['token_hash']`).
  - Both `token_hash` and `access_token` supplied together (`path: ['access_token']`).
  - Empty or whitespace-only `token_hash` or `access_token`.
  - Missing password or password failing existing rules (8–72 characters, at least one letter, at least one number).
  - Any unexpected properties such as `user_id` or `role` (`.strict()`).

## 5. Token-Hash Verification Implementation

In `src/modules/auth/auth.service.js`, `verifyRecoveryUser({ token_hash, access_token })` preserves backward-compatible OTP verification when `token_hash` is provided:

```js
await anonClient.auth.verifyOtp({ token_hash, type: 'recovery' })
```

Failures or missing `data.user.id` log only non-secret metadata (`method`, `error?.message`, `code`) and throw `UnauthorizedError('Invalid or expired recovery token', ERROR_CODES.INVALID_TOKEN)`.

## 6. Access-Token Verification Implementation

When `access_token` is supplied, `verifyRecoveryUser` creates a fresh stateless anonymous client via `createAnonClient()` and verifies the JWT server-side against Supabase Auth:

```js
await anonClient.auth.getUser(access_token)
```

- The JWT is never decoded locally or trusted without server-side verification.
- The user ID (`verifiedUser.id`) is taken strictly from the verified Supabase `data.user.id` response.
- Request-supplied `user_id` or `userId` values are rejected by validation (`.strict()`) and ignored by `authService.resetPassword`.
- Any verification error (invalid JWT, expired token, Supabase error) or missing `data.user.id` aborts before any profile lookup or password update and throws the generic `401 INVALID_TOKEN` error (unless Supabase explicitly reports `user_banned`).

## 7. Shared Password-Update Logic

After `verifyRecoveryUser` returns the verified `user`, both recovery formats share one downstream path in `authService.resetPassword`:

1. Read `userId = verifiedUser.id`.
2. Query `authRepository.findProfileById(supabaseAdmin, userId)`.
3. Enforce suspended-account rejection.
4. Update the password via `supabaseAdmin.auth.admin.updateUserById(userId, { password })`.
5. Map `weak_password` and `same_password` (checking both `updateError.code === 'same_password'` and message matching) to `ValidationError`, or delegate other errors to `mapAuthError`.
6. Return `{ message: 'Password updated. Please log in with your new password.' }`.

## 8. Suspended-Account Handling

Suspended accounts are blocked in two layers without reaching `updateUserById`:

1. If Supabase Auth returns `error.code === 'user_banned'` (or `'User is banned'`) during verification, `verifyRecoveryUser` throws `ForbiddenError('Your account has been suspended. Please contact an administrator.', ERROR_CODES.ACCOUNT_SUSPENDED)`.
2. Otherwise, `authRepository.findProfileById(supabaseAdmin, userId)` checks `profile.account_status === ACCOUNT_STATUS.SUSPENDED` and throws the same `403 ACCOUNT_SUSPENDED` `ForbiddenError`.

## 9. Security Considerations & Bearer-Token Limitations

### Enforced Controls

- `access_token`, `token_hash`, and `password` are never passed to `logger` calls.
- `SUPABASE_SERVICE_ROLE_KEY` is never exposed in API responses or errors, and JWT/OTP verification uses `createAnonClient()`.
- Failed or missing verification prevents `supabaseAdmin.auth.admin.updateUserById` from ever being called.
- `authLimiter` remains attached to `POST /api/v1/auth/reset-password`.

### Bearer-Token Limitation (`auth.getUser(access_token)`)

`createAnonClient().auth.getUser(access_token)` validates the JWT against Supabase Auth (`GET /auth/v1/user`) and returns the `User` object. In the current Supabase project configuration, `getUser(access_token)` verifies that the token is an authentic, unexpired, unrevoked session JWT for that user — it does **not** expose session Authentication Methods Reference (`amr`) proof showing that the token originated exclusively from a password-recovery email rather than a standard login or refresh session.

**Security implication**: Any valid, active bearer `access_token` belonging to a user could satisfy `getUser(access_token)` at `POST /api/v1/auth/reset-password`. Unlike single-use `verifyOtp`, an access token may also remain valid until its short JWT TTL expires unless invalidated.

No insecure client-side or unverified JWT-decoding workaround was introduced.

## 10. Files Modified / Created

- `src/modules/auth/auth.validation.js` — Refactored `resetPasswordSchema` for mutually exclusive `token_hash` / `access_token`.
- `src/modules/auth/auth.service.js` — Added shared `verifyRecoveryUser`, integrated `getUser(access_token)`, preserved `verifyOtp`, and added `updateError.code === 'same_password'` check.
- `tests/unit/auth.passwordReset.test.js` — Added validation, `token_hash`, `access_token`, and security unit tests.
- `tests/integration/passwordRecovery.test.js` — Added integration cases for invalid `access_token` (`401 INVALID_TOKEN`) and mutually exclusive credentials (`400 VALIDATION_ERROR`).
- `docs/implementation/Stage_02_Backend_Recovery_Fix.md` — This Stage 02 documentation report.

## 11. Tests Executed & Results

1. **Targeted unit tests (`npx vitest run tests/unit/auth.passwordReset.test.js`)**:
   - **37 / 37 passed** (validation, `token_hash` flow, `access_token` flow, security guarantees, startup env logging, `forgotPassword`).
2. **Full unit suite (`npm run test:unit`)**:
   - **21 / 21 test files passed**, **290 / 290 tests passed** (run outside sandbox because `tests/unit/middleware.test.js` binds local `127.0.0.1` ports via `supertest`).
3. **Auth & password-recovery integration suites (`npx vitest run tests/integration/passwordRecovery.test.js tests/integration/auth.test.js`)**:
   - **2 / 2 test files passed**, **43 / 43 tests passed** (12 in `passwordRecovery.test.js`, 31 in `auth.test.js`; requires network access to configured Supabase project).
4. **Full backend test suite (`npm test`)**:
   - **43 / 43 test files passed**, **653 / 653 tests passed** (unit + integration; integration suites require live Supabase & local port binding).
5. **Linting & Syntax / Startup Checks**:
   - No `lint` script is configured in `package.json`.
   - `node --check` passed on `src/server.js`, `src/modules/auth/auth.validation.js`, and `src/modules/auth/auth.service.js`.
   - Live server startup probe (`src/server.js` on port `5099` → `GET /api/v1/health`) returned HTTP `200` (`{ "success": true, "data": { "status": "ok" } }`).

## 12. Remaining Limitations

- Automated tests verify invalid/expired `access_token` behavior live against Supabase and valid `access_token` flows with mocked Supabase responses; **live end-to-end verification using a real Supabase recovery email has not yet been executed** against a running frontend + backend pair.
- As documented in Section 9, `getUser(access_token)` treats `access_token` as a verified user bearer token without recovery-specific `amr` enforcement. Full recovery-only enforcement or single-use guarantees require either custom SMTP with `?token_hash=...&type=recovery` (Format A) or verifying signed JWT `amr` claims / Supabase recovery session policies in a future enhancement.

## 13. Instructions for End-to-End Testing (Frontend + Backend)

1. Start the backend from `CourseMind_AI_Backend_Repo`:
   ```bash
   npm run dev
   ```
   Ensure `.env` sets `CLIENT_URL` and/or `PASSWORD_RESET_REDIRECT_URL` (e.g., `http://localhost:5173/reset-password`) and matches an allowed Redirect URL in Supabase Auth settings.
2. Start the frontend from `frontend`:
   ```bash
   npm run dev
   ```
3. Open `/forgot-password` in the browser, enter a real test user's email, and submit.
4. Open the received Supabase password recovery email and click the reset link (redirecting to `/reset-password#access_token=...&refresh_token=...&type=recovery`).
5. Confirm the reset form renders cleanly (no "Old Reset Link Format" error) and that the address bar hash is cleared immediately.
6. Submit a valid new password (`8+` chars with letter and number).
7. Confirm the backend responds `200` with `{ "message": "Password updated. Please log in with your new password." }`, the frontend shows the success state, and logging in at `/login` succeeds with the new password (and fails with the old password).
8. Optionally verify error handling by reusing an expired link and confirming the expired-link state is shown.
