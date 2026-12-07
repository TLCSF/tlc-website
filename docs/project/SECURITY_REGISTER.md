# Security register

| Finding | Evidence and disposition |
| --- | --- |
| Next.js Server Actions and optimizer advisories | Patched locally. Resolved optimizer uses Sharp 0.35.5. Hosted confirmation pending. |
| Sanity Studio dependency findings | Distinguish editor input reaching browser sanitization, server dependencies, and local CLI/build tools. Review actual caller settings and patch compatible material paths before publication. |
| Audit-tool advisories | Default attended path uses browser and HTTP checks. Optional Vercel CLI service-log path requires separate dependency review. Avoid processing untrusted archives. |
| Member Search provider logging | Gateway URLs can retain filter values. The deferred POST-only RPC removes them from URLs. Local diagnostics showed parameter/custom-plan exposure. Hosted controls and coverage remain unverified. Review at Assignment 15. |
| Local simulation isolation | Keep synthetic-only guards, per-request authorization, RLS, immutable snapshots, append-only events, private caching and fail-closed audit behavior. Hosted migrations and activation are prohibited. |
| Acceptance evidence | Report passed, failed, skipped and blocked separately. Physical devices and authenticated service logs require separate verification where evidence is unavailable. |
| Public JSON-LD HTML boundary | CMS title and excerpt reach the shared JSON-LD renderer. Applied Next.js's recommended HTML delimiter escape and verified JSON round-trips. Fix is local. [Next.js guidance](https://nextjs.org/docs/app/guides/json-ld) |
