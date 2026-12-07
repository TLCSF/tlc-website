# Project status

## Accepted hosted baseline supplied by the owner

- Production main: `2fdbe677b1e3c78d6e295c1de5be68fd0f5f8675`.
- Staging branch: `191c80595b4fbf957c258f627ea3941848d7c6e2`.
- Protected staging deployment and rollback target: `dpl_EJoMkvnXr6E3N6v4NZjnAS2yoZE9`.
- Staging: Vercel `tlc-website-preview`, Supabase `aqjtkfailcpopclublje`, Sanity `rlq7se1n/staging` (private).
- Reconfirm these values through current provider or Git evidence before publication.

## Verified locally

- Assignment 13 implementation: `471e8d40b75631c39ac71bda8f6cfcdd94c8f2ef`.
- Dependency patch: `f70da424aeb4ee71a96607052aef88c95a2b0377`. Next.js 15.5.29, optimizer Sharp 0.35.5, libvips 8.18.7.
- Dependency patch verification: lint, type check, clean build, 20 application tests, nine audit tests, real loopback optimization, and native Supabase ordering, Staff Operations and delivery regressions passed.
- Preserved Assignment 12A: `e0e671ed64f9eedd0ae8d5eda37937451146c66f` on `codex/security-hardening`. The sibling `assignment12a-verification` archive passed all checks in `SHA256SUMS`.

## Pending

- Finish Studio dependency assessment and close the release security gate.
- Recheck protected staging preconditions, publish the exact reviewed revision, and complete hosted acceptance before Assignment 14.
- Carry physical-device verification and Member Search logging privacy into release readiness.

## Standing operations handoff

- Structured metadata fix: `ec7c2070cfa8fc51142e9f719b702271a634dd29`. CMS text retains its JSON values while HTML delimiters are escaped. Harmless round-trip verification, lint, type checking, production build, 20 application tests and nine audit tests passed.
- Independent Studio review traced DOMPurify to Sanity's CLI manifest worker for schema icons. The worker leaves `SAFE_FOR_TEMPLATES` off. The built embedded Studio and server traces had no DOMPurify references. The inspected archive and Windows process-spawning paths are tooling paths. Avoid the optional Vercel CLI audit lane pending its separate dependency review.
- GitHub main and staging matched the accepted baselines. Vercel showed the expected rollback deployment Ready and current, All Deployments authentication, Node.js 24.x, the live production-only build rule, the three preview skip-all rules, seven staging settings with expected scopes, and no shared bindings. Sanity showed the staging dataset private. Staging Supabase was accessible for metadata inspection.
- Publication is paused at Vercel's authenticator prompt for exact environment value verification. The owner must enter the code privately in Vercel. Continue exact binding verification, schema absence and remaining release checks before pushing. Hosted acceptance, Assignment 14 and Assignment 15 are pending in that order.
