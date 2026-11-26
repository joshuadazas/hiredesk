import type { CandidateAnalysisV2 } from '../../src/lib/ai/schemas';
import type { FormField } from '../../src/types/database';

export const SEED_REQUISITION_IDS = {
  automation: '11111111-1111-4111-8111-111111111001',
  peopleOps: '11111111-1111-4111-8111-111111111002',
  customerSuccess: '11111111-1111-4111-8111-111111111003',
} as const;

export const SEED_FORM_IDS = {
  automation: '22222222-2222-4222-8222-222222222201',
  peopleOps: '22222222-2222-4222-8222-222222222202',
  customerSuccess: '22222222-2222-4222-8222-222222222203',
} as const;

export const DEMO_SLUGS = {
  automation: 'demo-automation-engineer',
  peopleOps: 'demo-people-ops-specialist',
  customerSuccess: 'demo-customer-success-manager',
} as const;

export const DEMO_FORM_FIELDS: FormField[] = [
  { id: 'field_name', type: 'text', label: 'Full Name', required: true },
  { id: 'field_email', type: 'email', label: 'Email', required: true },
  { id: 'field_phone', type: 'tel', label: 'Phone', required: false },
  { id: 'field_linkedin', type: 'text', label: 'LinkedIn URL', required: true },
  {
    id: 'field_experience',
    type: 'textarea',
    label: 'Describe your relevant experience',
    required: true,
  },
  {
    id: 'field_n8n',
    type: 'scale',
    label: 'Proficiency in n8n',
    required: true,
    min: 1,
    max: 5,
  },
  { id: 'salary_expectation', type: 'salary', label: 'Salary Expectation', required: true },
];

function textLevel(
  level: 'Strong' | 'Moderate' | 'Weak' | 'None'
): CandidateAnalysisV2['textEvidence'] {
  return [
    {
      requirement: 'Core role competency',
      importance: 'Critical',
      evidenceLevel: level,
      quote: 'Sample quote from application.',
      analysis: `Evidence classified as ${level}.`,
    },
  ];
}

/** Builds analysis whose deterministic score lands in a target tier when scored with default tool/polish. */
export function analysisForTier(
  tier: 'top' | 'good' | 'average' | 'low'
): CandidateAnalysisV2 {
  const base = {
    toolAssessments: [] as CandidateAnalysisV2['toolAssessments'],
    polish: {
      deductions: [] as CandidateAnalysisV2['polish']['deductions'],
      overallImpression: 'Acceptable' as const,
    },
    oneSentenceSummary: 'Seed fixture candidate.',
  };

  switch (tier) {
    case 'top':
      return {
        ...base,
        textEvidence: textLevel('Strong'),
        toolAssessments: [
          {
            tool: 'n8n',
            selfRating: 5,
            textQuality: 'Specific',
            quote: 'Built 12 workflows.',
            analysis: 'Strong tool evidence.',
          },
        ],
      };
    case 'good':
      return { ...base, textEvidence: textLevel('Moderate') };
    case 'average':
      return {
        ...base,
        textEvidence: textLevel('Weak'),
        toolAssessments: [
          {
            tool: 'n8n',
            selfRating: 5,
            textQuality: 'Specific',
            quote: 'Used n8n weekly.',
            analysis: 'Tool evidence offsets weak text.',
          },
        ],
      };
    case 'low':
      return { ...base, textEvidence: textLevel('None') };
  }
}

export interface SeedApplicationFixture {
  id: string;
  formKey: keyof typeof SEED_FORM_IDS;
  name: string;
  email: string;
  daysAgo: number;
  tier: 'top' | 'good' | 'average' | 'low';
  applicationStatus:
    | 'application_received'
    | 'video_requested'
    | 'video_submitted'
    | 'hm_interview'
    | 'rejected'
    | 'hired';
  salaryExpectation: number;
}

export const SEED_APPLICATIONS: SeedApplicationFixture[] = [
  {
    id: '33333333-3333-4333-8333-333333333301',
    formKey: 'automation',
    name: 'Ava Chen',
    email: 'ava.chen@seed.example',
    daysAgo: 2,
    tier: 'top',
    applicationStatus: 'hm_interview',
    salaryExpectation: 7200,
  },
  {
    id: '33333333-3333-4333-8333-333333333302',
    formKey: 'automation',
    name: 'Ben Ortiz',
    email: 'ben.ortiz@seed.example',
    daysAgo: 5,
    tier: 'good',
    applicationStatus: 'video_submitted',
    salaryExpectation: 7000,
  },
  {
    id: '33333333-3333-4333-8333-333333333303',
    formKey: 'automation',
    name: 'Cara Mills',
    email: 'cara.mills@seed.example',
    daysAgo: 8,
    tier: 'average',
    applicationStatus: 'video_requested',
    salaryExpectation: 6800,
  },
  {
    id: '33333333-3333-4333-8333-333333333304',
    formKey: 'automation',
    name: 'Drew Kim',
    email: 'drew.kim@seed.example',
    daysAgo: 12,
    tier: 'low',
    applicationStatus: 'rejected',
    salaryExpectation: 6500,
  },
  {
    id: '33333333-3333-4333-8333-333333333305',
    formKey: 'automation',
    name: 'Elena Ruiz',
    email: 'elena.ruiz@seed.example',
    daysAgo: 18,
    tier: 'good',
    applicationStatus: 'application_received',
    salaryExpectation: 8900,
  },
  {
    id: '33333333-3333-4333-8333-333333333306',
    formKey: 'peopleOps',
    name: 'Finn Walsh',
    email: 'finn.walsh@seed.example',
    daysAgo: 3,
    tier: 'top',
    applicationStatus: 'hired',
    salaryExpectation: 6200,
  },
  {
    id: '33333333-3333-4333-8333-333333333307',
    formKey: 'peopleOps',
    name: 'Gina Park',
    email: 'gina.park@seed.example',
    daysAgo: 7,
    tier: 'good',
    applicationStatus: 'hm_interview',
    salaryExpectation: 6000,
  },
  {
    id: '33333333-3333-4333-8333-333333333308',
    formKey: 'peopleOps',
    name: 'Hugo Reese',
    email: 'hugo.reese@seed.example',
    daysAgo: 11,
    tier: 'average',
    applicationStatus: 'video_requested',
    salaryExpectation: 5800,
  },
  {
    id: '33333333-3333-4333-8333-333333333309',
    formKey: 'peopleOps',
    name: 'Iris Nolan',
    email: 'iris.nolan@seed.example',
    daysAgo: 15,
    tier: 'low',
    applicationStatus: 'rejected',
    salaryExpectation: 5500,
  },
  {
    id: '33333333-3333-4333-8333-333333333310',
    formKey: 'peopleOps',
    name: 'Jade Monroe',
    email: 'jade.monroe@seed.example',
    daysAgo: 22,
    tier: 'average',
    applicationStatus: 'video_submitted',
    salaryExpectation: 5900,
  },
  {
    id: '33333333-3333-4333-8333-333333333311',
    formKey: 'customerSuccess',
    name: 'Kai Adams',
    email: 'kai.adams@seed.example',
    daysAgo: 4,
    tier: 'top',
    applicationStatus: 'hm_interview',
    salaryExpectation: 7500,
  },
  {
    id: '33333333-3333-4333-8333-333333333312',
    formKey: 'customerSuccess',
    name: 'Lena Brooks',
    email: 'lena.brooks@seed.example',
    daysAgo: 9,
    tier: 'good',
    applicationStatus: 'video_submitted',
    salaryExpectation: 7200,
  },
  {
    id: '33333333-3333-4333-8333-333333333313',
    formKey: 'customerSuccess',
    name: 'Milo Grant',
    email: 'milo.grant@seed.example',
    daysAgo: 14,
    tier: 'average',
    applicationStatus: 'application_received',
    salaryExpectation: 7000,
  },
  {
    id: '33333333-3333-4333-8333-333333333314',
    formKey: 'customerSuccess',
    name: 'Nina Cole',
    email: 'nina.cole@seed.example',
    daysAgo: 21,
    tier: 'low',
    applicationStatus: 'rejected',
    salaryExpectation: 6800,
  },
  {
    id: '33333333-3333-4333-8333-333333333315',
    formKey: 'customerSuccess',
    name: 'Owen Patel',
    email: 'owen.patel@seed.example',
    daysAgo: 28,
    tier: 'good',
    applicationStatus: 'rejected',
    salaryExpectation: 9500,
  },
];

export const REQUISITION_FIXTURES = [
  {
    id: SEED_REQUISITION_IDS.automation,
    title: 'Automation Engineer',
    department: 'Engineering',
    hiring_manager: 'Demo Admin',
    jd_text:
      'We are hiring an Automation Engineer to build workflows with n8n, integrate APIs, and improve operational efficiency.',
    salary_min: 6000,
    salary_max: 8000,
    formId: SEED_FORM_IDS.automation,
    slug: DEMO_SLUGS.automation,
    job_title: 'Automation Engineer',
  },
  {
    id: SEED_REQUISITION_IDS.peopleOps,
    title: 'People Operations Specialist',
    department: 'People',
    hiring_manager: 'Demo Admin',
    jd_text:
      'People Operations Specialist to own onboarding, HRIS admin, and employee experience programs.',
    salary_min: 5000,
    salary_max: 7000,
    formId: SEED_FORM_IDS.peopleOps,
    slug: DEMO_SLUGS.peopleOps,
    job_title: 'People Operations Specialist',
  },
  {
    id: SEED_REQUISITION_IDS.customerSuccess,
    title: 'Customer Success Manager',
    department: 'Revenue',
    hiring_manager: 'Demo Admin',
    jd_text:
      'Customer Success Manager to manage enterprise accounts, drive retention, and coordinate onboarding.',
    salary_min: 6500,
    salary_max: 8500,
    formId: SEED_FORM_IDS.customerSuccess,
    slug: DEMO_SLUGS.customerSuccess,
    job_title: 'Customer Success Manager',
  },
] as const;

export function buildResponses(
  fixture: SeedApplicationFixture
): Record<string, string | number> {
  return {
    field_name: fixture.name,
    field_email: fixture.email,
    field_phone: '555-0100',
    field_linkedin: `https://linkedin.com/in/${fixture.email.split('@')[0]}`,
    field_experience: 'Relevant experience for the demo role with concrete examples.',
    field_n8n: 4,
    salary_expectation: fixture.salaryExpectation,
  };
}