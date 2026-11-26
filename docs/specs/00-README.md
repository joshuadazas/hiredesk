# HireDesk demo: implementation specs

Written for Josh's SuperClaude framework (Claude Code) to implement. **These are specs, not code.** Nothing here has been implemented, committed or deployed.

Target: a public, safe, low-cost demo of HireDesk on Josh's personal accounts (GitHub `joshuadazas/hiredesk`, Vercel, Supabase, Anthropic), where interviewers can create accounts and use it. Source of truth for the analysis: `docs/REQUIREMENTS.md` (the requirements map).

## Agreed scope
1. Each signup gets a private workspace as `hiring_manager`; one seeded admin; fix profile self-promotion.
2. Supabase email confirmation OFF; candidate emails go to an in-app Outbox instead of being sent.
3. Keep video recording/upload; hide/disable the external video scoring.
4. All AI calls move from OpenAI to Anthropic (`@ai-sdk/anthropic`).
5. Drop Google Sheets sync and PDF (LlamaCloud) upload.
6. Stretch: rebuild the LinkedIn job image generation (Gemini) natively.

## Specs
| # | File | Summary | Depends on |
|---|---|---|---|
| 01 | `01-legacy employer-branding-cleanup.md` | `brand.ts` config, generic consent text + `/privacy`, scrub legacy employer strings/URLs/IDs/emails from code, docs, mockups; real README | none |
| 02 | `02-public-demo-security.md` | Role/RLS fixes, rate limits, auth on AI routes, ownership checks, video token flow, cron secret, input caps | 04 |
| 03 | `03-anthropic-migration.md` | OpenAI → Anthropic: call-site inventory, model IDs, schema constraint changes, clamps, budget cap | 02 (helper) |
| 04 | `04-database-setup-migrations.md` | Idempotent baseline migration, Supabase auth settings, `scoreAnalysis` refactor, seed admin + demo data | none |
| 05 | `05-email-demo-mode.md` | `EMAIL_MODE=outbox` default, outbox table/UI, template escaping, optional SendGrid/Resend, demo video delay | 01, 02, 04 |
| 06 | `06-bug-fixes.md` | Salary auto-reject applied, close unpublishes form, budget check with `salary_min=0`, stuck ranking sweep | 02, 05 |
| 07 | `07-scope-trim-and-dead-code.md` | Remove Sheets + PDF, disable video scoring, delete V1 ranking and unused code/endpoints | 02, 03, 05 |
| 08 | `08-linkedin-image-generation.md` | Gemini job image on publish, Storage, UI (stretch) | 02, 03, 04, 07 |

## Recommended execution order
Numbers are priority; the safest build order is:

**01 → 04 → 02 → 03 → 05 → 06 → 07 → (deploy) → 08**

Why: 04 creates `supabase/migrations/` that 02, 05 and 08 append to. 02 provides the rate limiter used by 03 and 08. 05 provides the email service used by 06. 07 deletes code that 02/03/05/06 touch, so it goes last in the cleanup group. Specs 02/05/06/07 all edit `applications/route.ts` and the cron route: one PR per spec, merged sequentially, rebase between.

Deploy (separate step, after 07): new Supabase project + `supabase db push` + auth settings (spec 04 checklist) + `npm run seed`, Vercel project from the GitHub repo with deployment protection OFF, env vars below, Anthropic Console spend limit, smoke test. Not part of these specs.

## How to feed these to SuperClaude / Claude Code
1. Work in `/Users/joshuadazas/coding/hiredesk` on a branch per spec (`spec/01-branding`, ...). Don't commit to `main` directly; commit only when Josh says so.
2. Per spec, one session. Prompt template:
   > Read `docs/specs/00-README.md` and `docs/specs/NN-<name>.md`. Implement exactly that spec. First verify the cited files and line numbers still match (they refer to commit `e8bb20e`; earlier specs shift lines). Plan first, show the plan, then implement. Do not touch anything listed under "Out of scope". Finish by running `npm run build` and `npm run lint`, then walk the acceptance criteria and report pass/fail for each. Do not commit or deploy.
3. Keep `CLAUDE.md` current as specs land (each spec lists the doc updates).
4. If a spec contradicts the code, trust the code, note the discrepancy in the PR description and tell Josh.
5. There is no test framework. Acceptance criteria are written as commands/manual checks. Where a spec asks for a script or a unit test of a pure function, add it under `scripts/` (run with `tsx`), or add Vitest only if Josh agrees.

## Global rules for all specs
- Stack stays: Next.js 16, React 19, Supabase, `ai@^6`, zod 3. No framework upgrades.
- New secrets only via env vars; never commit `.env*`. Server-only secrets never get a `NEXT_PUBLIC_` prefix.
- SQL only as idempotent files in `supabase/migrations/` (after spec 04).
- Every public or AI-calling route needs auth or a rate limit (spec 02).
- Don't drop DB columns in these specs.

## Consolidated `.env.example` (target state after all specs)
```
# Supabase
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=

# App
NEXT_PUBLIC_APP_URL=http://localhost:3000
CRON_SECRET=                      # >= 32 random chars, required

# Brand (01)
NEXT_PUBLIC_COMPANY_NAME=HireDesk Demo
NEXT_PUBLIC_SUPPORT_EMAIL=
NEXT_PUBLIC_PRIVACY_URL=/privacy

# AI (03)  - replaces OPENAI_API_KEY
ANTHROPIC_API_KEY=
ANTHROPIC_MODEL=claude-haiku-5-5
ANTHROPIC_MODEL_FORM=
ANTHROPIC_MODEL_RANKING=
ANTHROPIC_EFFORT=low

# Abuse limits (02/03)
AI_DAILY_CALL_CAP=300
MAX_APPLICATIONS_PER_FORM=50

# Email (05)
EMAIL_MODE=outbox                 # outbox | sendgrid
EMAIL_FROM=
SENDGRID_API_KEY=
SENDGRID_SANDBOX_MODE=
RESEND_API_KEY=                   # optional, later
CHRO_BOOKING_LINK=
VIDEO_REQUEST_DELAY_MINUTES=1440  # 0 for live demos

# Seed script only (04) - never on Vercel
SEED_ADMIN_EMAIL=
SEED_ADMIN_PASSWORD=

# Job image generation (08, optional)
FEATURE_JOB_IMAGE=false
GOOGLE_GENERATIVE_AI_API_KEY=
GEMINI_IMAGE_MODEL=gemini-nano-banana-2.1
JOB_IMAGE_ASPECT_RATIO=16:9
JOB_IMAGE_DAILY_CAP=20
```
Removed vs today: `OPENAI_API_KEY`, `LLAMA_CLOUD_API_KEY`, `GOOGLE_SERVICE_ACCOUNT_KEY`, `VIDEO_ANALYSIS_API_URL`, `SENDGRID_FROM_EMAIL` (renamed `EMAIL_FROM`).

## Decisions that need Josh (collected from the specs)
1. **Git history / employer IP** (01): re-create the public repo history after the scrub (force-push), and confirm you may publish this code.
2. **Delete `claudedocs/`** (internal recruiting-process docs) entirely? (01)
3. **Ranking model** (03): Haiku for both tasks, or Sonnet for ranking (about 10x cost, still cents per application)?
4. **Anthropic credits** (03): are they API credits on a Console workspace (not a Claude.ai plan)?
5. **Analytics for hiring managers** (02/07): open to all users scoped to their own data (recommended) or admin-only?
6. **Sample data for every new signup** (04, optional "Load sample data" button) or only the seeded admin account?
7. **Demo video timing** (05): `VIDEO_REQUEST_DELAY_MINUTES=0` inline processing for the demo (recommended; Vercel Hobby cron is daily only)?
8. **Salary auto-reject** (06): confirm candidates over budget by > 10% are rejected automatically (UI text says so).
9. **Brand** (01): company name and support email for the demo; is `--brand token` purple legacy employer's colour (replace)?
10. **Job image** (08): do you have the brand reference image, the prompt or the n8n export? Stretch only.
