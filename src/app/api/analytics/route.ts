import { NextResponse } from 'next/server'
import { createClient, createAdminClient } from '@/lib/supabase/server'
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

    const isAdmin = role === 'people_ops_admin'
    const adminClient = createAdminClient()

    let openRolesQuery = adminClient.from('job_requisitions').select('id, title').neq('status', 'closed')

    if (!isAdmin) {
      openRolesQuery = openRolesQuery.eq('user_id', user.id)
    }

    const { data: openRoles, error: rolesError } = await openRolesQuery

    if (rolesError) {
      throw rolesError
    }

    let rankedAppsQuery = adminClient
      .from('applications')
      .select(`
        id,
        ai_match_tier,
        ai_score,
        form_schemas!inner (
          job_title,
          requisition_id,
          job_requisitions!inner ( user_id )
        )
      `)
      .eq('ranking_status', 'completed')

    if (!isAdmin) {
      rankedAppsQuery = rankedAppsQuery.eq('form_schemas.job_requisitions.user_id', user.id)
    }

    const { data: rankedApps, error: appsError } = await rankedAppsQuery

    if (appsError) {
      throw appsError
    }

    const totalOpenRoles = openRoles?.length ?? 0
    const totalCandidates = rankedApps?.length ?? 0
    const avgPerRole = totalOpenRoles > 0 ? Math.round(totalCandidates / totalOpenRoles) : 0

    const tierCounts: Record<string, number> = {
      'Top Match': 0,
      'Good Fit': 0,
      Average: 0,
      'Low Fit': 0,
    }

    const byRoleMap: Record<
      string,
      { job_title: string; tiers: Record<string, number>; total: number }
    > = {}

    for (const app of rankedApps ?? []) {
      const tier = (app.ai_match_tier as string) || 'Low Fit'
      if (tier in tierCounts) {
        tierCounts[tier]++
      }

      const formSchema = app.form_schemas as unknown as {
        job_title: string
        requisition_id: string
      }
      const jobTitle = formSchema?.job_title ?? 'Unknown'

      if (!byRoleMap[jobTitle]) {
        byRoleMap[jobTitle] = {
          job_title: jobTitle,
          tiers: { 'Top Match': 0, 'Good Fit': 0, Average: 0, 'Low Fit': 0 },
          total: 0,
        }
      }
      byRoleMap[jobTitle].tiers[tier in tierCounts ? tier : 'Low Fit']++
      byRoleMap[jobTitle].total++
    }

    const pctTopMatch =
      totalCandidates > 0 ? Math.round((tierCounts['Top Match'] / totalCandidates) * 100) : 0
    const pctGoodFit =
      totalCandidates > 0 ? Math.round((tierCounts['Good Fit'] / totalCandidates) * 100) : 0

    const byRole = Object.values(byRoleMap).sort((a, b) => b.total - a.total)

    let highestQualityRole = ''
    let highestQualityPct = 0
    for (const roleEntry of byRole) {
      if (roleEntry.total === 0) continue
      const qualityPct = Math.round(
        ((roleEntry.tiers['Top Match'] + roleEntry.tiers['Good Fit']) / roleEntry.total) * 100
      )
      if (qualityPct > highestQualityPct) {
        highestQualityPct = qualityPct
        highestQualityRole = roleEntry.job_title
      }
    }

    const pctGoodOrBetter =
      totalCandidates > 0
        ? Math.round(
            ((tierCounts['Top Match'] + tierCounts['Good Fit']) / totalCandidates) * 100
          )
        : 0

    return NextResponse.json({
      stats: {
        totalOpenRoles,
        totalCandidates,
        avgPerRole,
        pctTopMatch,
        pctGoodFit,
      },
      byRole: byRole.map((r) => ({
        job_title: r.job_title,
        'Top Match': r.tiers['Top Match'],
        'Good Fit': r.tiers['Good Fit'],
        Average: r.tiers.Average,
        'Low Fit': r.tiers['Low Fit'],
        total: r.total,
      })),
      distribution: [
        { name: 'Top Match', value: tierCounts['Top Match'] },
        { name: 'Good Fit', value: tierCounts['Good Fit'] },
        { name: 'Average', value: tierCounts.Average },
        { name: 'Low Fit', value: tierCounts['Low Fit'] },
      ],
      highlights: {
        highestQualityRole,
        highestQualityPct,
        pctGoodOrBetter,
      },
    })
  } catch (error) {
    console.error('Analytics API error:', error)
    return NextResponse.json({ error: 'Failed to fetch analytics data' }, { status: 500 })
  }
}