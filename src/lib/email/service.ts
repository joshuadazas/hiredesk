import sgMail from '@sendgrid/mail'
import { brand, brandAccentColor, hiringTeamSignature } from '@/config/brand'

const FROM_EMAIL = process.env.SENDGRID_FROM_EMAIL || 'noreply@hiredesk.com'
const APP_URL = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'
const SANDBOX = process.env.SENDGRID_SANDBOX_MODE === 'true'

function initSendGrid() {
  const apiKey = process.env.SENDGRID_API_KEY
  if (!apiKey) {
    throw new Error('SENDGRID_API_KEY environment variable is not set')
  }
  sgMail.setApiKey(apiKey)
}

function supportContactHtml(): string {
  return `Please do not reply to this email — for any issues, contact us at <a href="mailto:${brand.supportEmail}">${brand.supportEmail}</a>.`
}

export async function sendVideoRequestEmail(
  application: {
    applicant_name: string
    applicant_email: string
    video_token: string
  },
  jobTitle: string
): Promise<void> {
  initSendGrid()

  const videoUrl = `${APP_URL}/video/${application.video_token}`

  await sgMail.send({
    to: application.applicant_email,
    from: { email: FROM_EMAIL, name: brand.productName },
    subject: `Next step: Video introduction for ${jobTitle}`,
    html: `
      <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto;">
        <h2>Hi ${application.applicant_name},</h2>
        <p>Thank you for applying for the <strong>${jobTitle}</strong> position. We were impressed with your application and would like to learn more about you.</p>
        <p>As a next step, we'd like you to record a short video introduction (2-3 minutes). This helps our hiring team get to know you better.</p>
        <p style="margin: 24px 0;">
          <a href="${videoUrl}" style="background-color: #2563eb; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; font-weight: 600;">
            Record Your Video
          </a>
        </p>
        <p style="color: #6b7280; font-size: 14px;">This link expires in 48 hours. ${supportContactHtml()}</p>
        <p>Best regards,<br/>${hiringTeamSignature()}</p>
      </div>
    `,
    mailSettings: SANDBOX ? { sandboxMode: { enable: true } } : undefined,
  })
}

export async function sendInterviewSchedulingEmail(
  application: {
    applicant_name: string
    applicant_email: string
  },
  jobTitle: string,
  hiringManagerName: string,
  bookingLink: string
): Promise<void> {
  initSendGrid()

  await sgMail.send({
    to: application.applicant_email,
    from: { email: FROM_EMAIL, name: brand.productName },
    subject: `Interview invitation: ${jobTitle}`,
    html: `
      <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto;">
        <h2>Hi ${application.applicant_name},</h2>
        <p>Great news! We'd like to invite you to interview for the <strong>${jobTitle}</strong> position with <strong>${hiringManagerName}</strong>.</p>
        <p>Please use the link below to schedule your interview at a time that works for you.</p>
        <p style="margin: 24px 0;">
          <a href="${bookingLink}" style="background-color: ${brandAccentColor}; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; font-weight: 600;">
            Schedule Your Interview
          </a>
        </p>
        <p style="color: #6b7280; font-size: 14px;">Please schedule within 5 business days. ${supportContactHtml().replace('issues', 'questions')}</p>
        <p>Best regards,<br/>${hiringTeamSignature()}</p>
      </div>
    `,
    mailSettings: SANDBOX ? { sandboxMode: { enable: true } } : undefined,
  })
}

export async function sendChroInterviewEmail(
  application: {
    applicant_name: string
    applicant_email: string
  },
  jobTitle: string,
  bookingLink: string
): Promise<void> {
  initSendGrid()

  await sgMail.send({
    to: application.applicant_email,
    from: { email: FROM_EMAIL, name: brand.productName },
    subject: `Final interview: ${jobTitle} - CHRO Meeting`,
    html: `
      <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto;">
        <h2>Hi ${application.applicant_name},</h2>
        <p>Congratulations! You've progressed to the final stage of the interview process for the <strong>${jobTitle}</strong> position.</p>
        <p>We'd like to schedule a meeting with our Chief Human Resources Officer (CHRO). This is the final step before a hiring decision is made.</p>
        <p style="margin: 24px 0;">
          <a href="${bookingLink}" style="background-color: ${brandAccentColor}; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; font-weight: 600;">
            Schedule CHRO Meeting
          </a>
        </p>
        <p style="color: #6b7280; font-size: 14px;">Please schedule within 3 business days. ${supportContactHtml().replace('issues', 'questions')}</p>
        <p>Best regards,<br/>${hiringTeamSignature()}</p>
      </div>
    `,
    mailSettings: SANDBOX ? { sandboxMode: { enable: true } } : undefined,
  })
}

export async function sendRejectionEmail(
  application: {
    applicant_name: string
    applicant_email: string
  },
  jobTitle: string
): Promise<void> {
  initSendGrid()

  await sgMail.send({
    to: application.applicant_email,
    from: { email: FROM_EMAIL, name: brand.productName },
    subject: `Update on your application for ${jobTitle}`,
    html: `
      <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto;">
        <h2>Hi ${application.applicant_name},</h2>
        <p>Thank you for taking the time to go through our process and for the energy you put into your application. We truly appreciate the effort and the thoughtfulness you showed along the way.</p>
        <p>It was great getting to know you, and we're grateful you considered being part of ${brand.companyName}.</p>
        <p>Wishing you the best in what's ahead.</p>
        <p>${hiringTeamSignature()}</p>
        <p style="color: #6b7280; font-size: 14px;">${supportContactHtml().replace('issues', 'questions')}</p>
      </div>
    `,
    mailSettings: SANDBOX ? { sandboxMode: { enable: true } } : undefined,
  })
}