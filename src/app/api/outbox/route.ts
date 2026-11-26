import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { getRole } from '@/lib/auth/guards'

export async function GET() {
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
    if (!role) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const { data, error } = await supabase
      .from('email_outbox')
      .select(
        'id, created_at, template, to_email, to_name, subject, html, action_url, status, provider, error, application_id'
      )
      .order('created_at', { ascending: false })
      .limit(100)

    if (error) throw error

    return NextResponse.json({ rows: data ?? [] })
  } catch (error) {
    console.error('Error fetching outbox:', error)
    return NextResponse.json({ error: 'Failed to fetch outbox' }, { status: 500 })
  }
}