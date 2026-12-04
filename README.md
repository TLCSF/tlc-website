# The Living Church Website

Modern Next.js website for The Living Church, replacing WordPress with a Vercel-hosted frontend, Sanity Studio for staff-editable content, Supabase for auth/member data, and Smartwaiver as the external waiver layer.

## Stack

- Next.js App Router, TypeScript, Tailwind CSS
- Sanity Studio at `/studio`
- Supabase Auth and member profile data
- Smartwaiver link and webhook-based membership activation
- Vercel hosting

## Local Setup

1. Install dependencies:

```bash
npm install
```

2. Copy environment variables:

```bash
cp .env.example .env.local
```

3. Fill in Sanity, Supabase, and Smartwaiver values in `.env.local`.

   The member menu requires active membership by default. Leave the review switch unset
   or set it to `false` on production. Setting it to `true` bypasses membership for the
   catalog, so use it only in an isolated review environment with synthetic content.

```bash
MENU_OPEN_FOR_CLIENT_REVIEW=false
```

4. Run the site:

```bash
npm run dev
```

## Sanity Setup

1. Create a Sanity project and production dataset.
2. Set `NEXT_PUBLIC_SANITY_PROJECT_ID` and `NEXT_PUBLIC_SANITY_DATASET` explicitly.
   Local and staging builds use the isolated staging project and dataset. The live
   catalog is allowed only on the live Vercel Production deployment. Keep Vercel
   system environment variables exposed to the build and confirm `VERCEL_ENV`,
   `VERCEL_URL`, and, if present, `VERCEL_PROJECT_PRODUCTION_URL` identify the
   intended live deployment before a production rollout. Provide a server-only
   `SANITY_API_READ_TOKEN` with Viewer access for the website. The menu shows a
   temporary unavailable state for invalid configuration or failed requests.
3. Visit `/studio`.
4. Staff can manage:
   - Website pages
   - Education articles
   - Dosage guide entries
   - FAQs
   - Events
   - Announcements
   - Sacrament menu products and availability
   - Site settings

## Supabase Setup

1. Create a Supabase project.
2. Run `supabase/schema.sql` in the SQL editor.
3. Add `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
4. Configure auth redirects for local and Vercel URLs.
5. Staff/admin roles are stored on `profiles.role`.

Gated pages require:

- Authenticated user
- `role` of `member_active`, `staff`, or `admin`
- `approval` of `approved`
- `waiver` of `completed`

## Smartwaiver

Current membership flow:

1. Set `NEXT_PUBLIC_SMARTWAIVER_URL` to the live waiver URL.
2. Add `SMARTWAIVER_API_KEY` and `SMARTWAIVER_WEBHOOK_SECRET` as server-only production environment variables.
3. Configure Smartwaiver to send events immediately to `/api/smartwaiver/webhook?key=SMARTWAIVER_WEBHOOK_SECRET`, substituting the configured secret value. Unverified waivers receive a retryable response and are never activated until Smartwaiver's API reports them as verified.
4. The webhook matches the signer email to `profiles.email`.
5. Matched profiles are marked `member_active`, `approved`, and `completed`.

Members should use the same email address for their TLC account and waiver.

## Vercel Deployment

1. Push the repository to GitHub.
2. Import it into Vercel.
3. Add all environment variables.
4. Deploy a preview.
5. QA content, auth, gated pages, `/studio`, sitemap, robots, and mobile layouts.
6. Add `thelivingchurchsf.com` and `www.thelivingchurchsf.com`.
7. Update DNS to Vercel and verify HTTPS.

## Phase Status

- Phase 1 complete: scaffold, design system, layout, navigation, footer, age gate.
- Phase 2 complete: public pages, education pages, Sanity schemas, CMS fetch helpers.
- Phase 3 complete: Supabase auth forms, account status, protected member routes.
- Phase 4 complete: events, announcements/menu schemas, member sacrament menu, staff member search, Smartwaiver link and membership activation webhook.
- Phase 5 complete: metadata, sitemap, robots, schema markup, accessibility-minded components, setup docs.

## Notes

Fallback content is sourced from the project package and should be replaced or expanded in Sanity. Staff-editable content should live in Sanity whenever possible.
