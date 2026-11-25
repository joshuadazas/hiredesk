# HireDesk MVP Specification

## Overview
AI-powered job application form generator. Upload a Job Description → Generate application form → Publish → Collect applicant responses.

## Tech Stack
- **Frontend**: Next.js 14 (App Router), Tailwind CSS, shadcn/ui
- **Backend**: Next.js API Routes (serverless)
- **Database**: Supabase (PostgreSQL)
- **AI**: OpenAI GPT-4o (form generation), LlamaParse (PDF extraction)
- **Hosting**: Vercel

## Core Flow
```
Hiring Manager → Job Requisition → AI generates form → Publish → Public URL → Applicant submits → Database
```

## Features

### Dashboard (`/dashboard`)
- Create job requisition (title, department, hiring manager)
- Upload PDF or paste job description text
- AI generates application form with:
  - Contact fields (name, email, phone, LinkedIn)
  - 3-5 behavioral questions from JD
  - Skills checkboxes (5-8 skills)
  - Tool proficiency scales (1-5)
- Preview generated form
- Publish → Get shareable public URL

### Public Form (`/apply/[slug]`)
- Dynamic form renderer from JSON schema
- Field types: text, email, tel, textarea, checkbox, scale
- Client-side validation
- Submit → Success message with timeline

### Applications (`/dashboard/applications`)
- List all submitted applications
- View application details and responses

## Database Schema

### job_requisitions
| Column | Type |
|--------|------|
| id | UUID |
| title | TEXT |
| department | TEXT |
| hiring_manager | TEXT |
| jd_text | TEXT |
| status | pending/form_generated/published/closed |

### form_schemas
| Column | Type |
|--------|------|
| id | UUID |
| requisition_id | UUID (FK) |
| job_title | TEXT |
| department | TEXT |
| slug | TEXT (unique) |
| schema | JSONB |
| is_published | BOOLEAN |

### applications
| Column | Type |
|--------|------|
| id | UUID |
| form_schema_id | UUID (FK) |
| applicant_email | TEXT |
| applicant_name | TEXT |
| responses | JSONB |

## API Endpoints

| Endpoint | Method | Purpose |
|----------|--------|---------|
| `/api/requisitions` | GET/POST | List/create job requisitions |
| `/api/extract-pdf` | POST | Extract text from PDF (LlamaParse) |
| `/api/generate-form` | POST | Generate form schema (OpenAI) |
| `/api/forms` | POST | Save generated form |
| `/api/forms/[id]/publish` | POST | Publish form, get public URL |
| `/api/public/forms/[slug]` | GET | Fetch published form (public) |
| `/api/applications` | GET/POST | List/submit applications |

## Environment Variables
```
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=
OPENAI_API_KEY=
LLAMA_CLOUD_API_KEY=
NEXT_PUBLIC_APP_URL=
```

## Not Included in MVP
- Authentication (dashboard is open)
- Form editing after generation
- Email notifications
- Application status tracking
- Resume uploads (by design - structured data only)
