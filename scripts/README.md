# HireDesk Scripts Documentation

## Re-Ranking Applications After Logic Changes

When you update the AI evaluation logic (like separating salary screening from fit scores), existing applications still have old scores. Use these scripts to apply the new logic retroactively.

---

## Quick Start

### Option 1: Re-rank a Specific Requisition
**Best for**: Re-evaluating applications for one job posting

```bash
# Step 1: List all requisitions to find the ID
npm run list-requisitions

# Step 2: Re-rank applications for that specific requisition
npm run re-rank <requisition-id>
```

**Example:**
```bash
npm run list-requisitions
# Copy the requisition ID from the output

npm run re-rank a1b2c3d4-e5f6-7890-abcd-ef1234567890
```

### Option 2: Re-rank All Applications
**Best for**: Applying new logic across all requisitions

```bash
# Re-rank all previously completed applications
npx tsx scripts/batch-rank-applications.ts --rerank

# Or only rank pending applications
npx tsx scripts/batch-rank-applications.ts --pending

# Or rank everything (including already ranked)
npx tsx scripts/batch-rank-applications.ts --all
```

---

## Script Descriptions

### 1. `list-requisitions.ts`
Lists all job requisitions with details and application counts.

**Usage:**
```bash
npm run list-requisitions
```

**Output:**
- Requisition ID (needed for targeted re-ranking)
- Title and department
- Salary range
- Form status (published/draft/not created)
- Number of applications
- Creation date

---

### 2. `re-rank-applications.ts` (NEW)
Re-runs AI evaluation for all applications of a **specific requisition**.

**Usage:**
```bash
npm run re-rank <requisition-id>
```

**What it does:**
1. Fetches all applications for the specified requisition
2. Re-runs the new V2 ranking logic for each application
3. Updates the database with new scores, tiers, and salary screening results
4. Persists updates in Supabase (optional Sheets sync via in-app integration when configured)
5. Shows detailed before/after comparison

**Output:**
- Progress for each application
- Old vs new scores
- Salary screening details (within/over budget)
- Tier distribution summary
- Score change statistics

**Rate limiting:** 500ms delay between applications to avoid API throttling

---

### 3. `batch-rank-applications.ts` (EXISTING)
Re-ranks applications across **all requisitions** based on mode.

**Usage:**
```bash
npx tsx scripts/batch-rank-applications.ts [--pending | --rerank | --all]
```

**Modes:**
- `--pending` (default): Only rank applications with status 'pending'
- `--rerank`: Re-rank applications that were previously ranked (e.g., after logic changes)
- `--all`: Rank ALL applications (including already ranked)

**What it does:**
1. Fetches applications based on mode
2. Applies V2 ranking logic with salary screening
3. Updates database (Sheets sync runs separately when enabled)
4. Shows tier distribution summary

**Use cases:**
- `--rerank`: After updating evaluation logic (like the salary change)
- `--pending`: Initial ranking of newly submitted applications
- `--all`: Complete re-evaluation of entire application database

---

## Understanding the New Salary Logic

### What Changed
**Before:**
- Salary mismatches artificially lowered the candidate's fit score
- Candidates over budget were auto-rejected in the score calculation
- Hard to distinguish between "low skills" and "high salary expectation"

**After (V2):**
- Salary screening is a **separate boolean field** (`salaryScreening.withinBudget`)
- Fit score reflects **actual candidate fit** without salary penalties
- Auto-reject flag is still tracked separately (`salaryScreening.autoRejected`)
- Hiring managers can see both dimensions independently

### New Scoring Output Structure
```typescript
{
  score: 78,                    // Pure fit score (no salary penalty)
  tier: "Good Fit",
  recommendation: "Move Forward",

  // NEW: Separate salary screening
  salaryScreening: {
    performed: true,
    withinBudget: false,        // Boolean: salary fits or not
    candidateExpectation: 8500,
    budgetMax: 7500,
    overBudgetAmount: 1000,
    overBudgetPercentage: 13,   // 13% over budget
    autoRejected: true,         // True if >10% over budget
    reason: "Salary expectation ($8,500) exceeds budget ($7,500) by 13%"
  }
}
```

---

## Google Sheets (optional)

When `GOOGLE_SERVICE_ACCOUNT_KEY` and `GOOGLE_DRIVE_FOLDER_ID` are set, the app can create and update hiring pipeline sheets from API routes and cron jobs. These scripts only update Supabase; run sync jobs separately if you use Sheets.

---

## Demo seed (`npm run seed`)

Loads a People Ops admin account, three published demo jobs (`/apply/demo-automation-engineer`, …), and about fifteen pre-ranked applications **without calling Anthropic**. Idempotent: a second run creates nothing.

Requires in `.env.local`:

```env
SEED_ADMIN_EMAIL=...
SEED_ADMIN_PASSWORD=...
```

Use `--yes` when targeting a hosted Supabase URL; `--reset` removes rows tagged with `@seed.example` and fixed demo slugs.

---

## Environment Requirements

All scripts require these environment variables in `.env.local`:

```env
NEXT_PUBLIC_SUPABASE_URL=<your-supabase-url>
SUPABASE_SERVICE_ROLE_KEY=<your-service-role-key>
ANTHROPIC_API_KEY=<your-anthropic-api-key>
```

---

## Example Workflow

### Scenario: You updated salary logic and need to re-evaluate applications

**Step 1:** Check which requisitions have applications
```bash
npm run list-requisitions
```

**Step 2:** Re-rank specific requisition (if only one needs updating)
```bash
npm run re-rank a1b2c3d4-e5f6-7890-abcd-ef1234567890
```

**OR** re-rank all previously ranked applications
```bash
npx tsx scripts/batch-rank-applications.ts --rerank
```

**Step 3:** Verify results
- Check console output for score changes
- Verify Google Sheets received updates if sync is enabled

---

## Troubleshooting

### Error: "Invalid UUID format"
Make sure you're copying the full requisition ID from `list-requisitions` output.

### Error: "No JD text available"
The requisition doesn't have a job description. Add JD text in the dashboard first.

### Error: "AI could not analyze the application"
- Check Anthropic API key is valid
- Verify application has sufficient text responses (not just checkboxes)
- Check Anthropic API rate limits

### Updates not appearing in Google Sheets
- Verify Sheets sync cron or publish hooks if used
- Check application logs for sync errors
- Confirm Supabase webhook is properly configured

---

## Available Scripts Summary

| Script | Command | Purpose |
|--------|---------|---------|
| List Requisitions | `npm run list-requisitions` | Find requisition IDs and view stats |
| Re-rank Specific | `npm run re-rank <id>` | Update one requisition's applications |
| Batch Re-rank | `npx tsx scripts/batch-rank-applications.ts --rerank` | Update all applications |

---

## Notes

- **Rate Limiting**: Scripts include 500ms delays between API calls to avoid throttling
- **Safety**: All scripts use service role key to bypass RLS (required for bulk operations)
- **Idempotent**: Safe to run multiple times - will re-evaluate with latest logic
- **Database Impact**: Each update is persisted in Supabase; Sheets sync is separate
