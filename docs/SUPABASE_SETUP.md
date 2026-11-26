# Supabase setup checklist

Use this for a **hosted** Supabase project. Local development uses the Supabase CLI (`supabase start` + `supabase db reset`).

## Project & schema

1. Create a project (free tier allows limited active projects; pause or remove unused projects if needed).
2. From the repo root:
   ```bash
   supabase link --project-ref <your-project-ref>
   npm run db:push
   ```
3. Confirm objects exist: tables `job_requisitions`, `form_schemas`, `applications`, `profiles`, `scheduled_jobs`; storage bucket `application-videos` (private, 50 MB); trigger `on_auth_user_created`.

## Authentication

| Setting | Value |
|--------|--------|
| **Email → Confirm email** | **Off** (signup expects an immediate session) |
| **Minimum password length** | **8** |
| **Site URL** | Production app URL |
| **Redirect URLs** | `http://localhost:3000`, production URL, Vercel preview URL pattern |

- Built-in Supabase mailer is unused when email confirmation is off.
- Password reset is out of scope for the MVP.

## Storage

- Bucket `application-videos`: **private**, **50 MB** file limit (created by baseline migration).

## Demo seed (optional, local or staging only)

In `.env.local` set `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`, and service role key, then:

```bash
npm run seed          # local Supabase URL only
npm run seed -- --yes   # allow hosted project
npm run seed -- --reset # remove seed-tagged rows first
```

Never configure seed credentials on Vercel production.