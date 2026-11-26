# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Build & Development Commands

```bash
npm run dev      # Start development server (http://localhost:3000)
npm run build    # Production build
npm run start    # Start production server
npm run lint     # Run ESLint
```

## Project Overview

HireDesk MVP is a "Hiring Operating System" - an AI-powered job application form generator. Upload a Job Description → AI generates application form → Publish → Collect structured applicant responses.

**Key Principle**: No resume uploads. All data collection via structured form fields.

## Tech Stack

- **Framework**: Next.js 16 (App Router)
- **UI**: React 19, Tailwind CSS, shadcn/ui (Radix primitives)
- **Database**: Supabase (PostgreSQL + Auth)
- **AI**: Anthropic Claude via Vercel AI SDK; models configured in `src/lib/ai/models.ts`
- **Hosting**: Vercel

## Architecture

```
src/
├── app/                    # Next.js App Router
│   ├── (auth)/             # Auth route group (signin, signup)
│   ├── api/                # API routes (serverless functions)
│   ├── apply/[slug]/       # Public application form (no auth)
│   └── dashboard/          # Internal dashboard (auth required)
├── components/ui/          # shadcn/ui components
├── lib/
│   ├── auth-context.tsx    # React context for auth state
│   ├── supabase/           # Supabase client helpers
│   │   ├── client.ts       # Browser client (createBrowserClient)
│   │   ├── server.ts       # Server client + admin client
│   │   └── middleware.ts   # Session refresh middleware
│   └── utils.ts            # cn() helper for Tailwind
├── middleware.ts           # Auth protection for /dashboard routes
└── types/database.ts       # TypeScript types for DB + form schema
```

## Core Data Flow

```
Hiring Manager → Create Requisition → AI generates form schema (JSON)
                                   → Save to form_schemas table
                                   → Publish → Public URL (/apply/[slug])

Applicant → Public form → Submit → applications table
```

## Database Schema

Three main tables with RLS policies:

- **job_requisitions**: Job postings (title, department, jd_text, status, user_id)
- **form_schemas**: AI-generated forms (requisition_id, schema JSONB, slug, is_published)
- **applications**: Applicant submissions (form_schema_id, responses JSONB)
- **profiles**: User profiles linked to auth.users (role: hiring_manager | people_ops_admin)

Database migrations: `supabase/migrations/` (baseline + follow-on). Run `npm run db:push` or `npm run db:reset`. Demo seed: `npm run seed`.

## Form Schema Structure

Forms stored as JSONB in `form_schemas.schema`:

```typescript
interface FormSchemaData {
  job_title: string
  department: string
  fields: FormField[]
}

interface FormField {
  id: string           // "field_1", "field_2", etc.
  type: 'text' | 'email' | 'tel' | 'textarea' | 'checkbox' | 'scale'
  label: string
  required?: boolean
  options?: string[]   // For checkbox type
  min?: number         // For scale type (default 1)
  max?: number         // For scale type (default 5)
}
```

## API Routes

| Endpoint | Auth | Purpose |
|----------|------|---------|
| `POST /api/requisitions` | Yes | Create job requisition |
| `GET /api/requisitions` | Yes | List user's requisitions |
| `POST /api/generate-form` | Yes | AI form generation from JD text |
| `POST /api/forms` | Yes | Save generated form schema |
| `POST /api/forms/[id]/publish` | Yes | Publish form, create slug |
| `GET /api/forms/[id]` | Yes | Get form for editing |
| `PUT /api/forms/[id]` | Yes | Update form schema |
| `GET /api/public/forms/[slug]` | No | Fetch published form |
| `POST /api/applications` | No | Submit application |
| `GET /api/applications` | Yes | List applications |
| `POST /api/auth/signin` | No | Email/password login |
| `POST /api/auth/signup` | No | User registration |
| `POST /api/auth/signout` | No | Clear session |

## Authentication Pattern

1. **Middleware** (`src/middleware.ts`): Only runs Supabase auth checks on `/dashboard`, `/signin`, `/signup`
2. **AuthProvider** (`src/lib/auth-context.tsx`): Client-side auth state with `useAuth()` hook
3. **Server routes**: Use `createClient()` from `@/lib/supabase/server` (respects RLS)
4. **Admin operations**: Use `createAdminClient()` to bypass RLS when needed

## Environment Variables

```
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=
ANTHROPIC_API_KEY=
ANTHROPIC_MODEL=claude-haiku-5-5
NEXT_PUBLIC_APP_URL=
```

## Key Implementation Details

### AI Form Generation (`/api/generate-form`)
- Uses Anthropic Claude (default `claude-haiku-5-5`) with structured prompt
- Post-processes to ensure LinkedIn field is always required
- Returns JSON schema for preview/edit before saving

### Public Form Rendering (`/apply/[slug]`)
- Dynamically renders form from JSON schema
- No authentication required
- Client-side validation + server-side on submit

### Dashboard Form Editor
- Inline editing of field labels, types, required status
- Drag to reorder fields (up/down buttons)
- Add/remove fields before saving

## User Roles

- **hiring_manager**: Can create requisitions, view own forms/applications
- **people_ops_admin**: Full access to all requisitions, forms, applications

Roles stored in `profiles.role`, enforced via Supabase RLS policies.
