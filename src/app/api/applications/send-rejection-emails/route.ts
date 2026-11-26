import { NextRequest, NextResponse } from 'next/server'
import { createClient, createAdminClient } from '@/lib/supabase/server'
import { sendRejectionEmail } from '@/lib/email/service'
import { getRole } from '@/lib/auth/guards'

export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient()

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser()
    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const role = await getRole(user.id)
    if (role !== 'people_ops_admin' && role !== 'hiring_manager') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const body = await request.json()
    const { ids, all_rejected } = body as { ids?: string[]; all_rejected?: boolean }

    if (!all_rejected && (!Array.isArray(ids) || ids.length === 0)) {
      return NextResponse.json(
        { error: 'Provide either ids (non-empty array) or all_rejected: true' },
        { status: 400 }
      )
    }

    const adminClient = createAdminClient()
    const isAdmin = role === 'people_ops_admin'

    let query = adminClient
      .from('applications')
      .select(`
        id, applicant_name, applicant_email,
        form_schemas!inner (
          job_title,
          job_requisitions!inner ( user_id )
        )
      `)

    if (all_rejected) {
      query = query.eq('application_status', 'rejected')
      if (!isAdmin) {
        query = query.eq('form_schemas.job_requisitions.user_id', user.id)
      }
    } else {
      query = query.in('id', ids!)
    }

    const { data: apps, error: fetchError } = await query

    if (fetchError) throw fetchError
    if (!apps || apps.length === 0) {
      return NextResponse.json({ sent: 0, message: 'No matching applications found' })
    }

    if (!isAdmin && !all_rejected && ids) {
      const unauthorized = apps.some((app) => {
        const jr = (
          app.form_schemas as unknown as { job_requisitions: { user_id: string } }
        ).job_requisitions
        return jr.user_id !== user.id
      })
      if (unauthorized || apps.length !== ids.length) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
      }
    }

    const results = await Promise.allSettled(
      apps.map(async (app) => {
        const jobTitle = (app.form_schemas as unknown as { job_title: string }).job_title
        await sendRejectionEmail(
          app.id,
          { applicant_name: app.applicant_name, applicant_email: app.applicant_email },
          jobTitle
        )
        return app.id
      })
    )

    const succeeded = results.filter((r) => r.status === 'fulfilled').length
    const failed = results.filter((r) => r.status === 'rejected').length

    return NextResponse.json({ sent: succeeded, failed })
  } catch (error) {
    console.error('Error sending rejection emails:', error)
    return NextResponse.json({ error: 'Failed to send rejection emails' }, { status: 500 })
  }
}