# Project operating manual

The Living Church San Francisco maintains TLCSF/tlc-website with Next.js App Router, Vercel, Sanity, Supabase Auth and the existing Smartwaiver workflow. The existing repository README and staging audit README describe component setup and the attended workflow.

Continue independent local development on `codex/assignment13-delivery` in `tlc-website-assignment13`. Review exact diffs, check for secrets and generated files, test, and commit focused changes separately. Reuse the native loopback Supabase harness and synthetic fixtures. Use an independent implementation, security or QA review where available. Keep project evidence sanitized.

Hosted staging releases are conditional. Follow the release checklist and preserve permanent Vercel protections. Production deployment, merge to main, hosted database writes or migrations, hosted infrastructure or logging changes, new persistent credentials, changes to access privileges, live integrations, major framework upgrades and risk acceptance require explicit owner approval. Credential entry and codes stay with the owner. Escalate material issues and consolidate genuine blockers.
