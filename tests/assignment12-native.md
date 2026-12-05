# Assignment 12 native staff operations verification

In the isolated website checkout, run a production build with Node 22. Use the
official Darwin arm64 binaries and pinned lock retained from Assignment 11.
The runner starts disposable PostgreSQL on an owner-only Unix socket, with
Supabase Auth and PostgREST bound to loopback. Chrome uses synthetic fixtures.

```sh
npm run build
toolkit="$(cd ../assignment11-local-supabase && pwd)"
TLC_NATIVE_TOOLKIT="$toolkit" TLC_NATIVE_CACHE="$toolkit/cache" \
  TLC_NATIVE_LOCK="$toolkit/supabase.lock" node tests/assignment12-native.mjs
```

Use the regular local Terminal so PostgreSQL can allocate shared memory.
The runner applies the guarded local-only migration, grants access to synthetic
accounts inside the disposable database, and checks rollback before cleanup.
It saves only synthetic screenshots under `/tmp/tlc-a12-staff`. Never use hosted
credentials or run the migration in staging or production.

After a separately approved protected staging deployment, include
`--prototype-disabled` with the existing attended audit options. The audit adds
GET-only HTML and RSC probes of staff receipt and activity routes when the
verified deployment contains those routes.
