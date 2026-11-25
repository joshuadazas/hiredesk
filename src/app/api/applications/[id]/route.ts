import { NextResponse } from 'next/server'
import { createClient, createAdminClient } from '@/lib/supabase/server'

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const supabase = await createClient()

    // Check authentication
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    // Get user role
    const { data: profile } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .single()

    const role = profile?.role
    if (role !== 'people_ops_admin' && role !== 'hiring_manager') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const { id } = await params
    const adminClient = createAdminClient()

    // For hiring managers, verify the application belongs to one of their requisitions
    if (role === 'hiring_manager') {
      const { data: ownershipCheck } = await adminClient
        .from('applications')
        .select(`
          form_schemas!inner (
            job_requisitions!inner (user_id)
          )
        `)
        .eq('id', id)
        .single()

      const requisition = (ownershipCheck?.form_schemas as unknown as { job_requisitions: { user_id: string } })
        ?.job_requisitions
      if (!requisition || requisition.user_id !== user.id) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
      }
    }

    // Fetch full application with joins
    const { data: application, error } = await adminClient
      .from('applications')
      .select(`
        *,
        form_schemas!inner (
          job_title,
          department,
          slug,
          requisition_id,
          job_requisitions!inner (
            title,
            hiring_manager,
            booking_link
          )
        )
      `)
      .eq('id', id)
      .single()

    if (error || !application) {
      return NextResponse.json({ error: 'Application not found' }, { status: 404 })
    }

    return NextResponse.json({ application })
  } catch (error) {
    console.error('Error fetching application:', error)
    return NextResponse.json(
      { error: 'Failed to fetch application' },
      { status: 500 }
    )
  }
}
