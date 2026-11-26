#!/usr/bin/env tsx
/**
 * Idempotent demo seed: People Ops admin + 3 published jobs + ~15 ranked applications.
 *
 * Usage:
 *   npm run seed
 *   npm run seed -- --reset
 *   npm run seed -- --yes   # allow hosted Supabase (non-local URL)
 */

import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'fs';
import { scoreAnalysis } from '../src/lib/ai/ranking-v2';
import {
  DEMO_FORM_FIELDS,
  REQUISITION_FIXTURES,
  SEED_APPLICATIONS,
  SEED_FORM_IDS,
  buildResponses,
  analysisForTier,
} from './seed/fixtures';

try {
  const envFile = readFileSync('.env.local', 'utf-8');
  envFile.split('\n').forEach((line) => {
    const [key, ...valueParts] = line.split('=');
    if (key && valueParts.length > 0) {
      process.env[key.trim()] = valueParts.join('=').trim();
    }
  });
} catch {
  console.error('Could not load .env.local');
  process.exit(1);
}

const args = process.argv.slice(2);
const allowHosted = args.includes('--yes');
const doReset = args.includes('--reset');

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const adminEmail = process.env.SEED_ADMIN_EMAIL;
const adminPassword = process.env.SEED_ADMIN_PASSWORD;

if (!supabaseUrl || !serviceKey) {
  console.error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY');
  process.exit(1);
}

if (!adminEmail || !adminPassword) {
  console.error('Missing SEED_ADMIN_EMAIL or SEED_ADMIN_PASSWORD (see .env.example)');
  process.exit(1);
}

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', 'host.docker.internal']);

function assertHostAllowed() {
  let host: string;
  try {
    host = new URL(supabaseUrl!).hostname;
  } catch {
    console.error('Invalid NEXT_PUBLIC_SUPABASE_URL');
    process.exit(1);
  }

  if (LOCAL_HOSTS.has(host)) return;

  if (!allowHosted) {
    console.error(
      `Refusing to seed hosted project (${host}). Re-run with --yes if intentional.`
    );
    process.exit(1);
  }
}

assertHostAllowed();

const supabase = createClient(supabaseUrl!, serviceKey!, {
  auth: { autoRefreshToken: false, persistSession: false },
});

let created = 0;

async function resetSeedData() {
  const { data: seedApps } = await supabase
    .from('applications')
    .select('id')
    .like('applicant_email', '%@seed.example');

  const appIds = seedApps?.map((a) => a.id) ?? [];
  if (appIds.length > 0) {
    await supabase.from('scheduled_jobs').delete().in('application_id', appIds);
    await supabase.from('applications').delete().in('id', appIds);
  }

  await supabase.from('form_schemas').delete().in('id', Object.values(SEED_FORM_IDS));
  await supabase
    .from('job_requisitions')
    .delete()
    .in(
      'id',
      REQUISITION_FIXTURES.map((r) => r.id)
    );

  console.log('Reset complete: removed seed-tagged rows.');
}

async function ensureAdminUser(): Promise<string> {
  const { data: list } = await supabase.auth.admin.listUsers({ perPage: 1000 });
  const existing = list?.users.find((u) => u.email === adminEmail);

  if (existing) {
    return existing.id;
  }

  const { data, error } = await supabase.auth.admin.createUser({
    email: adminEmail!,
    password: adminPassword!,
    email_confirm: true,
    user_metadata: { full_name: 'Demo Admin', role: 'people_ops_admin' },
  });

  if (error || !data.user) {
    console.error('Failed to create admin user:', error?.message);
    process.exit(1);
  }

  created += 1;
  console.log('Created seed admin user.');
  return data.user.id;
}

async function ensureAdminProfile(userId: string) {
  const { error } = await supabase.from('profiles').upsert(
    {
      id: userId,
      email: adminEmail!,
      full_name: 'Demo Admin',
      role: 'people_ops_admin',
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'id' }
  );

  if (error) {
    console.error('Failed to upsert admin profile:', error.message);
    process.exit(1);
  }
}

async function seedRequisitionsAndForms(adminUserId: string) {
  for (const req of REQUISITION_FIXTURES) {
    const { data: existingReq } = await supabase
      .from('job_requisitions')
      .select('id')
      .eq('id', req.id)
      .maybeSingle();

    if (!existingReq) {
      const { error } = await supabase.from('job_requisitions').insert({
        id: req.id,
        title: req.title,
        department: req.department,
        hiring_manager: req.hiring_manager,
        jd_text: req.jd_text,
        status: 'published',
        user_id: adminUserId,
        salary_min: req.salary_min,
        salary_max: req.salary_max,
        booking_link: 'https://cal.com/demo/interview',
      });
      if (error) {
        console.error('Requisition insert failed:', error.message);
        process.exit(1);
      }
      created += 1;
    }

    const { data: existingForm } = await supabase
      .from('form_schemas')
      .select('id')
      .eq('id', req.formId)
      .maybeSingle();

    if (!existingForm) {
      const { error } = await supabase.from('form_schemas').insert({
        id: req.formId,
        requisition_id: req.id,
        job_title: req.job_title,
        department: req.department,
        slug: req.slug,
        is_published: true,
        schema: {
          job_title: req.job_title,
          department: req.department,
          fields: DEMO_FORM_FIELDS,
        },
      });
      if (error) {
        console.error('Form insert failed:', error.message);
        process.exit(1);
      }
      created += 1;
    }
  }
}

async function seedApplications() {
  for (const fixture of SEED_APPLICATIONS) {
    const formId = SEED_FORM_IDS[fixture.formKey];
    const req = REQUISITION_FIXTURES.find((r) => r.formId === formId)!;
    const responses = buildResponses(fixture);
    const analysis = analysisForTier(fixture.tier);
    const ranking = scoreAnalysis({
      analysis,
      responses,
      formFields: DEMO_FORM_FIELDS,
      budgetContext: {
        salary_min: req.salary_min,
        salary_max: req.salary_max,
      },
    });

    const { data: existing } = await supabase
      .from('applications')
      .select('id')
      .eq('form_schema_id', formId)
      .eq('applicant_email', fixture.email)
      .maybeSingle();

    if (existing) continue;

    const createdAt = new Date();
    createdAt.setDate(createdAt.getDate() - fixture.daysAgo);

    const status =
      fixture.email === 'owen.patel@seed.example' && ranking.salaryScreening.autoRejected
        ? 'rejected'
        : fixture.applicationStatus;

    const { error } = await supabase.from('applications').insert({
      id: fixture.id,
      form_schema_id: formId,
      applicant_email: fixture.email,
      applicant_name: fixture.name,
      responses,
      ai_score: ranking.score,
      ai_match_tier: ranking.tier,
      ai_reasoning: ranking,
      ranking_status: 'completed',
      application_status: status,
      created_at: createdAt.toISOString(),
    });

    if (error) {
      console.error(`Application ${fixture.email} failed:`, error.message);
      process.exit(1);
    }
    created += 1;
  }
}

async function main() {
  const adminUserId = await ensureAdminUser();
  await ensureAdminProfile(adminUserId);

  if (doReset) {
    await resetSeedData();
  }

  await seedRequisitionsAndForms(adminUserId);
  await seedApplications();

  console.log(`\nSeed finished. ${created} row(s) created.`);
  if (created === 0) {
    console.log('Database already contains seed data (idempotent no-op).');
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});