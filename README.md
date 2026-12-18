# Angular Firebase Playground

A playground for **BugTracker**, a role-based bug tracking workspace. It is a place to try Angular with Firebase Auth and Firestore: sign-in, roles, bug reports, test cases, and an admin user screen.

Design reference: [design/LLM_CONTEXT.md](design/LLM_CONTEXT.md) explains how to use the local Figma extraction. See [design/README.md](design/README.md) for screen specs, assets, previews, and regeneration instructions.

See [ARCHITECTURE.md](ARCHITECTURE.md) for the current source layout and data-access, state, and UI boundaries.

## What it is for

- Sign in with email and password or Google, register, and reset a password.
- See a home screen that changes by role: admin, project manager, developer, QA tester, or reporter.
- File, list, view, and edit bugs stored in Firestore.
- Manage the shared test-case suite as an active QA tester or administrator.
- Let admins view and update users and roles.
- Switch between light and dark theme.

## Technologies

- **Angular 22** — standalone components, signals, OnPush change detection, Angular Router
- **Angular Material** and **Angular CDK**
- **TypeScript 6** and **RxJS**
- **Firebase 13** — Authentication and Cloud Firestore (`users`, `bugs`)
- **pnpm 10** via Corepack, **Node.js 22.22.3** (see `.nvmrc`)
- **Karma** and **Jasmine** for unit tests

## Prerequisites

Use the Node.js version in [`.nvmrc`](.nvmrc). This repo uses [pnpm](https://pnpm.io/) via [Corepack](https://nodejs.org/api/corepack.html):

```bash
corepack enable
pnpm install
```

You need a Firebase project with Authentication (email/password and Google) and Firestore enabled. The web config lives in `src/app/core/firebase/firebase-config.ts`.

## Development server

```bash
pnpm start
```

Open `http://localhost:4200/`. The app reloads when you change source files.

## Build

```bash
pnpm build
```

Vercel runs `pnpm build` and serves the static files from `dist/angular-firebase-playground/browser`. [vercel.json](vercel.json) falls back to `index.html` for client routes such as `/settings` and `/bug-details/:id`.

## Tests

```bash
pnpm test
```

## Routes

| Path | Who can open it |
|---|---|
| `/` | Everyone |
| `/signin`, `/register`, `/forgot-password` | Everyone |
| `/file-bug`, `/bug-list`, `/bug-details/:id`, `/bug-edit/:id`, `/settings` | Signed-in users |
| `/admin/users` | Admins |
| `/admin/users-table` | Legacy route; redirects to `/admin/users` |
| `/test-cases`, `/test-cases/archive`, `/test-cases-form`, `/test-cases/:id`, `/test-cases-form/:id` | Active QA testers and admins |

## Firestore Security Rules

Test cases are stored in `testCases`. The `testCaseIds` collection reserves IDs across the shared suite, including archives. QA testers can archive and restore their own cases. Admins can archive and restore any case.

Run the local rules tests from the repository root with the Firebase CLI, Java 21+, and Node.js 24.15+ (24.x) or 26+.

```bash
firebase emulators:exec --only firestore --project demo-angular-firebase-playground "pnpm run test:firestore-rules"
```

For releases, review the active rules for the default database in `test-ang-auth`, then deploy from the reviewed commit using an account with rules deployment access.

```bash
firebase login
firebase deploy --only firestore:rules --project test-ang-auth
```

After deployment, compare the published rules in Firebase Console with [firestore.rules](firestore.rules).

## Test-case retention and account deletion

Archives expire 90 days after the latest archive. Restoring clears `purgeAt`. Firestore TTL usually deletes within 24 hours of expiry. [Firestore TTL documentation](https://firebase.google.com/docs/firestore/ttl)

Deploy to a dedicated non-production Firebase project with billing enabled.

```bash
npm ci --prefix functions
firebase deploy --only functions,firestore --project YOUR_STAGING_PROJECT_ID
```

Confirm `testCases.purgeAt` is active. Verify that an expired archive is deleted and a restored case survives. Watch TTL metrics and alert on lifecycle function errors.

Delete a disposable Auth account individually and verify its actor UIDs are cleared while shared content survives. Bulk deletion skips the trigger. Free-text fields can still contain personal information. [Firebase Auth trigger documentation](https://firebase.google.com/docs/functions/auth-events)

Use Firebase CLI 15 with Java 21 or CLI 16 with Java 25 for local checks.

```bash
firebase emulators:exec --only auth,firestore,functions --project demo-angular-firebase-playground "node --test --test-concurrency=1 tests/firestore.rules.test.mjs tests/test-case-lifecycle.test.cjs"
```
