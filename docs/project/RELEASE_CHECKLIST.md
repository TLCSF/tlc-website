# Protected staging release checklist

1. Confirm the reviewed SHA, clean worktree, exact remote staging and main baselines and a fast-forward to staging.
2. Record the current protected deployment and rollback ID. Verify Vercel Authentication on all staging deployments, assigned aliases and existing ignored-build restrictions.
3. Verify isolated Vercel environment bindings, private Sanity dataset and server-only Viewer secret, staging Supabase, and menu review flag off. Confirm no prototype migrations, hosted writer credentials, transactional activation or catalog publishing activation.
4. Close material dependency findings. Run lint, type checking, clean build, test suites and relevant native integration. Review the audit-tool dependency path before running it.
5. Publish only to staging. Build the exact commit without previous build cache in the Production environment of `tlc-website-preview`. Use the authorized one-time ignored-build override only if required.
6. Verify deployment ID, SHA, Ready status, authenticated aliases, runtime bindings, unchanged production and logs. Run the accepted attended browser audit with synthetic identities and preserve sanitized assertion counts.
7. Stop on material regression and restore the accepted protected staging application deployment when necessary. Verify the restored identity and protections. Document the decision and results in project status.
