import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { rankCandidateV2Safe } from '@/lib/ai/ranking-v2';

export async function POST(request: NextRequest) {
  try {
    const { applicationId } = await request.json();

    if (!applicationId) {
      return NextResponse.json(
        { error: 'applicationId is required' },
        { status: 400 }
      );
    }

    const supabase = await createClient();

    // Check authentication
    const { data: { user }, error: authError } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      );
    }

    // 1. Mark as processing
    const { error: updateStatusError } = await supabase
      .from('applications')
      .update({ ranking_status: 'processing' })
      .eq('id', applicationId);

    if (updateStatusError) {
      console.error('Failed to update ranking status:', updateStatusError);
    }

    // 2. Fetch application with related data including salary budget
    const { data: application, error: fetchError } = await supabase
      .from('applications')
      .select(`
        *,
        form_schemas!inner (
          schema,
          requisition_id,
          job_requisitions!inner (
            jd_text,
            title,
            salary_min,
            salary_max
          )
        )
      `)
      .eq('id', applicationId)
      .single();

    if (fetchError || !application) {
      // Reset status on fetch failure
      await supabase
        .from('applications')
        .update({ ranking_status: 'pending' })
        .eq('id', applicationId);

      return NextResponse.json(
        { error: 'Application not found' },
        { status: 404 }
      );
    }

    // Type assertion for nested data
    const formSchemas = application.form_schemas as {
      schema: {
        fields: Array<{
          id: string;
          label: string;
          type: string;
          options?: string[] | null;
        }>;
      };
      job_requisitions: {
        jd_text: string | null;
        title: string;
        salary_min: number | null;
        salary_max: number | null;
      };
    };

    const jdText = formSchemas.job_requisitions.jd_text;
    const formSchema = formSchemas.schema;
    const requisition = formSchemas.job_requisitions;

    if (!jdText) {
      await supabase
        .from('applications')
        .update({ ranking_status: 'failed' })
        .eq('id', applicationId);

      return NextResponse.json(
        { error: 'Job description not found for this application' },
        { status: 400 }
      );
    }

    // 3. Run V2 ranking with budget context for salary screening
    const result = await rankCandidateV2Safe({
      jdText,
      candidateResponses: application.responses as Record<string, unknown>,
      formFields: formSchema.fields,
      budgetContext: requisition.salary_min && requisition.salary_max ? {
        salary_min: requisition.salary_min,
        salary_max: requisition.salary_max,
      } : undefined,
    });

    if (!result.success) {
      await supabase
        .from('applications')
        .update({ ranking_status: 'failed' })
        .eq('id', applicationId);

      return NextResponse.json(
        { error: result.error.message, retryable: result.error.retryable },
        { status: 422 }
      );
    }

    // 4. Save results
    const { error: updateError } = await supabase
      .from('applications')
      .update({
        ai_score: result.data.score,
        ai_match_tier: result.data.tier,
        ai_reasoning: result.data, // Full checklist stored as JSONB
        ranking_status: 'completed',
      })
      .eq('id', applicationId);

    if (updateError) {
      console.error('Failed to save ranking:', updateError);
      return NextResponse.json(
        { error: 'Failed to save ranking results' },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      ranking: result.data,
    });
  } catch (error) {
    console.error('Ranking endpoint error:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
