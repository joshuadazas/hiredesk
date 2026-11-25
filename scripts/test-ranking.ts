/**
 * Test script for ranking agent V2
 * Run with: npx tsx scripts/test-ranking.ts <applicationId>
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

async function testRanking(applicationId: string) {
  console.log(`\n🔍 Testing V2 ranking for application: ${applicationId}\n`);

  const supabase = createClient(supabaseUrl, supabaseServiceKey);

  // Mark as processing
  await supabase
    .from('applications')
    .update({ ranking_status: 'processing' })
    .eq('id', applicationId);

  // Fetch application with related data
  const { data: application, error: fetchError } = await supabase
    .from('applications')
    .select(`
      *,
      form_schemas!inner (
        schema,
        job_requisitions!inner (
          jd_text,
          title
        )
      )
    `)
    .eq('id', applicationId)
    .single();

  if (fetchError || !application) {
    console.error('❌ Failed to fetch application:', fetchError);
    process.exit(1);
  }

  console.log(`📋 Job: ${application.form_schemas.job_requisitions.title}`);
  console.log(`👤 Applicant: ${application.applicant_name}`);

  const jdText = application.form_schemas.job_requisitions.jd_text;
  const formSchema = application.form_schemas.schema as {
    fields: Array<{
      id: string;
      label: string;
      type: string;
      options?: string[] | null;
    }>;
  };

  if (!jdText) {
    console.error('❌ No job description text found');
    process.exit(1);
  }

  console.log(`\n⏳ Running V2 AI ranking...\n`);

  const result = await rankCandidateV2Safe({
    jdText,
    candidateResponses: application.responses as Record<string, unknown>,
    formFields: formSchema.fields,
  });

  if (!result.success) {
    console.error('❌ Ranking failed:', result.error.message);
    await supabase
      .from('applications')
      .update({ ranking_status: 'failed' })
      .eq('id', applicationId);
    process.exit(1);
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
    .eq('id', applicationId);

  if (updateError) {
    console.error('❌ Failed to save results:', updateError);
    process.exit(1);
  }

  // Display results
  const { data } = result;
  console.log('✅ V2 RANKING COMPLETE\n');
  console.log('━'.repeat(60));
  console.log(`📊 FINAL SCORE: ${data.score}%`);
  console.log(`🏷️  TIER: ${data.tier}`);
  console.log(`📌 RECOMMENDATION: ${data.recommendation}`);
  console.log(`📝 ${data.summary}`);
  console.log('━'.repeat(60));

  // Component breakdown
  console.log('\n📈 COMPONENT SCORES:\n');
  console.log(`   Text Evidence (70%):  ${data.components.textEvidence}%`);
  console.log(`   Tool Composite (20%): ${data.components.toolComposite}%`);
  console.log(`   Polish (10%):         ${data.components.polish}%`);

  // Text evidence details
  console.log('\n📋 TEXT EVIDENCE ASSESSMENT:\n');
  const { metadata } = data;
  console.log(`   Requirements analyzed: ${metadata.totalRequirements}`);
  console.log(`   Strong evidence: ${metadata.strongEvidence}`);
  console.log(`   Moderate evidence: ${metadata.moderateEvidence}`);
  console.log(`   Weak evidence: ${metadata.weakEvidence}`);

  data.analysis.textEvidence.forEach((e, i) => {
    const icon = e.evidenceLevel === 'Strong' ? '✅' :
                 e.evidenceLevel === 'Moderate' ? '🟡' :
                 e.evidenceLevel === 'Weak' ? '⚠️' : '❌';
    const importance = e.importance === 'Critical' ? '🔴' : '🟢';
    console.log(`\n   ${i + 1}. ${icon} ${importance} ${e.requirement}`);
    console.log(`      Evidence Level: ${e.evidenceLevel}`);
    console.log(`      Quote: "${e.quote}"`);
    console.log(`      Analysis: ${e.analysis}`);
  });

  // Tool assessments
  if (data.analysis.toolAssessments.length > 0) {
    console.log('\n🔧 TOOL ASSESSMENTS:\n');
    data.analysis.toolAssessments.forEach((t) => {
      const qualityIcon = t.textQuality === 'Specific' ? '✅' :
                         t.textQuality === 'General' ? '🟡' : '❌';
      console.log(`   ${t.tool}: ${t.selfRating}/5 rating, ${qualityIcon} ${t.textQuality} text`);
      if (t.quote) {
        console.log(`      Quote: "${t.quote}"`);
      }
      console.log(`      Analysis: ${t.analysis}`);
    });
  }

  // Polish assessment
  console.log('\n✍️  POLISH ASSESSMENT:\n');
  console.log(`   Overall: ${data.analysis.polish.overallImpression}`);
  if (data.analysis.polish.deductions.length > 0) {
    console.log('   Issues found:');
    data.analysis.polish.deductions.forEach((d) => {
      console.log(`      - ${d.issue} (-${d.penalty}): "${d.example}"`);
    });
  } else {
    console.log('   No issues found');
  }

  console.log('\n' + '━'.repeat(60));
  console.log('✅ Results saved to database');
}

// Get applicationId from command line
const applicationId = process.argv[2];

if (!applicationId) {
  console.error('Usage: npx tsx scripts/test-ranking.ts <applicationId>');
  process.exit(1);
}

testRanking(applicationId).catch(console.error);
