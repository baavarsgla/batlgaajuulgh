# VERIFY.MN dashboard

Next.js 16 frontend + backend-for-frontend application for Mongolia-only
Mobile-Originated SMS phone verification.

## Setup

1. Copy `.env.example` to `.env.local`.
2. Put a fresh verify.mn API key in `VERIFY_MN_API_KEY`.
3. Leave `VERIFY_MN_CALLBACK_URL` empty to use polling only. For callbacks,
   set it to the public HTTPS URL ending in `/api/verify/callback`.
4. Keep the Firebase web configuration from `.env.example`, or replace it
   with another Firebase Realtime Database project.
5. Keep Email/Password enabled in Firebase Authentication. Without Admin
   credentials, the server signs in with `FIREBASE_SERVER_AUTH_EMAIL` and
   `FIREBASE_SERVER_AUTH_PASSWORD`.
6. For production, prefer `FIREBASE_CLIENT_EMAIL` and
   `FIREBASE_PRIVATE_KEY` from a Firebase service account.
7. Run `npm run dev`.

Users can register from the login screen. Each account has its own sessions,
verification history, and dashboard totals.

Legacy demo login:

- Username: `20030330`
- Password: configured by `APP_LOGIN_PASSWORD`

## Commands

```bash
npm run dev
npm run lint
npm test
npm run build
```

## Structure

- `components/` — login, dashboard, work, and history UI.
- `lib/verify-mn.ts` — verify.mn HTTP client and exported `verifyPhone()`.
- `lib/firebase.ts` — authenticated Firebase Realtime Database connection.
- `lib/verification-store.ts` — user/order-to-session linkage.
- `app/api/verify/` — start, polling, callback, and history routes.
- `app/api/auth/` — Firebase-backed cookie authentication routes.

User accounts are stored under `users/`, verification records under `records/`,
and hashed login sessions under `authSessions/`. Passwords are stored as salted
scrypt hashes. Without Admin credentials, the server uses a dedicated Firebase
Authentication account and authenticated REST requests. New data is never
written to a local database.

For production, configure `FIREBASE_CLIENT_EMAIL` and
`FIREBASE_PRIVATE_KEY` from a Firebase service account. The app then switches
to Firebase Admin automatically. Existing `.data/local-database.json` data is
migrated once to Realtime Database and retained as a timestamped backup.

`database.rules.json` restricts database access to the default server Auth
email and defines indexes required by the REST history queries. If
`FIREBASE_SERVER_AUTH_EMAIL` is changed, update that email in the rules before
deploying them with:

```bash
firebase deploy --only database --project mungu-e7469
```
