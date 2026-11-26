import { brand, brandAccentColor, hiringTeamSignature } from '@/config/brand'

const APP_URL = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/** Returns href-safe http(s) URL or null. */
export function safeBookingHref(raw: string): string | null {
  try {
    const u = new URL(raw)
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null
    return u.href
  } catch {
    return null
  }
}

function supportContactHtml(): string {
  const email = escapeHtml(brand.supportEmail)
  return `Please do not reply to this email — for any issues, contact us at <a href="mailto:${email}">${email}</a>.`
}

export type EmailTemplateId =
  | 'video_request'
  | 'interview_invite'
  | 'chro_interview'
  | 'rejection'

export interface RenderedEmail {
  subject: string
  html: string
  action_url: string | null
}

export function renderVideoRequestEmail(
  applicantName: string,
  jobTitle: string,
  videoToken: string
): RenderedEmail {
  const name = escapeHtml(applicantName)
  const title = escapeHtml(jobTitle)
  const videoUrl = `${APP_URL}/video/${encodeURIComponent(videoToken)}`

  return {
    subject: `Next step: Video introduction for ${jobTitle}`,
    action_url: videoUrl,
    html: `
      <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto;">
        <h2>Hi ${name},</h2>
        <p>Thank you for applying for the <strong>${title}</strong> position. We were impressed with your application and would like to learn more about you.</p>
        <p>As a next step, we'd like you to record a short video introduction (2-3 minutes). This helps our hiring team get to know you better.</p>
        <p style="margin: 24px 0;">
          <a href="${videoUrl}" style="background-color: #2563eb; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; font-weight: 600;">
            Record Your Video
          </a>
        </p>
        <p style="color: #6b7280; font-size: 14px;">This link expires in 48 hours. ${supportContactHtml()}</p>
        <p>Best regards,<br/>${escapeHtml(hiringTeamSignature())}</p>
      </div>
    `,
  }
}

export function renderInterviewSchedulingEmail(
  applicantName: string,
  jobTitle: string,
  hiringManagerName: string,
  bookingLink: string
): RenderedEmail {
  const name = escapeHtml(applicantName)
  const title = escapeHtml(jobTitle)
  const hm = escapeHtml(hiringManagerName)
  const href = safeBookingHref(bookingLink)
  const buttonHref = href ?? '#'

  return {
    subject: `Interview invitation: ${jobTitle}`,
    action_url: href,
    html: `
      <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto;">
        <h2>Hi ${name},</h2>
        <p>Great news! We'd like to invite you to interview for the <strong>${title}</strong> position with <strong>${hm}</strong>.</p>
        <p>Please use the link below to schedule your interview at a time that works for you.</p>
        <p style="margin: 24px 0;">
          <a href="${buttonHref}" style="background-color: ${brandAccentColor}; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; font-weight: 600;">
            Schedule Your Interview
          </a>
        </p>
        <p style="color: #6b7280; font-size: 14px;">Please schedule within 5 business days. ${supportContactHtml().replace('issues', 'questions')}</p>
        <p>Best regards,<br/>${escapeHtml(hiringTeamSignature())}</p>
      </div>
    `,
  }
}

export function renderChroInterviewEmail(
  applicantName: string,
  jobTitle: string,
  bookingLink: string
): RenderedEmail {
  const name = escapeHtml(applicantName)
  const title = escapeHtml(jobTitle)
  const href = safeBookingHref(bookingLink)
  const buttonHref = href ?? '#'

  return {
    subject: `Final interview: ${jobTitle} - CHRO Meeting`,
    action_url: href,
    html: `
      <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto;">
        <h2>Hi ${name},</h2>
        <p>Congratulations! You've progressed to the final stage of the interview process for the <strong>${title}</strong> position.</p>
        <p>We'd like to schedule a meeting with our Chief Human Resources Officer (CHRO). This is the final step before a hiring decision is made.</p>
        <p style="margin: 24px 0;">
          <a href="${buttonHref}" style="background-color: ${brandAccentColor}; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; font-weight: 600;">
            Schedule CHRO Meeting
          </a>
        </p>
        <p style="color: #6b7280; font-size: 14px;">Please schedule within 3 business days. ${supportContactHtml().replace('issues', 'questions')}</p>
        <p>Best regards,<br/>${escapeHtml(hiringTeamSignature())}</p>
      </div>
    `,
  }
}

export function renderRejectionEmail(applicantName: string, jobTitle: string): RenderedEmail {
  const name = escapeHtml(applicantName)
  const company = escapeHtml(brand.companyName)

  return {
    subject: `Update on your application for ${jobTitle}`,
    action_url: null,
    html: `
      <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto;">
        <h2>Hi ${name},</h2>
        <p>Thank you for taking the time to go through our process and for the energy you put into your application. We truly appreciate the effort and the thoughtfulness you showed along the way.</p>
        <p>It was great getting to know you, and we're grateful you considered being part of ${company}.</p>
        <p>Wishing you the best in what's ahead.</p>
        <p>${escapeHtml(hiringTeamSignature())}</p>
        <p style="color: #6b7280; font-size: 14px;">${supportContactHtml().replace('issues', 'questions')}</p>
      </div>
    `,
  }
}