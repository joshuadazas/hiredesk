'use client'

import { useAuth } from '@/lib/auth-context'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { Loader2, Users, Briefcase, TrendingUp, Star, Award } from 'lucide-react'
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
} from 'recharts'

interface AnalyticsData {
  stats: {
    totalOpenRoles: number
    totalCandidates: number
    avgPerRole: number
    pctTopMatch: number
    pctGoodFit: number
  }
  byRole: {
    job_title: string
    'Top Match': number
    'Good Fit': number
    Average: number
    'Low Fit': number
    total: number
  }[]
  distribution: { name: string; value: number }[]
  highlights: {
    highestQualityRole: string
    highestQualityPct: number
    pctGoodOrBetter: number
  }
}

const TIER_COLORS: Record<string, string> = {
  'Top Match': '#6366f1',
  'Good Fit': '#f472b6',
  'Average': '#fda4af',
  'Low Fit': '#9ca3af',
}

export default function AnalyticsPage() {
  const { profile, isLoading: authLoading } = useAuth()
  const router = useRouter()
  const [data, setData] = useState<AnalyticsData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!authLoading && profile?.role !== 'people_ops_admin') {
      router.push('/dashboard')
    }
  }, [authLoading, profile, router])

  useEffect(() => {
    if (authLoading || profile?.role !== 'people_ops_admin') return

    async function fetchAnalytics() {
      try {
        const res = await fetch('/api/analytics')
        if (!res.ok) throw new Error('Failed to load analytics')
        const json = await res.json()
        setData(json)
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Something went wrong')
      } finally {
        setLoading(false)
      }
    }

    fetchAnalytics()
  }, [authLoading, profile])

  if (authLoading || loading) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
      </div>
    )
  }

  if (error) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
        <div className="bg-white rounded-xl border border-red-200 p-6 text-center">
          <p className="text-red-600 font-medium">{error}</p>
        </div>
      </div>
    )
  }

  if (!data) return null

  const { stats, byRole, distribution, highlights } = data

  const statCards = [
    { label: 'Total Open Roles', value: stats.totalOpenRoles, icon: Briefcase, color: 'text-indigo-600', bg: 'bg-indigo-50' },
    { label: 'Total Candidates', value: stats.totalCandidates, icon: Users, color: 'text-pink-600', bg: 'bg-pink-50' },
    { label: 'Avg per Role', value: stats.avgPerRole, icon: TrendingUp, color: 'text-emerald-600', bg: 'bg-emerald-50' },
    { label: '% Top Match', value: `${stats.pctTopMatch}%`, icon: Star, color: 'text-indigo-600', bg: 'bg-indigo-50' },
    { label: '% Good Fit', value: `${stats.pctGoodFit}%`, icon: Award, color: 'text-pink-600', bg: 'bg-pink-50' },
  ]

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Candidate Analytics</h1>
        <p className="text-sm text-gray-500 mt-1">
          Quality distribution across all open roles
        </p>
      </div>

      {/* Stat cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
        {statCards.map((card) => (
          <div
            key={card.label}
            className="bg-white rounded-xl border border-gray-200 p-5 shadow-sm"
          >
            <div className="flex items-center gap-2 mb-3">
              <div className={`w-8 h-8 rounded-lg ${card.bg} flex items-center justify-center`}>
                <card.icon className={`w-4 h-4 ${card.color}`} />
              </div>
            </div>
            <p className="text-2xl font-bold text-gray-900">{card.value}</p>
            <p className="text-xs text-gray-500 mt-1">{card.label}</p>
          </div>
        ))}
      </div>

      {/* Charts section */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Stacked bar chart */}
        <div className="lg:col-span-2 bg-white rounded-xl border border-gray-200 p-6 shadow-sm">
          <h2 className="text-sm font-semibold text-gray-900 mb-4">Candidates by Role</h2>
          {byRole.length === 0 ? (
            <p className="text-sm text-gray-400 text-center py-12">No ranked candidates yet</p>
          ) : (
            <ResponsiveContainer width="100%" height={Math.max(250, byRole.length * 50)}>
              <BarChart data={byRole} layout="vertical" margin={{ left: 20, right: 20 }}>
                <XAxis type="number" tick={{ fontSize: 12 }} />
                <YAxis
                  type="category"
                  dataKey="job_title"
                  width={160}
                  tick={{ fontSize: 12 }}
                />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="Top Match" stackId="a" fill={TIER_COLORS['Top Match']} radius={[0, 0, 0, 0]} />
                <Bar dataKey="Good Fit" stackId="a" fill={TIER_COLORS['Good Fit']} />
                <Bar dataKey="Average" stackId="a" fill={TIER_COLORS['Average']} />
                <Bar dataKey="Low Fit" stackId="a" fill={TIER_COLORS['Low Fit']} radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>

        {/* Donut chart + highlights */}
        <div className="space-y-6">
          <div className="bg-white rounded-xl border border-gray-200 p-6 shadow-sm">
            <h2 className="text-sm font-semibold text-gray-900 mb-4">Tier Distribution</h2>
            {stats.totalCandidates === 0 ? (
              <p className="text-sm text-gray-400 text-center py-12">No data</p>
            ) : (
              <>
                <ResponsiveContainer width="100%" height={200}>
                  <PieChart>
                    <Pie
                      data={distribution}
                      cx="50%"
                      cy="50%"
                      innerRadius={55}
                      outerRadius={80}
                      dataKey="value"
                      paddingAngle={2}
                    >
                      {distribution.map((entry) => (
                        <Cell key={entry.name} fill={TIER_COLORS[entry.name]} />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
                {/* Legend */}
                <div className="grid grid-cols-2 gap-2 mt-4">
                  {distribution.map((entry) => (
                    <div key={entry.name} className="flex items-center gap-2 text-xs">
                      <span
                        className="w-3 h-3 rounded-full shrink-0"
                        style={{ backgroundColor: TIER_COLORS[entry.name] }}
                      />
                      <span className="text-gray-600">{entry.name}</span>
                      <span className="font-semibold text-gray-900 ml-auto">{entry.value}</span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>

          {/* Highlight cards */}
          {highlights.highestQualityRole && (
            <div className="bg-white rounded-xl border border-gray-200 p-5 shadow-sm">
              <p className="text-xs text-gray-500 mb-1">Highest Quality Role</p>
              <p className="text-sm font-semibold text-gray-900">{highlights.highestQualityRole}</p>
              <p className="text-xs text-indigo-600 mt-1">{highlights.highestQualityPct}% Good Fit or better</p>
            </div>
          )}

          <div className="bg-white rounded-xl border border-gray-200 p-5 shadow-sm">
            <p className="text-xs text-gray-500 mb-1">Key Insight</p>
            <p className="text-sm font-semibold text-gray-900">
              {highlights.pctGoodOrBetter}% of all candidates
            </p>
            <p className="text-xs text-gray-500 mt-1">are rated Good Fit or better</p>
          </div>
        </div>
      </div>
    </div>
  )
}
