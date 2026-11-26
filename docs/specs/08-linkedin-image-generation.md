# 08 – LinkedIn job-posting image generation (STRETCH)

**Priority:** P3. Only after 01-07 are merged and the demo path works end to end.
**Depends on:** 02 (rate limit, guards), 03 (Claude for the copy step, `models.ts`), 04 (migrations), 07 (the Sheets block in `publish/route.ts` is gone).

## Goal
When a form is published, automatically generate a branded LinkedIn-style job-posting image from a fixed brand reference image plus the job details, store it, and let the hiring manager see, regenerate and download it.

## Context
- Josh's description (t8u/t9u): it generated a LinkedIn job-posting picture with an n8n workflow that used the Gemini API, took a sample picture and used it to create a new one from the job details; it ran when a job was published.
- Verified: no n8n/webhook/image code exists in the repo (`publish/route.ts` only flips `is_published`, sets requisition `published`, and creates a Sheet). The trigger was external. Rebuild in-app by hooking `POST /api/forms/[id]/publish`.
- The original brand reference image and prompt are **not** available (open question). Build so a placeholder reference can be swapped for the real one with no code change.
- Image model landscape (checked 2026-11-26): `gemini-nano-banana-2.1` (current primary workhorse, supports image editing and up to 14 references), `gemini-3.1-flash-image` ("Nano Banana 2"), `gemini-3-pro-image` (premium, strongest text rendering), `gemini-2.5-flash-image` (legacy). All outputs carry a SynthID watermark. Gemini image models take `aspectRatio` (not `size`) and do not support `n`.
- AI SDK: `ai@6` exports `generateImage` (and `experimental_generateImage`). Use `@ai-sdk/google@ai-v6` (3.0.x): `google.image('<model id>')` with `prompt: { text, images: [Buffer | URL] }`, `aspectRatio`. Do not upgrade `ai` to v7.

## Design
1. **Config**: `FEATURE_JOB_IMAGE` (`true`/`false`, default `false`), `GOOGLE_GENERATIVE_AI_API_KEY`, `GEMINI_IMAGE_MODEL` (default `gemini-nano-banana-2.1`), `JOB_IMAGE_ASPECT_RATIO` (default `16:9`, closest supported ratio to LinkedIn's 1.91:1 / 1200x627; allow `1:1` or `4:5`). When the flag is off, the UI hides the section and publish behaves as today.
2. **Brand reference asset**: `public/brand/job-template.png` (Josh supplies; placeholder committed). Read server-side with `fs.readFile(path.join(process.cwd(), 'public/brand/job-template.png'))`; add `outputFileTracingIncludes: { '/api/forms/[id]/publish': ['./public/brand/**'], '/api/forms/[id]/image': ['./public/brand/**'] }` in `next.config.ts` so Vercel bundles it. If the file is missing, generate from text only and log a warning.
3. **Two-step generation** (image models render short copy far better than a whole JD):
   - Step 1, Claude (`modelFor('form')`, `generateObject`): from `job_title`, `department`, `jd_text` produce `{ headline (<= 8 words), tagline (<= 12 words), highlights: string[3] (<= 6 words each), cta: "Apply now" }`. Escape/limit input length (JD ≤ 6,000 chars). Candidate-neutral, no salary.
   - Step 2, Gemini `generateImage`: `prompt.text` built in `src/lib/images/job-image-prompt.ts`, `prompt.images = [brandReference]`, `aspectRatio`.
   - Proposed prompt template (Josh to tune; the original n8n prompt is unknown): "Create a LinkedIn job-posting graphic for the role "{headline}" at {companyName}. Use the attached image as the brand reference: keep its colour palette, layout style, typography feel and logo placement. Render exactly this text and nothing else: headline "{headline}", tagline "{tagline}", bullets: {highlights}, button text "{cta}". Keep text large, legible and correctly spelled, generous margins, no stock-photo faces, no extra words."
4. **Storage**: public Supabase Storage bucket `job-images` (read public, **no** insert/update/delete policies; writes by service role only). Path `{form_id}/{epoch}.png` (new path per generation so CDN/browsers never serve a stale image). Delete the previous object on success. Public is acceptable: the image only contains public job copy and is meant for LinkedIn.
5. **Database** (migration `..._job_image.sql`): `form_schemas` add `job_image_path text`, `job_image_status text not null default 'none' check (job_image_status in ('none','pending','completed','failed'))`, `job_image_error text`, `job_image_updated_at timestamptz`, `job_image_copy jsonb` (headline/tagline/highlights used, for audit). Create the bucket (`ON CONFLICT DO NOTHING`). Update `src/types/database.ts`.
6. **Trigger**: in `POST /api/forms/[id]/publish/route.ts`, after the publish updates (L59-73) and only if `FEATURE_JOB_IMAGE=true`: set `job_image_status='pending'` then `after(async () => generateJobImage(formId))`. `export const maxDuration = 60`. Failure never fails the publish: catch, set `failed` + `job_image_error` (generic text, details to logs).
7. **Service** `src/lib/images/generate-job-image.ts`: loads form + requisition, rate-limit check (global daily cap `JOB_IMAGE_DAILY_CAP`, default 20, via spec 02 `rateLimit`), runs steps 1-2, uploads PNG, updates columns. Idempotent if called twice (skip if already `pending` < 2 min old).
8. **API**: `POST /api/forms/[id]/image` (regenerate): auth, owner/admin via guards, rate limit 5/hour/user and 3/day/form, returns `202`. `GET /api/forms/[id]` (existing) additionally returns the 4 image columns plus a computed `job_image_url` (public URL). `GET /api/forms/[id]/image/download` streams the file with `Content-Disposition: attachment; filename="<slug>-linkedin.png"` (the HTML `download` attribute is ignored for cross-origin URLs).
9. **UI**: on `dashboard/forms/[id]/published/page.tsx` (shows `publicUrl` ~L53-120) add a "LinkedIn image" card: skeleton + "Generating..." while `pending` (poll `GET /api/forms/[id]` every 3 s, up to 90 s), the image with alt text, **Download** and **Regenerate** buttons, error state with retry, small note "AI-generated. Review before posting." Optional: use the image as `og:image` in `generateMetadata` of `apply/[slug]/page.tsx` so sharing the apply link on LinkedIn shows the picture; optional "Copy suggested post text" (reuse step 1 output + apply URL).
10. **Regeneration on JD edit**: out of scope; manual Regenerate button only (open question Q1 in REQUIREMENTS.md).

## `.env.example` additions
```
# Job image generation (spec 08, optional)
FEATURE_JOB_IMAGE=false
GOOGLE_GENERATIVE_AI_API_KEY=
GEMINI_IMAGE_MODEL=gemini-nano-banana-2.1
JOB_IMAGE_ASPECT_RATIO=16:9
JOB_IMAGE_DAILY_CAP=20
```

## Acceptance criteria
1. With the flag off, publish response and UI are identical to before; no Google calls.
2. With the flag on and a key: publishing returns immediately (< 2 s overhead), `job_image_status` goes `pending` then `completed` within ~60 s, the published page shows the image, and the file exists in `job-images/{form_id}/...png`.
3. The image visibly follows the reference image's style and contains the requested headline text (manual check on 3 JDs; record results).
4. Regenerate replaces the image and deletes the old object; Download saves a `.png` with the expected filename.
5. Forcing a Gemini error (bad key) results in `failed`, a generic error in the UI, a working Retry once fixed, and a **successful publish** regardless.
6. Another user cannot regenerate or download-as-owner for a form they do not own (403); the public bucket has no write policy (anon upload fails).
7. 6th regenerate within an hour by one user returns 429; `JOB_IMAGE_DAILY_CAP` stops further generation.
8. `npm run build` and `npm run lint` pass; the brand asset is present in the deployed function (check on a Vercel preview).

## Out of scope
Posting to LinkedIn via API, scheduling, A/B variants, multi-image/carousel, editing text in-app, video generation, regenerating on JD edit.

## Risks
- Missing original brand image/prompt: output will not match the former workflow until Josh provides them.
- Image model IDs are fast-moving and some are "preview"; the env var allows swapping. Check availability and pricing in Google AI Studio before enabling; image generation may require a billed account and a spend cap there.
- Text rendering inside generated images can contain typos; hence the short-copy step and the "review before posting" note.
- Cost and abuse: bounded by the daily cap and per-user limits; keep the flag off on the public deploy unless wanted.
