# Baseline migration vs legacy root SQL files

Migration: `supabase/migrations/20241126000000_baseline.sql`

Replaces applying, in order: `supabase-schema.sql` → `supabase-auth-migration.sql` → `supabase-ranking-migration.sql` → `supabase-salary-migration.sql` → `supabase-booking-link-migration.sql` → `supabase-video-v2-migration.sql` → `supabase-status-rename-migration.sql`.

## Intentional differences

| Area | Legacy | Baseline |
|------|--------|----------|
| `applications` INSERT policy | `Public can insert applications` (auth file) | **Omitted** (security hardening adds a constrained policy later) |
| Storage | `Service role can manage videos` on `storage.objects` | **Omitted** (service role bypasses RLS; policy was overly broad) |
| `ai_match_tier` COMMENT | Thresholds 85/70/50 | **70/60/45** (matches `SCORING_CONFIG_V2`) |
| `application_status` | Added via video-v2 then renamed | **Final 8 values + default `application_received` in one step** |
| `job_requisitions.salary_*` | `ADD COLUMN` with `DEFAULT 0` then drop default | **`NOT NULL` on create**, no default |
| UUID defaults | `uuid_generate_v4()` | **`gen_random_uuid()`** |
| Idempotency | Partial | **Full** (`IF NOT EXISTS`, `DROP POLICY IF EXISTS`, etc.) |

## Equivalent end state

Otherwise table columns, indexes, RLS policies (except omissions above), `handle_new_user` trigger, and `application-videos` bucket match the legacy chain on a fresh database.