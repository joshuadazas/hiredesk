import type { SupabaseClient } from '@supabase/supabase-js'

export type OpenFormDenyReason = 'not_found' | 'unpublished' | 'closed'

export type OpenFormResult =
  | {
      ok: true
      formSchema: {
        id: string
        is_published: boolean
        slug: string
      }
      requisition: { status: string }
    }
  | { ok: false; reason: OpenFormDenyReason }

export async function getOpenFormById(
  supabase: SupabaseClient,
  formSchemaId: string
): Promise<OpenFormResult> {
  const { data, error } = await supabase
    .from('form_schemas')
    .select(`
      id,
      is_published,
      slug,
      job_requisitions!inner ( status )
    `)
    .eq('id', formSchemaId)
    .single()

  if (error || !data) {
    return { ok: false, reason: 'not_found' }
  }

  const requisition = data.job_requisitions as unknown as { status: string }

  if (!data.is_published) {
    return { ok: false, reason: 'unpublished' }
  }

  if (requisition.status === 'closed') {
    return { ok: false, reason: 'closed' }
  }

  return {
    ok: true,
    formSchema: {
      id: data.id,
      is_published: data.is_published,
      slug: data.slug,
    },
    requisition,
  }
}

export async function getOpenFormBySlug(
  supabase: SupabaseClient,
  slug: string
): Promise<OpenFormResult & { job_title?: string; department?: string; schema?: unknown }> {
  const { data, error } = await supabase
    .from('form_schemas')
    .select(`
      id,
      slug,
      job_title,
      department,
      schema,
      is_published,
      job_requisitions!inner ( status )
    `)
    .eq('slug', slug)
    .single()

  if (error || !data) {
    return { ok: false, reason: 'not_found' }
  }

  const requisition = data.job_requisitions as unknown as { status: string }

  if (requisition.status === 'closed') {
    return { ok: false, reason: 'closed' }
  }

  if (!data.is_published) {
    return { ok: false, reason: 'unpublished' }
  }

  return {
    ok: true,
    formSchema: {
      id: data.id,
      is_published: data.is_published,
      slug: data.slug,
    },
    requisition,
    job_title: data.job_title,
    department: data.department,
    schema: data.schema,
  }
}