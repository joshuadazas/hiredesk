# WORKFLOW: People Ops Analytics Dashboard

## Overview
Admin-only analytics dashboard at `/dashboard/analytics` showing candidate quality distribution across open roles. Mirrors the "Career Page Candidate Analytics" design with live data from Supabase.

## Access Control
- **Route**: `/dashboard/analytics` (behind existing `/dashboard` middleware)
- **Role**: `people_ops_admin` only — enforced at API level and with client-side guard on page
- **Non-admins**: Redirect to `/dashboard` or show 403

## Data Sources & Queries

All data is fetched from a single API endpoint to minimize round-trips.

### Stat Cards (top row)
| Metric | Query Logic |
|--------|-------------|
| Total Open Roles | `COUNT(job_requisitions)` WHERE `status != 'closed'` |
| Total Candidates | `COUNT(applications)` WHERE `ranking_status = 'completed'` |
| Avg per Role | Total Candidates / Total Open Roles |
| % Top Match | `COUNT(ai_match_tier = 'Top Match')` / Total Ranked * 100 |
| % Good Fit | `COUNT(ai_match_tier = 'Good Fit')` / Total Ranked * 100 |

### Candidates by Role & AI Rating (horizontal stacked bar chart)
- JOIN `applications` → `form_schemas` on `form_schema_id`
- GROUP BY `form_schemas.job_title`, `applications.ai_match_tier`
- WHERE `ranking_status = 'completed'`
- Returns: `{ job_title, topMatch, goodFit, average, lowFit }[]`
- Sorted by total candidates descending

### Overall Fit Distribution (donut chart)
- `applications` WHERE `ranking_status = 'completed'`
- GROUP BY `ai_match_tier`
- Returns: `{ tier, count }[]`

### Highlight Cards
- **Highest Quality Role**: Role with highest `topMatch / total` ratio (min 2 candidates)
- **Key Insight**: `(topMatch + goodFit) / totalRanked * 100` → "X% of candidates qualify as Good Fit or better"

## Files

### 1. API Route — `src/app/api/analytics/route.ts` (CREATE)
- GET only, admin-only auth check
- Uses `createAdminClient()` for cross-user data access
- Returns pre-aggregated JSON:
```typescript
{
  stats: {
    openRoles: number
    totalCandidates: number
    avgPerRole: number
    topMatchPct: number
    goodFitPct: number
  }
  byRole: {
    jobTitle: string
    topMatch: number
    goodFit: number
    average: number
    lowFit: number
    total: number
  }[]
  distribution: {
    tier: string
    count: number
  }[]
  highlights: {
    highestQualityRole: { title: string; topMatchPct: number } | null
    goodFitOrBetterPct: number
  }
}
```

### 2. Page — `src/app/dashboard/analytics/page.tsx` (CREATE)
- `'use client'` component
- Fetches `/api/analytics` on mount
- Admin guard: uses `useAuth()` to check role, redirects non-admins
- Sections:
  1. Page header: "Candidate Analytics" title + subtitle
  2. 5 stat cards in a row (responsive grid)
  3. Two-column layout: stacked bar chart (left, wider) + donut chart (right)
  4. Two highlight cards below the donut chart
- Charts: `recharts` (BarChart horizontal + PieChart)
- Styling: Tailwind, matching existing dashboard aesthetic (white cards, gray-100 bg, indigo accent)

### 3. Nav Link — `src/app/dashboard/DashboardLayoutClient.tsx` (EDIT)
- Add "Analytics" link in navbar, visible only when `isAdmin`
- Uses `BarChart3` icon from lucide-react
- Positioned before the "Viewing" scope badge

### 4. Dependency — `package.json` (EDIT via npm install)
- `npm install recharts`

## Implementation Order
1. `npm install recharts`
2. Create API route (`/api/analytics`)
3. Create analytics page
4. Add nav link in dashboard layout
5. `npm run build` to verify

## Design Notes
- The reference screenshot uses a dark theme. Our dashboard uses light theme (white cards on gray bg). We'll adapt the layout/charts to match existing HireDesk styling rather than the dark palette.
- Chart colors for tiers: Top Match (indigo-500), Good Fit (pink-400), Average (rose-300), Low Fit (gray-400) — close to the reference but adapted for light background.
- Donut chart includes legend with counts.
- Bar chart sorted by total candidates descending, with role labels on y-axis.
