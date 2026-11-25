# HireDesk MVP: Strategic Context & Roadmap

## 1. Strategic Pivot: The "Hiring OS"
**Date:** December 2024
**Decision:** We are pivoting from a simple "Form Generator" tool to a standalone **Hiring Operating System**.

### Key Changes
- **Architecture:** Moving from a distributed workflow (Next.js + n8n) to a **Next.js Monolith**. All AI logic (ranking, filtering, generation) will live inside the application's API routes.
- **Security:** Moving "Authentication" from Out-of-Scope to **Critical MVP Scope**. We cannot ship an internal hiring tool without securing PII.
- **Philosophy:** "No Resume". The application relies entirely on structured data collected via dynamic forms and scored by AI agents.

## 2. Revised Architecture
- **Frontend:** Next.js 14 (App Router) + Tailwind CSS + shadcn/ui
- **Backend:** Next.js Server Actions / API Routes
- **Database:** Supabase (PostgreSQL)
- **Auth:** Supabase Auth (Email/Password or Magic Link) - **NEW**
- **AI Engine:** In-App Node.js Agents (OpenAI SDK) - **NEW**
  - *Form Generator Agent:* Extracts JD criteria -> JSON Schema.
  - *Ranking Agent:* Evaluates Applicant JSON vs. JD criteria -> Score & Reasoning.

## 3. Roadmap & Epics
We have defined 3 critical epics to reach the "Hiring OS" MVP status.

### 🟢 Epic 1: Core Platform & Security
*Goal: Secure the application and ensure data privacy.*
- [ ] **Implement Supabase Auth** (Email Only)
- [ ] **Secure API Routes** with Middleware & RLS policies
- [ ] **Role-Based Access Control** (Hiring Manager vs. Admin/People Ops)

### 🟡 Epic 2: AI Reliability & Intelligence
*Goal: deliver the "40% time savings" by automating screening.*
- [ ] **Implement Structured Outputs** for Form Generation (migrate to Zod/JSON Mode for reliability)
- [ ] **Implement AI Ranking Agent (In-App)**
  - *Migrate logic from n8n to Next.js API*
  - *Create scoring prompt based on JD requirements*
- [ ] **Candidate Scoring UI**
  - *Display AI Score (0-100)*
  - *Display "Reasoning" summary on candidate detail view*

### 🔴 Epic 3: UX/UI Excellence
*Goal: A professional, trustworthy user experience.*
- [ ] **Dashboard Polish:** Empty states, loading skeletons, better requisition cards.
- [ ] **Applicant List UX:** Sortable table, status filters (e.g., "Top Match", "Rejected").
- [ ] **Application Form UX:** Progress indicators, mobile responsiveness, clear success states.

## 4. Operational Tasks (Immediate Next Steps)
These tasks have been created in the Notion project tracker:

1.  `Implement Supabase Auth (Email Only)` (Priority: High)
2.  `Implement Structured Outputs for Form Gen` (Priority: High)
3.  `Implement AI Ranking Agent (In-App)` (Priority: High)
4.  `Candidate Scoring UI` (Priority: Medium)
5.  `Dashboard UX Polish` (Priority: Medium)
6.  `Applicant List UX` (Priority: Medium)
7.  `Application Form UX` (Priority: Medium)
8.  `End-to-End Testing`
9.  `Vercel Deployment Config`
10. `Production Env Vars`

## 5. Vision: The Unified Workflow
```mermaid
graph TD
    HM([Hiring Manager]) -->|1. Upload JD| DASH[Dashboard]
    DASH -->|2. Generate Form| AGENT_GEN[🤖 Form Agent]
    AGENT_GEN -->|3. Publish| DB[(Supabase)]
    
    CAND([Candidate]) -->|4. Submit Data| FORM[Public Form]
    FORM -->|5. Save Response| DB
    
    DB -.->|6. Trigger Analysis| AGENT_RANK[🤖 Ranking Agent]
    AGENT_RANK -->|7. Score & Rank| DB
    
    HM -->|8. View Shortlist| DASH
```

