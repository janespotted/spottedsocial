# Quick approvals

`/approve` is a standalone mobile webpage for existing Spotted launch administrators. The Vite multi-page entry isolates it from the main app router. Add it to a phone's Home Screen for direct access.

Authentication uses the existing Supabase client. Email magic-link sign-in is the default for the current admin account; phone OTP is available for admins with verified phone accounts. The exact HTTPS `/approve` return URL must be on the Supabase redirect allowlist. Home Screen shortcuts open in the browser so the email-link session is retained. Every `quick_approvals` call checks the server-owned `launch_operators.wave_admin` flag; the UI never grants roles. The private implementation has an empty search path and the public wrapper runs with invoker privileges. Anonymous calls cannot execute either function.

Approvals create or reuse an open Quick approvals wave, serialize with the existing launch settings lock, preserve nomination attribution, and record an audit event. Retry is idempotent. Revoked invitations remain blocked. No SMS, nomination exemptions, or capture exemptions are added.

Validation:

```sh
npx tsc -p tsconfig.approve.json
node tests/quick-approvals.database.mjs
npm run build
```

The database test runs in isolated PGlite with synthetic data and no credentials. An existing external runtime can be selected with `PGLITE_MODULE=/absolute/path/to/pglite/dist/index.js`.

Deploy the migration before the web entry. Production migration history is version 20261208023808. UI testing uses a separate local-only client fixture, never real approvals. Mobile browser checks cover 375 × 667, long names, approval, retry, search, sign-out, and OTP entry; actual device keyboard and Home Screen installation still require an iPhone.
