import { NextRequest, NextResponse } from 'next/server'
import { createClient, createAdminClient } from '@/lib/supabase/server'
import { LIMITS } from '@/config/limits'
import { rateLimit, rateLimitResponse } from '@/lib/rate-limit'

export async function GET() {
  try {
    const supabase = await createClient()

    // Get current user
    const { data: { user }, error: authError } = await supabase.auth.getUser()

    if (authError || !user) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      )
    }

    // Get user's profile to check role
    const { data: profile } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .single()

    const isAdmin = profile?.role === 'people_ops_admin'

    // Build query - admin sees all, HM sees only their own
    let query = supabase
      .from('job_requisitions')
      .select(`
        *,
        form_schemas (*)
      `)
      .order('created_at', { ascending: false })

    // If not admin, filter by user_id
    if (!isAdmin) {
      query = query.eq('user_id', user.id)
    }

    const { data, error } = await query

    if (error) throw error

    return NextResponse.json({ requisitions: data || [] })
  } catch (error) {
    console.error('Error fetching requisitions:', error)
    return NextResponse.json(
      { error: 'Failed to fetch requisitions' },
      { status: 500 }
    )
  }
}

export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient()

    // Get current user
    const { data: { user }, error: authError } = await supabase.auth.getUser()

    if (authError || !user) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      )
    }

    const rl = await rateLimit({
      key: `requisitions:user:${user.id}`,
      limit: LIMITS.REQUISITIONS_PER_USER_HOUR,
      windowSeconds: LIMITS.RATE_LIMIT_WINDOW_SECONDS,
    })
    if (!rl.ok) {
      return rateLimitResponse(rl.retryAfter)
    }

    const body = await request.json()
    const { title, department, hiring_manager, jd_text, salary_min, salary_max, booking_link } = body

    if (!title || !department || !hiring_manager) {
      return NextResponse.json(
        { error: 'Title, department, and hiring manager are required' },
        { status: 400 }
      )
    }

    // Validate salary fields (mandatory)
    if (salary_min === undefined || salary_min === '' || salary_max === undefined || salary_max === '') {
      return NextResponse.json(
        { error: 'Salary range (minimum and maximum) is required' },
        { status: 400 }
      )
    }

    const salaryMinNum = parseInt(salary_min)
    const salaryMaxNum = parseInt(salary_max)

    if (isNaN(salaryMinNum) || isNaN(salaryMaxNum)) {
      return NextResponse.json(
        { error: 'Salary values must be valid numbers' },
        { status: 400 }
      )
    }

    if (salaryMinNum > salaryMaxNum) {
      return NextResponse.json(
        { error: 'Minimum salary cannot exceed maximum salary' },
        { status: 400 }
      )
    }

    if (salaryMinNum < 0 || salaryMaxNum < 0) {
      return NextResponse.json(
        { error: 'Salary values cannot be negative' },
        { status: 400 }
      )
    }

    if (!booking_link || !booking_link.trim()) {
      return NextResponse.json({ error: 'Interview booking link is required' }, { status: 400 })
    }
    try { new URL(booking_link) } catch {
      return NextResponse.json({ error: 'Booking link must be a valid URL' }, { status: 400 })
    }

    // Use admin client to bypass RLS for insert (since we're setting user_id manually)
    const adminClient = createAdminClient()

    const { data, error } = await adminClient
      .from('job_requisitions')
      .insert({
        title,
        department,
        hiring_manager,
        jd_text,
        status: 'pending',
        user_id: user.id, // Associate with current user
        salary_min: salaryMinNum,
        salary_max: salaryMaxNum,
        booking_link: booking_link || null,
      })
      .select()
      .single()

    if (error) throw error

    return NextResponse.json({ requisition: data })
  } catch (error) {
    console.error('Error creating requisition:', error)
    return NextResponse.json(
      { error: 'Failed to create requisition' },
      { status: 500 }
    )
  }
}
