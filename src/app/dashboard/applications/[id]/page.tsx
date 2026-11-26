'use client'

import { useState, useEffect } from 'react'
import { useParams } from 'next/navigation'
import Link from 'next/link'
import {
  Loader2,
  ArrowLeft,
  Sparkles,
  Video,
  MessageSquare,
  Shield,
  FileText,
  AlertTriangle,
  ExternalLink,
  ChevronDown,
  CheckCircle2,
  AlertCircle,
  XCircle,
  HelpCircle,
  Wrench,
  PenTool,
  DollarSign,
  BarChart3,
} from 'lucide-react'
import type {
  ApplicationStatus,
  AIReasoningData,
  TextEvidenceAssessment,
  ToolAssessment,
} from '@/types/database'
import { features } from '@/config/features'

// Raw shape from the video analysis API
interface RawVideoAnalysis {
  error: string | null
  success: boolean
  profile: string
  transcript: string
  pronunciation_metrics: {
    Fluency: number | null
    Overall: number | null
    Prosody: number | null
    Accuracy: number | null
  }
}

// ---------- Helpers ----------

const TIER_STYLES: Record<string, { bg: string; text: string }> = {
  'Top Match': { bg: 'bg-emerald-50', text: 'text-emerald-700' },
  'Good Fit': { bg: 'bg-blue-50', text: 'text-blue-700' },
  'Average': { bg: 'bg-amber-50', text: 'text-amber-700' },
  'Low Fit': { bg: 'bg-red-50', text: 'text-red-700' },
}

const STATUS_STYLES: Record<ApplicationStatus, { bg: string; text: string; label: string }> = {
  application_received: { bg: 'bg-gray-100',    text: 'text-gray-600',    label: 'Application Received' },
  video_requested:      { bg: 'bg-gray-100',    text: 'text-gray-600',    label: 'Video Requested' },
  video_submitted:      { bg: 'bg-purple-100',  text: 'text-purple-700',  label: 'Video Submitted' },
  hm_interview:         { bg: 'bg-yellow-100',  text: 'text-yellow-700',  label: 'HM Interview' },
  business_case:        { bg: 'bg-blue-100',    text: 'text-blue-700',    label: 'Business Case' },
  chro_interview:       { bg: 'bg-emerald-100', text: 'text-emerald-700', label: 'CHRO Interview' },
  rejected:             { bg: 'bg-red-50',      text: 'text-red-600',     label: 'Rejected' },
  hired:                { bg: 'bg-green-100',   text: 'text-green-800',   label: 'Hired' },
}

const EVIDENCE_STYLES: Record<string, { icon: typeof CheckCircle2; color: string; bg: string }> = {
  Strong: { icon: CheckCircle2, color: 'text-emerald-500', bg: 'bg-emerald-50' },
  Moderate: { icon: AlertCircle, color: 'text-amber-500', bg: 'bg-amber-50' },
  Weak: { icon: AlertTriangle, color: 'text-orange-500', bg: 'bg-orange-50' },
  None: { icon: XCircle, color: 'text-red-500', bg: 'bg-red-50' },
}

function getInitials(name: string): string {
  return name
    .split(' ')
    .map(w => w[0])
    .join('')
    .toUpperCase()
    .slice(0, 2)
}

function formatDate(dateStr: string): string {
  return new Date(dateStr).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

// ---------- Circular Score Ring ----------

function ScoreRing({ score, size = 120 }: { score: number; size?: number }) {
  const strokeWidth = 8
  const radius = (size - strokeWidth) / 2
  const circumference = 2 * Math.PI * radius
  const offset = circumference - (score / 100) * circumference
  const color =
    score >= 75 ? '#10b981' : score >= 50 ? '#f59e0b' : '#ef4444'

  return (
    <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="#f3f4f6"
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className="transition-all duration-700"
        />
      </svg>
      <div className="absolute inset-0 flex items-center justify-center">
        <span className="text-3xl font-bold text-gray-900">{score}</span>
      </div>
    </div>
  )
}

// ---------- Progress Bar ----------

function ProgressBar({ label, value, total, color = 'bg-[#4F46E5]' }: { label: string; value: number; total: number; color?: string }) {
  const pct = total > 0 ? (value / total) * 100 : 0
  return (
    <div>
      <div className="flex justify-between text-sm mb-1">
        <span className="text-gray-600">{label}</span>
        <span className="font-medium text-gray-900">{value}/{total}</span>
      </div>
      <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-500 ${color}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  )
}

// ---------- Component Score Bar ----------

function ComponentScoreBar({ label, score, icon }: { label: string; score: number; icon: React.ReactNode }) {
  const color =
    score >= 75 ? 'bg-emerald-500' : score >= 50 ? 'bg-amber-500' : 'bg-red-500'
  const textColor =
    score >= 75 ? 'text-emerald-600' : score >= 50 ? 'text-amber-600' : 'text-red-600'

  return (
    <div className="flex items-center gap-3">
      <div className="flex items-center gap-1.5 w-32 flex-shrink-0">
        {icon}
        <span className="text-xs text-gray-600">{label}</span>
      </div>
      <div className="flex-1 h-2 bg-gray-100 rounded-full overflow-hidden">
        <div className={`h-full rounded-full transition-all duration-500 ${color}`} style={{ width: `${score}%` }} />
      </div>
      <span className={`text-sm font-semibold w-8 text-right ${textColor}`}>{score}</span>
    </div>
  )
}

// ---------- Score Card (for video) ----------

function ScoreCard({ label, score, icon }: { label: string; score: number; icon: React.ReactNode }) {
  const color =
    score >= 75 ? 'text-emerald-600' : score >= 50 ? 'text-amber-600' : 'text-red-600'
  const bgColor =
    score >= 75 ? 'bg-emerald-50' : score >= 50 ? 'bg-amber-50' : 'bg-red-50'

  return (
    <div className={`rounded-xl p-4 text-center ${bgColor}`}>
      <div className="flex items-center justify-center gap-1 mb-2 text-gray-500">
        {icon}
        <span className="text-xs font-medium">{label}</span>
      </div>
      <span className={`text-2xl font-bold ${color}`}>{score}</span>
    </div>
  )
}

// ---------- Video Analysis Section ----------

function VideoAnalysisSection({ videoData, videoUrl }: { videoData: RawVideoAnalysis | null; videoUrl: string | null }) {
  const [showTranscript, setShowTranscript] = useState(false)
  const metrics = videoData?.pronunciation_metrics

  if (!features.videoScoring) {
    return (
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-6">
        <h2 className="text-sm font-semibold text-gray-900 mb-4 flex items-center gap-2">
          <Video className="w-4 h-4 text-purple-600" />
          Candidate Video
        </h2>
        {videoUrl ? (
          <div className="space-y-4">
            <video
              src={videoUrl}
              controls
              className="w-full max-h-[360px] rounded-lg bg-black"
              preload="metadata"
            />
            <a
              href={videoUrl}
              target="_blank"
              rel="noopener noreferrer"
              download
              className="inline-flex items-center gap-1.5 text-sm text-[#4F46E5] hover:text-[#4338CA] font-medium transition-colors"
            >
              <ExternalLink className="w-4 h-4" />
              Download video
            </a>
          </div>
        ) : (
          <div className="text-center py-8">
            <Video className="w-8 h-8 text-gray-300 mx-auto mb-2" />
            <p className="text-sm text-gray-400">No video submitted</p>
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-6">
      <h2 className="text-sm font-semibold text-gray-900 mb-4 flex items-center gap-2">
        <Video className="w-4 h-4 text-purple-600" />
        Video Analysis
      </h2>

      {videoData ? (
        <div className="space-y-5">
          {/* Pronunciation Metrics */}
          {metrics && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {metrics.Overall != null && (
                <ScoreCard label="Overall" score={Math.round(metrics.Overall)} icon={<Video className="w-3 h-3" />} />
              )}
              {metrics.Fluency != null && (
                <ScoreCard label="Fluency" score={Math.round(metrics.Fluency)} icon={<MessageSquare className="w-3 h-3" />} />
              )}
              {metrics.Accuracy != null && (
                <ScoreCard label="Accuracy" score={Math.round(metrics.Accuracy)} icon={<Shield className="w-3 h-3" />} />
              )}
              {metrics.Prosody != null && (
                <ScoreCard label="Prosody" score={Math.round(metrics.Prosody)} icon={<BarChart3 className="w-3 h-3" />} />
              )}
            </div>
          )}

          {/* Profile */}
          {videoData.profile && (
            <div>
              <p className="text-xs font-medium text-gray-500 mb-1">Profile</p>
              <p className="text-sm text-gray-700 leading-relaxed whitespace-pre-line">{videoData.profile}</p>
            </div>
          )}

          {/* Transcript (collapsible) */}
          {videoData.transcript && (
            <div>
              <button
                onClick={() => setShowTranscript(!showTranscript)}
                className="flex items-center gap-1.5 text-xs font-medium text-gray-500 hover:text-gray-700 transition-colors"
              >
                <ChevronDown className={`w-4 h-4 transition-transform ${showTranscript ? 'rotate-180' : ''}`} />
                {showTranscript ? 'Hide Transcript' : 'Show Transcript'}
              </button>
              {showTranscript && (
                <div className="mt-2 p-4 bg-gray-50 rounded-lg border border-gray-100">
                  <p className="text-sm text-gray-700 leading-relaxed">{videoData.transcript}</p>
                </div>
              )}
            </div>
          )}

          {/* Watch Video link */}
          {videoUrl && (
            <a
              href={videoUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-sm text-[#4F46E5] hover:text-[#4338CA] font-medium transition-colors"
            >
              <ExternalLink className="w-4 h-4" />
              Watch Video
            </a>
          )}
        </div>
      ) : (
        <div className="text-center py-8">
          <Video className="w-8 h-8 text-gray-300 mx-auto mb-2" />
          {videoUrl ? (
            <>
              <p className="text-sm text-gray-400 mb-3">Video submitted. Analysis pending.</p>
              <a
                href={videoUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-sm text-[#4F46E5] hover:text-[#4338CA] font-medium transition-colors"
              >
                <ExternalLink className="w-4 h-4" />
                Watch Video
              </a>
            </>
          ) : (
            <p className="text-sm text-gray-400">No video submitted</p>
          )}
        </div>
      )}
    </div>
  )
}

// ---------- Evidence Assessment Card ----------

function EvidenceCard({ assessment }: { assessment: TextEvidenceAssessment }) {
  const style = EVIDENCE_STYLES[assessment.evidenceLevel] || EVIDENCE_STYLES.None
  const Icon = style.icon

  return (
    <div className="bg-white rounded-lg border border-gray-200 p-4">
      <div className="flex items-start gap-3">
        <Icon className={`w-5 h-5 flex-shrink-0 mt-0.5 ${style.color}`} />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h4 className="text-sm font-semibold text-gray-900">{assessment.requirement}</h4>
            <span className={`inline-flex text-[10px] font-semibold px-2 py-0.5 rounded-full uppercase tracking-wide ${
              assessment.importance === 'Critical'
                ? 'bg-red-100 text-red-700'
                : 'bg-gray-100 text-gray-500'
            }`}>
              {assessment.importance}
            </span>
          </div>
          <p className="text-xs text-gray-400 mt-0.5">Evidence: {assessment.evidenceLevel}</p>
          {assessment.quote && (
            <div className="mt-2">
              <p className="text-xs font-medium text-gray-500 mb-0.5">Quote</p>
              <p className="text-sm text-gray-700 italic border-l-2 border-gray-200 pl-3">&ldquo;{assessment.quote}&rdquo;</p>
            </div>
          )}
          {assessment.analysis && (
            <div className="mt-2">
              <p className="text-xs font-medium text-gray-500 mb-0.5">Analysis</p>
              <p className="text-sm text-gray-600">{assessment.analysis}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

// ---------- Tool Assessment Card ----------

function ToolCard({ tool }: { tool: ToolAssessment }) {
  const qualityColor =
    tool.textQuality === 'Specific' ? 'text-emerald-600 bg-emerald-50' :
    tool.textQuality === 'General' ? 'text-amber-600 bg-amber-50' :
    'text-gray-500 bg-gray-100'

  return (
    <div className="bg-white rounded-lg border border-gray-200 p-4">
      <div className="flex items-center justify-between mb-2">
        <h4 className="text-sm font-semibold text-gray-900">{tool.tool}</h4>
        <div className="flex items-center gap-2">
          <span className={`inline-flex text-[10px] font-semibold px-2 py-0.5 rounded-full ${qualityColor}`}>
            {tool.textQuality}
          </span>
          <div className="flex items-center gap-0.5">
            {Array.from({ length: 5 }, (_, i) => (
              <div
                key={i}
                className={`w-2 h-2 rounded-full ${i < tool.selfRating ? 'bg-[#4F46E5]' : 'bg-gray-200'}`}
              />
            ))}
          </div>
        </div>
      </div>
      {tool.quote && (
        <p className="text-sm text-gray-700 italic border-l-2 border-gray-200 pl-3 mt-1">&ldquo;{tool.quote}&rdquo;</p>
      )}
      {tool.analysis && (
        <p className="text-xs text-gray-500 mt-2">{tool.analysis}</p>
      )}
    </div>
  )
}

// ---------- Main Component ----------

interface ApplicationDetail {
  id: string
  created_at: string
  applicant_email: string
  applicant_name: string
  responses: Record<string, unknown>
  ai_score: number | null
  ai_reasoning: AIReasoningData | null
  ai_match_tier: string | null
  ranking_status: string
  video_url: string | null
  video_analysis: RawVideoAnalysis | null
  video_score: number | null
  application_status: ApplicationStatus
  form_schemas: {
    job_title: string
    department: string
    slug: string
    requisition_id: string
    job_requisitions: {
      title: string
      hiring_manager: string
      booking_link: string | null
    }
  }
}

export default function ApplicationDetailPage() {
  const { id } = useParams<{ id: string }>()
  const [application, setApplication] = useState<ApplicationDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    async function fetchApplication() {
      try {
        const res = await fetch(`/api/applications/${id}`)
        if (!res.ok) {
          const data = await res.json()
          throw new Error(data.error || 'Failed to fetch application')
        }
        const data = await res.json()
        setApplication(data.application)
      } catch (err) {
        setError(err instanceof Error ? err.message : 'An error occurred')
      } finally {
        setLoading(false)
      }
    }
    fetchApplication()
  }, [id])

  if (loading) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-gray-400" />
      </div>
    )
  }

  if (error || !application) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 text-center">
        <p className="text-gray-500">{error || 'Application not found'}</p>
        <Link href="/dashboard/applications" className="text-[#4F46E5] hover:underline text-sm mt-2 inline-block">
          Back to Applications
        </Link>
      </div>
    )
  }

  const aiData = application.ai_reasoning
  const videoData = application.video_analysis
  const statusStyle = STATUS_STYLES[application.application_status] || STATUS_STYLES.application_received
  const tierStyle = TIER_STYLES[application.ai_match_tier || '']

  // Compute critical vs nice-to-have from textEvidence
  const criticalAssessments = aiData?.analysis?.textEvidence?.filter(a => a.importance === 'Critical') || []
  const niceToHaveAssessments = aiData?.analysis?.textEvidence?.filter(a => a.importance === 'Nice to Have') || []
  const criticalMet = criticalAssessments.filter(a => a.evidenceLevel === 'Strong' || a.evidenceLevel === 'Moderate').length
  const niceToHaveMet = niceToHaveAssessments.filter(a => a.evidenceLevel === 'Strong' || a.evidenceLevel === 'Moderate').length

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      {/* Back link */}
      <Link
        href="/dashboard/applications"
        className="inline-flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-900 transition-colors mb-6"
      >
        <ArrowLeft className="w-4 h-4" />
        Back to Applications
      </Link>

      {/* Candidate Header Card */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-6 mb-6">
        <div className="flex items-center gap-4">
          <div className="w-14 h-14 rounded-full bg-brand/10 flex items-center justify-center text-brand font-bold text-lg flex-shrink-0">
            {getInitials(application.applicant_name)}
          </div>
          <div className="flex-1 min-w-0">
            <h1 className="text-xl font-bold text-gray-900">{application.applicant_name}</h1>
            <p className="text-sm text-gray-500">{application.applicant_email}</p>
            <p className="text-xs text-gray-400 mt-1">
              Applied {formatDate(application.created_at)} &middot; {application.form_schemas.job_title}
            </p>
          </div>
          <span className={`inline-flex items-center text-xs font-medium px-3 py-1.5 rounded-full ${statusStyle.bg} ${statusStyle.text}`}>
            {statusStyle.label}
          </span>
        </div>
      </div>

      {/* Score Overview */}
      {aiData && (
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-6 mb-6">
          <h2 className="text-sm font-semibold text-gray-900 mb-4 flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#4F46E5]" />
            AI Score Overview
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Left: Score ring + tier + summary */}
            <div className="flex items-center gap-6">
              <ScoreRing score={aiData.score} />
              <div>
                {tierStyle && (
                  <span className={`inline-flex items-center text-sm font-semibold px-3 py-1.5 rounded-full ${tierStyle.bg} ${tierStyle.text}`}>
                    {application.ai_match_tier}
                  </span>
                )}
                {aiData.recommendation && (
                  <span className={`ml-2 inline-flex text-xs font-medium px-2 py-1 rounded-full ${
                    aiData.recommendation === 'Move Forward' ? 'bg-emerald-100 text-emerald-700' :
                    aiData.recommendation === 'Maybe' ? 'bg-amber-100 text-amber-700' :
                    'bg-red-100 text-red-700'
                  }`}>
                    {aiData.recommendation}
                  </span>
                )}
                {aiData.summary && (
                  <p className="text-sm text-gray-600 mt-3 leading-relaxed">{aiData.summary}</p>
                )}
              </div>
            </div>

            {/* Right: Requirements met + component scores */}
            <div className="space-y-4 flex flex-col justify-center">
              <ProgressBar
                label="Critical Requirements"
                value={criticalMet}
                total={criticalAssessments.length}
                color="bg-[#4F46E5]"
              />
              <ProgressBar
                label="Nice-to-Have"
                value={niceToHaveMet}
                total={niceToHaveAssessments.length}
                color="bg-blue-400"
              />
              {aiData.components && (
                <div className="pt-2 border-t border-gray-100 space-y-2">
                  <ComponentScoreBar label="Text Evidence" score={aiData.components.textEvidence} icon={<FileText className="w-3 h-3 text-gray-400" />} />
                  <ComponentScoreBar label="Tool Proficiency" score={aiData.components.toolComposite} icon={<Wrench className="w-3 h-3 text-gray-400" />} />
                  <ComponentScoreBar label="Polish" score={aiData.components.polish} icon={<PenTool className="w-3 h-3 text-gray-400" />} />
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Salary Screening */}
      {aiData?.salaryScreening?.performed && (
        <div className={`rounded-xl border shadow-sm p-4 mb-6 flex items-center gap-3 ${
          aiData.salaryScreening.autoRejected
            ? 'bg-red-50 border-red-200'
            : aiData.salaryScreening.withinBudget
              ? 'bg-emerald-50 border-emerald-200'
              : 'bg-amber-50 border-amber-200'
        }`}>
          <DollarSign className={`w-5 h-5 flex-shrink-0 ${
            aiData.salaryScreening.autoRejected ? 'text-red-500' :
            aiData.salaryScreening.withinBudget ? 'text-emerald-500' : 'text-amber-500'
          }`} />
          <div>
            <p className={`text-sm font-medium ${
              aiData.salaryScreening.autoRejected ? 'text-red-700' :
              aiData.salaryScreening.withinBudget ? 'text-emerald-700' : 'text-amber-700'
            }`}>
              Salary Screening: {aiData.salaryScreening.reason}
            </p>
            {aiData.salaryScreening.autoRejected && (
              <p className="text-xs text-red-600 mt-0.5">Auto-rejected: exceeds budget by more than 10%</p>
            )}
          </div>
        </div>
      )}

      {/* Text Evidence Assessments */}
      {aiData?.analysis?.textEvidence && aiData.analysis.textEvidence.length > 0 && (
        <div className="mb-6">
          <h2 className="text-sm font-semibold text-gray-900 mb-3 flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-gray-500" />
            Requirement Assessments
            <span className="text-xs font-normal text-gray-400">
              ({aiData.metadata?.strongEvidence || 0} strong, {aiData.metadata?.moderateEvidence || 0} moderate, {aiData.metadata?.weakEvidence || 0} weak)
            </span>
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {aiData.analysis.textEvidence.map((assessment, i) => (
              <EvidenceCard key={i} assessment={assessment} />
            ))}
          </div>
        </div>
      )}

      {/* Tool Assessments */}
      {aiData?.analysis?.toolAssessments && aiData.analysis.toolAssessments.length > 0 && (
        <div className="mb-6">
          <h2 className="text-sm font-semibold text-gray-900 mb-3 flex items-center gap-2">
            <Wrench className="w-4 h-4 text-gray-500" />
            Tool Proficiency
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {aiData.analysis.toolAssessments.map((tool, i) => (
              <ToolCard key={i} tool={tool} />
            ))}
          </div>
        </div>
      )}

      {/* Polish Assessment */}
      {aiData?.analysis?.polish && (
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-5 mb-6">
          <h2 className="text-sm font-semibold text-gray-900 mb-3 flex items-center gap-2">
            <PenTool className="w-4 h-4 text-gray-500" />
            Writing Quality
            <span className={`ml-1 inline-flex text-[10px] font-semibold px-2 py-0.5 rounded-full uppercase tracking-wide ${
              aiData.analysis.polish.overallImpression === 'Polished' ? 'bg-emerald-100 text-emerald-700' :
              aiData.analysis.polish.overallImpression === 'Acceptable' ? 'bg-blue-100 text-blue-700' :
              aiData.analysis.polish.overallImpression === 'Needs Work' ? 'bg-amber-100 text-amber-700' :
              'bg-red-100 text-red-700'
            }`}>
              {aiData.analysis.polish.overallImpression}
            </span>
          </h2>
          {aiData.analysis.polish.deductions.length > 0 ? (
            <div className="space-y-2">
              {aiData.analysis.polish.deductions.map((d, i) => (
                <div key={i} className="flex items-start gap-2 text-sm">
                  <AlertTriangle className="w-4 h-4 text-amber-500 flex-shrink-0 mt-0.5" />
                  <div>
                    <span className="font-medium text-gray-700">{d.issue}</span>
                    <span className="text-gray-400 ml-1">(-{d.penalty} pts)</span>
                    <p className="text-xs text-gray-500 mt-0.5 italic">&ldquo;{d.example}&rdquo;</p>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-gray-500">No writing quality issues found.</p>
          )}
        </div>
      )}

      {/* No AI Data */}
      {!aiData && (
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-6 mb-6 text-center">
          <Sparkles className="w-8 h-8 text-gray-300 mx-auto mb-2" />
          <p className="text-sm text-gray-400">
            {application.ranking_status === 'processing' ? 'AI analysis in progress...' : 'No AI analysis available'}
          </p>
        </div>
      )}

      {/* Video Analysis Section */}
      <VideoAnalysisSection videoData={videoData} videoUrl={application.video_url} />
    </div>
  )
}
