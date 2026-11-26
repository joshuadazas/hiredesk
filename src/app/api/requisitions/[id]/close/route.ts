import { NextRequest, NextResponse } from 'next/server'
import { createClient, createAdminClient } from '@/lib/supabase/server'
import { sendRejectionEmail } from '@/lib/email/service'

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    const supabase = await createClient()

    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { data: profile } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .single()

    const isAdmin = profile?.role === 'people_ops_admin'
    const adminClient = createAdminClient()

    const { data: requisition, error: fetchError } = await adminClient
      .from('job_requisitions')
      .select('id, user_id, status')
      .eq('id', id)
      .single()

    if (fetchError || !requisition) {
      return NextResponse.json({ error: 'Requisition not found' }, { status: 404 })
    }

    if (requisition.status === 'closed') {
      return NextResponse.json({ error: 'Requisition is already closed' }, { status: 400 })
    }

    const isOwner = requisition.user_id === user.id
    if (!isOwner && !isAdmin) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const body = await request.json().catch(() => ({}))
    const force = body.force === true

    // Fetch form schemas for this requisition
    const { data: formSchemas } = await adminClient
      .from('form_schemas')
      .select('id')
      .eq('requisition_id', id)

    const formSchemaIds = (formSchemas || []).map((fs: { id: string }) => fs.id)

    // Fetch all applications for those form schemas
    let apps: {
      id: string
      applicant_name: string
      applicant_email: string
      application_status: string
      form_schemas: { job_title: string }
    }[] = []

    if (formSchemaIds.length > 0) {
      const { data: appData } = await adminClient
        .from('applications')
        .select(`
          id, applicant_name, applicant_email, application_status,
          form_schemas!inner (job_title)
        `)
        .in('form_schema_id', formSchemaIds)

      apps = (appData || []).map((a: unknown) => {
        const app = a as {
          id: string
          applicant_name: string
          applicant_email: string
          application_status: string
          form_schemas: { job_title: string }
        }
        return app
      })
    }

    const hasHired = apps.some(a => a.application_status === 'hired')
    const toReject = apps.filter(a => a.application_status !== 'hired' && a.application_status !== 'rejected')

    if (!hasHired && !force) {
      return NextResponse.json({
        requiresConfirmation: true,
        pendingCount: toReject.length,
      })
    }

    // Close the requisition
    const { error: closeError } = await adminClient
      .from('job_requisitions')
      .update({ status: 'closed' })
      .eq('id', id)

    if (closeError) throw closeError

    const { error: unpublishError } = await adminClient
      .from('form_schemas')
      .update({ is_published: false })
      .eq('requisition_id', id)

    if (unpublishError) throw unpublishError

    // Reject all non-hired, non-rejected applicants
    if (toReject.length > 0) {
      const { error: rejectError } = await adminClient
        .from('applications')
        .update({ application_status: 'rejected' })
        .in('id', toReject.map(a => a.id))

      if (rejectError) throw rejectError

      // Send rejection emails (best-effort)
      await Promise.allSettled(
        toReject.map(app =>
          sendRejectionEmail(
            app.id,
            { applicant_name: app.applicant_name, applicant_email: app.applicant_email },
            app.form_schemas.job_title
          )
        )
      )
    }

    return NextResponse.json({ closed: true, rejected: toReject.length })
  } catch (error) {
    console.error('Error closing requisition:', error)
    return NextResponse.json({ error: 'Failed to close requisition' }, { status: 500 })
  }
}
