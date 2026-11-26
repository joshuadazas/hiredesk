import { NextRequest, NextResponse } from 'next/server'
import { createClient, createAdminClient } from '@/lib/supabase/server'
import { createPipelineSpreadsheet } from '@/lib/sheets/sync'

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    const supabase = await createClient()

    // Check authentication
    const { data: { user }, error: authError } = await supabase.auth.getUser()

    if (authError || !user) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      )
    }

    // Get user's role
    const { data: profile } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .single()

    const isAdmin = profile?.role === 'people_ops_admin'

    // Get the form and check ownership
    const adminClient = createAdminClient()
    const { data: form, error: fetchError } = await adminClient
      .from('form_schemas')
      .select(`
        *,
        job_requisitions!inner (user_id, status)
      `)
      .eq('id', id)
      .single()

    if (fetchError || !form) {
      return NextResponse.json(
        { error: 'Form not found' },
        { status: 404 }
      )
    }

    const requisition = form.job_requisitions as { user_id: string; status: string }

    const isOwner = requisition.user_id === user.id
    if (!isOwner && !isAdmin) {
      return NextResponse.json(
        { error: 'You do not have permission to publish this form' },
        { status: 403 }
      )
    }

    if (requisition.status === 'closed') {
      return NextResponse.json(
        { error: 'Cannot publish a form for a closed requisition' },
        { status: 409 }
      )
    }

    // Update form to published
    const { data: updatedForm, error: updateError } = await adminClient
      .from('form_schemas')
      .update({ is_published: true })
      .eq('id', id)
      .select()
      .single()

    if (updateError) throw updateError

    // Update requisition status
    await adminClient
      .from('job_requisitions')
      .update({ status: 'published' })
      .eq('id', updatedForm.requisition_id)

    // Create Google Spreadsheet for this job's hiring pipeline
    try {
      const spreadsheetId = await createPipelineSpreadsheet(updatedForm.job_title)
      await adminClient
        .from('form_schemas')
        .update({ sheets_spreadsheet_id: spreadsheetId })
        .eq('id', id)
    } catch (sheetsError) {
      // Log but don't fail the publish - spreadsheet can be created later
      console.error('Failed to create pipeline spreadsheet:', sheetsError)
    }

    const publicUrl = `${process.env.NEXT_PUBLIC_APP_URL || ''}/apply/${updatedForm.slug}`

    return NextResponse.json({
      form: updatedForm,
      publicUrl
    })
  } catch (error) {
    console.error('Error publishing form:', error)
    return NextResponse.json(
      { error: 'Failed to publish form' },
      { status: 500 }
    )
  }
}
