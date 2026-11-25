/**
 * Batch rank all applications using V2 ranking
 * Run with: npx tsx scripts/batch-rank-applications.ts [--all | --pending | --rerank]
 *
 * Options:
 *   --all      Rank ALL applications (including already ranked)
 *   --pending  Only rank applications with status 'pending' (default)
 *   --rerank   Re-rank applications that were ranked with V1
 */

import { readFileSync } from 'fs';
import { createClient } from '@supabase/supabase-js';
import { rankCandidateV2Safe } from '../src/lib/ai/ranking-v2';

// Load environment variables from .env.local
const envFile = readFileSync('.env.local', 'utf-8');
envFile.split('\n').forEach(line => {
  const [key, ...valueParts] = line.split('=');
  if (key && valueParts.length > 0) {
    process.env[key.trim()] = valueParts.join('=').trim();
  }
});

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

type RankingMode = 'all' | 'pending' | 'rerank';

interface ApplicationRow {
  id: string;
  applicant_name: string;
  applicant_email: string;
  responses: Record<string, unknown>;
  ranking_status: string;
  ai_score: number | null;
  form_schemas: {
    schema: {
      fields: Array<{
        id: string;
        label: string;
        type: string;
        options?: string[] | null;
      }>;
    };
    job_title: string;
    job_requisitions: {
      jd_text: string | null;
      title: string;
      salary_min: number | null;
      salary_max: number | null;
    };
  };
}

async function batchRankApplications(mode: RankingMode) {
  console.log(`\n🚀 Starting batch ranking (mode: ${mode})\n`);

  const supabase = createClient(supabaseUrl, supabaseServiceKey);

  // Build query based on mode (including salary budget for screening)
  let query = supabase
    .from('applications')
    .select(`
      id,
      applicant_name,
      applicant_email,
      responses,
      ranking_status,
      ai_score,
      form_schemas!inner (
        schema,
        job_title,
        requisition_id,
        job_requisitions!inner (
          jd_text,
          title,
          salary_min,
          salary_max
        )
      )
    `);

  // Filter based on mode
  if (mode === 'pending') {
    query = query.or('ranking_status.eq.pending,ranking_status.is.null');
  } else if (mode === 'rerank') {
    // Re-rank completed ones (V1 → V2)
    query = query.eq('ranking_status', 'completed');
  }
  // 'all' mode: no filter

  const { data: applications, error: fetchError } = await query;

  if (fetchError) {
    console.error('❌ Failed to fetch applications:', fetchError);
    process.exit(1);
  }

  if (!applications || applications.length === 0) {
    console.log('✅ No applications to rank');
    process.exit(0);
  }

  console.log(`📋 Found ${applications.length} applications to rank\n`);
  console.log('━'.repeat(60));

  // Track results
  const results = {
    success: 0,
    failed: 0,
    skipped: 0,
  };

  const tierCounts: Record<string, number> = {
    'Top Match': 0,
    'Good Fit': 0,
    'Average': 0,
    'Low Fit': 0,
  };

  // Process each application
  for (let i = 0; i < applications.length; i++) {
    const app = applications[i] as unknown as ApplicationRow;
    const progress = `[${i + 1}/${applications.length}]`;

    console.log(`\n${progress} Processing: ${app.applicant_name}`);

    // Check for JD text
    const jdText = app.form_schemas.job_requisitions.jd_text;
    if (!jdText) {
      console.log(`   ⏭️  Skipped: No job description text`);
      results.skipped++;
      continue;
    }

    // Mark as processing
    await supabase
      .from('applications')
      .update({ ranking_status: 'processing' })
      .eq('id', app.id);

    // Run V2 ranking with budget context for salary screening
    const requisition = app.form_schemas.job_requisitions;
    const result = await rankCandidateV2Safe({
      jdText,
      candidateResponses: app.responses,
      formFields: app.form_schemas.schema.fields,
      budgetContext: requisition.salary_min && requisition.salary_max ? {
        salary_min: requisition.salary_min,
        salary_max: requisition.salary_max,
      } : undefined,
    });

    if (!result.success) {
      console.log(`   ❌ Failed: ${result.error.message}`);
      await supabase
        .from('applications')
        .update({ ranking_status: 'failed' })
        .eq('id', app.id);
      results.failed++;
      continue;
    }

    // Save results
    const { error: updateError } = await supabase
      .from('applications')
      .update({
        ai_score: result.data.score,
        ai_match_tier: result.data.tier,
        ai_reasoning: result.data,
        ranking_status: 'completed',
      })
      .eq('id', app.id);

    if (updateError) {
      console.log(`   ❌ Failed to save: ${updateError.message}`);
      results.failed++;
      continue;
    }

    console.log(`   ✅ Score: ${result.data.score}% | Tier: ${result.data.tier} | ${result.data.recommendation}`);
    results.success++;
    tierCounts[result.data.tier]++;

    // Small delay to avoid rate limiting
    await new Promise(resolve => setTimeout(resolve, 500));
  }

  // Summary
  console.log('\n' + '━'.repeat(60));
  console.log('\n📊 BATCH RANKING COMPLETE\n');
  console.log(`   ✅ Success: ${results.success}`);
  console.log(`   ❌ Failed:  ${results.failed}`);
  console.log(`   ⏭️  Skipped: ${results.skipped}`);

  if (results.success > 0) {
    console.log('\n📈 TIER DISTRIBUTION:\n');
    console.log(`   Top Match: ${tierCounts['Top Match']}`);
    console.log(`   Good Fit:  ${tierCounts['Good Fit']}`);
    console.log(`   Average:   ${tierCounts['Average']}`);
    console.log(`   Low Fit:   ${tierCounts['Low Fit']}`);
  }

  console.log('\n');
}

// Parse command line arguments
const args = process.argv.slice(2);
let mode: RankingMode = 'pending'; // default

if (args.includes('--all')) {
  mode = 'all';
} else if (args.includes('--rerank')) {
  mode = 'rerank';
} else if (args.includes('--pending')) {
  mode = 'pending';
}

// Show help
if (args.includes('--help') || args.includes('-h')) {
  console.log(`
Usage: npx tsx scripts/batch-rank-applications.ts [options]

Options:
  --pending   Only rank applications with status 'pending' (default)
  --all       Rank ALL applications (including already ranked)
  --rerank    Re-rank applications that were previously ranked (V1 → V2)
  --help      Show this help message
`);
  process.exit(0);
}

batchRankApplications(mode).catch(console.error);
