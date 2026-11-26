import { NextResponse } from 'next/server'
import { createClient, createAdminClient } from '@/lib/supabase/server'
import type { SupabaseClient } from '@supabase/supabase-js'

export type AppRole = 'hiring_manager' | 'people_ops_admin'

export async function requireUser(): Promise<
  | { user: { id: string }; supabase: Awaited<ReturnType<typeof createClient>>; response: null }
  | { user: null; supabase: null; response: NextResponse }
> {
  const supabase = await createClient()
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser()

  if (error || !user) {
    return {
      user: null,
      supabase: null,
      response: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }),
    }
  }

  return { user, supabase, response: null }
}

export async function getRole(userId: string): Promise<AppRole | null> {
  const adminClient = createAdminClient()
  const { data: profile } = await adminClient
    .from('profiles')
    .select('role')
    .eq('id', userId)
    .single()

  const role = profile?.role
  if (role === 'hiring_manager' || role === 'people_ops_admin') {
    return role
  }
  return null
}

export async function assertOwnsApplication(
  adminClient: SupabaseClient,
  userId: string,
  role: AppRole,
  applicationId: string
): Promise<{ ok: true } | { ok: false; response: NextResponse }> {
  if (role === 'people_ops_admin') {
    return { ok: true }
  }

  const { data: app } = await adminClient
    .from('applications')
    .select(`
      form_schemas!inner (
        job_requisitions!inner (user_id)
      )
    `)
    .eq('id', applicationId)
    .single()

  const requisition = (
    app?.form_schemas as unknown as { job_requisitions: { user_id: string } } | undefined
  )?.job_requisitions

  if (!requisition || requisition.user_id !== userId) {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Forbidden' }, { status: 403 }),
    }
  }

  return { ok: true }
}

export async function assertOwnsRequisition(
  adminClient: SupabaseClient,
  userId: string,
  role: AppRole,
  requisitionId: string
): Promise<{ ok: true } | { ok: false; response: NextResponse }> {
  if (role === 'people_ops_admin') {
    return { ok: true }
  }

  const { data: requisition } = await adminClient
    .from('job_requisitions')
    .select('user_id')
    .eq('id', requisitionId)
    .single()

  if (!requisition || requisition.user_id !== userId) {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Forbidden' }, { status: 403 }),
    }
  }

  return { ok: true }
}