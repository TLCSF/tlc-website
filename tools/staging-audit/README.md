# TLC staging audit

This isolated npm package does not change Next.js runtime dependencies or deployment configuration. It targets the TLC staging project and the six existing synthetic fixtures. It has no provisioning, demotion, deployment, or environment-change command.

## Run

From the website checkout:

```bash
npm --prefix tools/staging-audit ci
npm --prefix tools/staging-audit test
node tools/staging-audit/audit.mjs --assignment 08
bash tools/staging-audit/attended.sh --assignment 08
```

For subsequent assignments pass `--assignment NN --sha FULL_REVIEWED_STAGING_SHA`. With the Assignment 09 changes deployed, add `--member-usability` to verify readable roles, the pending-member account action, and staff-only navigation on both viewports. The live SHA is deliberately pinned in `core.mjs`. A separately approved production rollout requires reviewing that baseline. The suite uses the existing GitHub CLI session and the locally installed Chrome channel. It checks the GitHub deployment before using any fixture password. The infrastructure-only run has no password prompt.

For the browser lane, enter the shared synthetic fixture password at the hidden Terminal prompt. In the Chrome window use **Continue with Email** with a verified email on your existing Vercel account and enter the Vercel one-time code privately. If offered, an already-linked GitHub login or an existing passkey is also an option. Do not create or link a new account for the audit. Google sign-in may reject a browser controlled by Playwright. The run resumes when the TLC login form is visible. Playwright creates disposable contexts for guest and each fixture, and retains the Vercel gate state only in process memory. No HAR, trace, screenshot, cookie file, or browser storage export is written. The login and logout endpoints create and terminate test sessions. There are no signup, recovery, email, payment, dispatch, or waiver actions. The browser blocks destinations outside the staging host allowlist after the normal interactive Vercel gate. The existing Adobe Typekit stylesheet is also blocked and reported separately, so layout results from this suite use fallback fonts. Unknown destinations fail the network assertion and are reported by hostname only. Separate approved staging SQL or the existing harness are required for fixture changes and revocation.

The browser lane checks desktop and mobile emulation, protected responses, standalone RSC, loaded JavaScript, visible content, user isolation, session persistence, and logout. Asset scanning covers visited routes. Physical-device testing is separate. A browser network allowlist cannot establish the destinations of server-side fetches.

### Regular Chrome fallback

If your existing Vercel account authenticates through Google, run:

```bash
bash tools/staging-audit/attended.sh --assignment 08 --login-mode regular-chrome
```

On macOS with Chrome 144 or later this opens an ordinary, separate Chrome instance with a temporary audit profile and no automated connection. Complete your usual Vercel sign-in there, then leave the staging TLC login tab open. In a second tab **in that temporary instance**, open `chrome://inspect/#remote-debugging`, enable remote debugging, and approve Chrome's incoming connection prompt when shown. Playwright attaches over loopback only after the profile advertises that endpoint.

The audit uses the same temporary context sequentially, checks logout before entering each subsequent fixture, and changes only page viewport and touch emulation for the mobile pass. It never copies or exports cookies. At normal exit or handled interruption it closes the separate Chrome instance and deletes the temporary profile. Do not enable debugging in your everyday Chrome profile. If Chrome does not advertise the endpoint within five minutes, stop and report the failure instead of modifying Chrome security settings or using a bypass. The default email workflow uses the existing fresh Playwright contexts.

## Optional service reads

`--service-reads` enables Vercel configuration and log reads and the Supabase staging log aggregate when existing credentials are available to the process as `TLC_AUDIT_VERCEL_TOKEN` and `TLC_AUDIT_SUPABASE_TOKEN`. Inject through an approved secret manager or a private ephemeral shell session. Leave this flag off if approved credentials are unavailable. The suite does not bootstrap credentials, call login commands, or pull environment values to disk. The Vercel environment endpoint is used for variable metadata only and is never asked to decrypt values. GitHub-derived metadata and direct HTTP protections still run without those credentials.

For one-off reviews, reuse the signed-in dashboards. Official CLI authentication is a separate choice because it can create or cache reusable credentials. Vercel CLI is useful for deployment and build logs. Supabase CLI or Management API can aggregate staging logs. Supabase dashboard SQL remains available for the six-fixture read-only snapshot. Prefer existing OS-managed credentials when authorized. Avoid account-wide tokens just to automate a dashboard check. If an authenticated read is unavailable, record it as blocked.

## Report and interpretation

The command emits one JSON report to stdout. Stderr is reserved for the attended sign-in prompt. Redirect stdout to an approved report path when needed. Reports include the assignment, expected release, deployment, assertion summaries, error counts, unresolved checks, and a readiness recommendation. Failed checks exit 1. Browser failures identify the phase, and the script reports protected bundle markers separately from incomplete bundle coverage. Blocked and skipped coverage appear explicitly and require review. The report omits request bodies, credentials, headers, cookies, and account identifiers. Keep raw tool output out of the report.

## Planned application corrections

- Validate staging project/dataset bindings server-side and fail closed for missing staging configuration. Rehearse with staging DNS, fetch-error and missing-variable cases before changing application behavior.
- Distinguish an empty Sanity result from a query failure or missing credentials. Make staging failures visible with a generic status and a sanitized server-side diagnostic. Verify the public menu regression before proposing any fallback behavior change.
- Reproduce the `process.version` diagnostic with the locked Next.js and Supabase versions. Compare a supported dependency update with a compatible middleware runtime change in a separate branch. Verify cookie refresh, Edge support and the protected-route matrix before deciding.
- The single `UND_ERR_SOCKET` came from the Node.js homepage function and returned HTTP 200. Correlate future repeats with deployment, request ID, upstream hostname and provider logs. Consider short timeouts or a bounded retry only for idempotent reads after the failing upstream is established.
- Update Browserslist data in a small dependency-maintenance change with lockfile review and responsive regression checks.
- Review member account recovery guidance and staff navigation separately. Add clear links and access-denied feedback where appropriate, while retaining server-side role checks. Test keyboard navigation and mobile layouts with synthetic identities.

For a private Sanity staging dataset, add `--sanity-private`. The audit requires authenticated
private ACL metadata, a successful empty anonymous Query, a zero dataset-wide
count, and a successful empty Doc response with a permission omission for every
fixture. Network errors, rate limits, and provider failures fail this check. Supply the existing
staging Viewer token privately via `TLC_AUDIT_SANITY_VIEWER_TOKEN` for read-only
fixture verification. The audit does not persist it or print credential material.
The Sanity CLI session check runs independently and does not establish Viewer access.

For the structured Assignment 10 fixtures, add `--catalog-fixtures` to the
attended audit. This checks the projected prices, images and variants, the
Unavailable label, staff-only Studio access, and private HTML/RSC cache headers.

## Local ordering prototype

The opt-in `prototype` command starts a temporary socket-only PostgreSQL server
and a loopback website with synthetic Supabase Auth and profile responses. It
applies the existing security migrations plus the guarded order migration,
tests RLS and concurrent submissions, and removes the isolated database on
exit. No hosted credentials or endpoints are used. This is a local integration
harness for the Supabase SQL schema. It does not start the full Supabase stack.

Build the application with the normal local build command. Install or locate
PostgreSQL server binaries and `psql` outside the application dependencies,
then run from the website checkout:

```bash
TLC_PROTOTYPE_PG_BIN=/absolute/path/to/postgresql/bin \
TLC_PROTOTYPE_PSQL=/absolute/path/to/psql \
npm --prefix tools/staging-audit run prototype
```

Pass `-- --database-only` for migration, SQL authorization, rollback and
concurrency checks without a website build. The browser lane uses installed
Chrome and writes PNGs under `/tmp/tlc-a11-screenshots`. Set
`TLC_PROTOTYPE_ARTIFACTS` to another `/tmp/tlc-a11-*` directory if needed. The
default hosted audit remains read-only and does not run the prototype.

For a separately approved hosted deployment that includes the ordering code,
add `--prototype-disabled` to the read-only staging audit. Use it alongside
`--sanity-private --catalog-fixtures --member-usability`. The audit checks the
exact deployed Git source for the Vercel and local database guards and Studio
publication gates. Signed-out and attended browser checks use only GET requests
against the prototype routes, inspect HTML and RSC payloads, and reject
unexpected availability. The audit never calls the prototype submission action
or writes an order. The established synthetic login/logout behavior is unchanged.
