export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export interface Database {
  public: {
    Tables: {
      job_requisitions: {
        Row: {
          id: string
          created_at: string
          title: string
          department: string
          hiring_manager: string
          jd_text: string | null
          jd_file_url: string | null
          status: 'pending' | 'form_generated' | 'published' | 'closed'
          salary_min: number      // Monthly USD
          salary_max: number      // Monthly USD
          booking_link: string | null
        }
        Insert: {
          id?: string
          created_at?: string
          title: string
          department: string
          hiring_manager: string
          jd_text?: string | null
          jd_file_url?: string | null
          status?: 'pending' | 'form_generated' | 'published' | 'closed'
          salary_min: number      // Required - monthly USD
          salary_max: number      // Required - monthly USD
          booking_link?: string | null
        }
        Update: {
          id?: string
          created_at?: string
          title?: string
          department?: string
          hiring_manager?: string
          jd_text?: string | null
          jd_file_url?: string | null
          status?: 'pending' | 'form_generated' | 'published' | 'closed'
          salary_min?: number     // Monthly USD
          salary_max?: number     // Monthly USD
          booking_link?: string | null
        }
      }
      form_schemas: {
        Row: {
          id: string
          created_at: string
          requisition_id: string
          job_title: string
          department: string
          slug: string
          schema: Json
          is_published: boolean
          /** @deprecated Sheets sync removed; column retained for future migration */
          sheets_spreadsheet_id: string | null
        }
        Insert: {
          id?: string
          created_at?: string
          requisition_id: string
          job_title: string
          department: string
          slug: string
          schema: Json
          is_published?: boolean
          sheets_spreadsheet_id?: string | null
        }
        Update: {
          id?: string
          created_at?: string
          requisition_id?: string
          job_title?: string
          department?: string
          slug?: string
          schema?: Json
          is_published?: boolean
          sheets_spreadsheet_id?: string | null
        }
      }
      applications: {
        Row: {
          id: string
          created_at: string
          updated_at: string
          form_schema_id: string
          applicant_email: string
          applicant_name: string
          responses: Json
          ai_score: number | null
          ai_reasoning: Json | null
          ai_match_tier: string | null
          ranking_status: string
          video_token: string | null
          video_request_sent_at: string | null
          video_url: string | null
          video_analysis: Json | null
          video_score: number | null
          /** @deprecated Sheets sync removed; column retained for future migration */
          sheets_sync_status: 'pending' | 'synced' | 'failed'
          /** @deprecated Sheets sync removed; column retained for future migration */
          sheets_row_id: number | null
          application_status: ApplicationStatus
        }
        Insert: {
          id?: string
          created_at?: string
          updated_at?: string
          form_schema_id: string
          applicant_email: string
          applicant_name: string
          responses: Json
          ai_score?: number | null
          ai_reasoning?: Json | null
          ai_match_tier?: string | null
          ranking_status?: string
          video_token?: string | null
          video_request_sent_at?: string | null
          video_url?: string | null
          video_analysis?: Json | null
          video_score?: number | null
          sheets_sync_status?: 'pending' | 'synced' | 'failed'
          sheets_row_id?: number | null
          application_status?: ApplicationStatus
        }
        Update: {
          id?: string
          created_at?: string
          updated_at?: string
          form_schema_id?: string
          applicant_email?: string
          applicant_name?: string
          responses?: Json
          ai_score?: number | null
          ai_reasoning?: Json | null
          ai_match_tier?: string | null
          ranking_status?: string
          video_token?: string | null
          video_request_sent_at?: string | null
          video_url?: string | null
          video_analysis?: Json | null
          video_score?: number | null
          sheets_sync_status?: 'pending' | 'synced' | 'failed'
          sheets_row_id?: number | null
          application_status?: ApplicationStatus
        }
      }
      scheduled_jobs: {
        Row: {
          id: string
          job_type: string
          application_id: string
          scheduled_at: string
          executed_at: string | null
          status: 'pending' | 'running' | 'completed' | 'failed'
          error_message: string | null
          created_at: string
        }
        Insert: {
          id?: string
          job_type: string
          application_id: string
          scheduled_at: string
          executed_at?: string | null
          status?: 'pending' | 'running' | 'completed' | 'failed'
          error_message?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          job_type?: string
          application_id?: string
          scheduled_at?: string
          executed_at?: string | null
          status?: 'pending' | 'running' | 'completed' | 'failed'
          error_message?: string | null
          created_at?: string
        }
      }
    }
  }
}

// Application status type
export type ApplicationStatus =
  | 'application_received'
  | 'video_requested'
  | 'video_submitted'
  | 'hm_interview'
  | 'business_case'
  | 'chro_interview'
  | 'rejected'
  | 'hired'

// Helper types
export type JobRequisition = Database['public']['Tables']['job_requisitions']['Row']
export type FormSchema = Database['public']['Tables']['form_schemas']['Row']
export type Application = Database['public']['Tables']['applications']['Row']
export type ScheduledJob = Database['public']['Tables']['scheduled_jobs']['Row']

// Form field types (matches prototype schema)
export interface FormField {
  id: string
  type: 'text' | 'email' | 'tel' | 'textarea' | 'checkbox' | 'scale' | 'salary'
  label: string
  required?: boolean
  maxLength?: number
  options?: string[]
  min?: number
  max?: number
}

export interface FormSchemaData {
  job_title: string
  department: string
  fields: FormField[]
}

// ============================================
// RANKING TYPES (Evidence-Based Scoring)
// ============================================

export interface TextEvidenceAssessment {
  requirement: string;
  importance: 'Critical' | 'Nice to Have';
  evidenceLevel: 'Strong' | 'Moderate' | 'Weak' | 'None';
  quote: string;
  analysis: string;
}

export interface ToolAssessment {
  tool: string;
  selfRating: number;
  textQuality: 'Specific' | 'General' | 'None';
  quote: string | null;
  analysis: string;
}

export interface PolishAssessment {
  deductions: Array<{ issue: string; example: string; penalty: number }>;
  overallImpression: 'Polished' | 'Acceptable' | 'Needs Work' | 'Poor';
}

export interface SalaryScreeningResult {
  performed: boolean;
  withinBudget: boolean | null;
  candidateExpectation: number | null;
  budgetMax: number | null;
  overBudgetAmount: number | null;
  overBudgetPercentage: number | null;
  reason: string;
  autoRejected: boolean;
}

export interface AIReasoningData {
  score: number;
  tier: 'Top Match' | 'Good Fit' | 'Average' | 'Low Fit';
  recommendation: 'Move Forward' | 'Maybe' | 'Pass';
  summary: string;
  components: {
    textEvidence: number;
    toolComposite: number;
    polish: number;
  };
  analysis: {
    textEvidence: TextEvidenceAssessment[];
    toolAssessments: ToolAssessment[];
    polish: PolishAssessment;
    oneSentenceSummary: string;
  };
  metadata: {
    totalRequirements: number;
    strongEvidence: number;
    moderateEvidence: number;
    weakEvidence: number;
    toolsAssessed: number;
    polishDeductions: number;
  };
  salaryScreening: SalaryScreeningResult;
}

/**
 * Application with parsed ranking data.
 * Use this type when you need typed access to the AI reasoning structure.
 * The base Application type has ai_reasoning as Json for Supabase compatibility.
 */
export interface ApplicationWithRanking extends Omit<Application, 'ai_reasoning' | 'ai_match_tier' | 'ranking_status'> {
  ai_score: number | null;
  ai_match_tier: 'Top Match' | 'Good Fit' | 'Average' | 'Low Fit' | null;
  ai_reasoning: AIReasoningData | null;
  ranking_status: 'pending' | 'processing' | 'completed' | 'failed';
}

// ============================================
// VIDEO ANALYSIS TYPES
// ============================================

export interface VideoAnalysisResult {
  score: number;
  summary: string;
  communication_score: number;
  confidence_score: number;
  content_relevance_score: number;
  flags: string[];
}
