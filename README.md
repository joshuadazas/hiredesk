# HireDesk

HireDesk is a hiring operations demo: upload a job description, generate a structured application form with AI, publish a public link, collect responses (no resume uploads), and rank candidates with a two-stage “auditor vs judge” scoring pipeline.

**Live demo:** _(add your Vercel URL)_

## Stack

- **Framework:** Next.js 16 (App Router), React 19, Tailwind CSS, shadcn/ui
- **Database / auth:** Supabase (PostgreSQL + RLS)
- **AI:** Anthropic Claude via Vercel AI SDK (form generation and ranking; models in `src/lib/ai/models.ts`)
- **Email:** SendGrid (optional; sandbox mode for local testing)
- **Hosting:** Vercel

## Architecture (high level)

```
Hiring manager → create requisition → AI form schema → publish → /apply/[slug]
Applicant → structured form → applications row (+ optional video)
Dashboard → status pipeline, ranking v2, optional Sheets sync
```

Company-facing strings (consent, emails, metadata) come from `src/config/brand.ts` and `NEXT_PUBLIC_*` env vars.

## Local setup

1. Copy env: `cp .env.example .env.local` and fill Supabase keys plus any integrations you need.
2. Apply database migrations:
   - **Hosted:** `supabase link` then `npm run db:push` (see [`docs/SUPABASE_SETUP.md`](docs/SUPABASE_SETUP.md))
   - **Local:** `supabase start` then `npm run db:reset`
   - Optional demo data: set `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` in `.env.local`, then `npm run seed`
3. Install and run:

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Environment variables

See [`.env.example`](.env.example). Minimum for core flows:

- `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (server-only — never expose as `NEXT_PUBLIC_*`)
- `ANTHROPIC_API_KEY`
- Brand: `NEXT_PUBLIC_COMPANY_NAME`, `NEXT_PUBLIC_SUPPORT_EMAIL`, `NEXT_PUBLIC_PRIVACY_URL`

Optional: SendGrid, Google Sheets (`GOOGLE_SERVICE_ACCOUNT_KEY`, `GOOGLE_DRIVE_FOLDER_ID`), video analysis URL, cron secret.

## Scripts

- `npm run db:push` / `npm run db:reset` / `npm run seed` — database and demo data
- `npm run test-ai` / `npm run test:clamp` — live Anthropic smoke + clamp fixtures
- `npm run list-requisitions` / `npm run re-rank` — batch re-ranking (see [`scripts/README.md`](scripts/README.md))
- `npm run lint` / `npm run build` — CI-style checks

## Demo disclaimer

This repository is intended as a **demonstration**. Do not submit real candidate PII. Consent copy and [`/privacy`](http://localhost:3000/privacy) describe demo data handling.

## Licence

All rights reserved unless you add an explicit licence file.