import { google } from 'googleapis'

function getDriveFolderId(): string {
  const id = process.env.GOOGLE_DRIVE_FOLDER_ID
  if (!id) {
    throw new Error('GOOGLE_DRIVE_FOLDER_ID environment variable is not set')
  }
  return id
}

const HEADERS = [
  'Name',
  'LinkedIn',
  'Email',
  'AI Score',
  'Video Score',
  'Segment',
  'Status',
  'HM Comments',
]

function getAuth() {
  const keyJson = process.env.GOOGLE_SERVICE_ACCOUNT_KEY
  if (!keyJson) {
    throw new Error('GOOGLE_SERVICE_ACCOUNT_KEY environment variable is not set')
  }
  const credentials = JSON.parse(keyJson)
  return new google.auth.GoogleAuth({
    credentials,
    scopes: ['https://www.googleapis.com/auth/spreadsheets', 'https://www.googleapis.com/auth/drive'],
  })
}

/**
 * Creates a new Google Spreadsheet for a job requisition's hiring pipeline.
 * Returns the spreadsheet ID.
 */
export async function createPipelineSpreadsheet(jobTitle: string): Promise<string> {
  const auth = getAuth()
  const drive = google.drive({ version: 'v3', auth })
  const sheets = google.sheets({ version: 'v4', auth })

  // Create spreadsheet via Drive API (directly in folder)
  // This works around a known Google issue where service accounts
  // can no longer create spreadsheets via the Sheets API directly.
  const fileResponse = await drive.files.create({
    supportsAllDrives: true,
    requestBody: {
      name: `Hiring Pipeline - ${jobTitle}`,
      mimeType: 'application/vnd.google-apps.spreadsheet',
      parents: [getDriveFolderId()],
    },
  })

  const spreadsheetId = fileResponse.data.id
  if (!spreadsheetId) {
    throw new Error('Failed to create spreadsheet: no ID returned')
  }

  // Add headers and format via Sheets API
  await sheets.spreadsheets.batchUpdate({
    spreadsheetId,
    requestBody: {
      requests: [
        // Rename default sheet to "Pipeline"
        {
          updateSheetProperties: {
            properties: { sheetId: 0, title: 'Pipeline' },
            fields: 'title',
          },
        },
        // Freeze header row
        {
          updateSheetProperties: {
            properties: {
              sheetId: 0,
              gridProperties: { frozenRowCount: 1 },
            },
            fields: 'gridProperties.frozenRowCount',
          },
        },
        // Bold header row
        {
          repeatCell: {
            range: { sheetId: 0, startRowIndex: 0, endRowIndex: 1 },
            cell: { userEnteredFormat: { textFormat: { bold: true } } },
            fields: 'userEnteredFormat.textFormat.bold',
          },
        },
      ],
    },
  })

  // Write header values
  await sheets.spreadsheets.values.update({
    spreadsheetId,
    range: 'Pipeline!A1:H1',
    valueInputOption: 'RAW',
    requestBody: { values: [HEADERS] },
  })

  return spreadsheetId
}

/**
 * Appends or updates a row in the pipeline spreadsheet for an application.
 * Returns the row number of the synced row.
 */
export async function syncToGoogleSheets(
  application: {
    applicant_name: string
    applicant_email: string
    responses: Record<string, unknown>
    ai_score: number | null
    ai_match_tier: string | null
    video_score: number | null
    application_status: string
    sheets_row_id: number | null
  },
  spreadsheetId: string
): Promise<number> {
  const auth = getAuth()
  const sheets = google.sheets({ version: 'v4', auth })

  // Extract LinkedIn from responses
  const linkedin = extractLinkedIn(application.responses)

  const statusLabel = formatStatusLabel(application.application_status)

  if (application.sheets_row_id) {
    // Update existing row — columns A-G only, preserve HM Comments (column H)
    const rowData = [
      application.applicant_name,
      linkedin,
      application.applicant_email,
      application.ai_score?.toString() ?? '',
      application.video_score?.toString() ?? '',
      application.ai_match_tier ?? '',
      statusLabel,
    ]
    const range = `Pipeline!A${application.sheets_row_id}:G${application.sheets_row_id}`
    await sheets.spreadsheets.values.update({
      spreadsheetId,
      range,
      valueInputOption: 'RAW',
      requestBody: { values: [rowData] },
    })
    return application.sheets_row_id
  }

  // Append new row (includes empty HM Comments column)
  const rowData = [
    application.applicant_name,
    linkedin,
    application.applicant_email,
    application.ai_score?.toString() ?? '',
    application.video_score?.toString() ?? '',
    application.ai_match_tier ?? '',
    statusLabel,
    '', // HM Comments - left empty for manual entry
  ]
  const appendResponse = await sheets.spreadsheets.values.append({
    spreadsheetId,
    range: 'Pipeline!A:H',
    valueInputOption: 'RAW',
    insertDataOption: 'INSERT_ROWS',
    requestBody: { values: [rowData] },
  })

  // Parse row number from updated range (e.g., "Pipeline!A5:H5" → 5)
  const updatedRange = appendResponse.data.updates?.updatedRange ?? ''
  const rowMatch = updatedRange.match(/(\d+)/)
  return rowMatch ? parseInt(rowMatch[1], 10) : 0
}

const STATUS_LABELS: Record<string, string> = {
  application_received: 'Application Received',
  video_requested: 'Video Requested',
  video_submitted: 'Video Submitted',
  hm_interview: 'HM Interview',
  business_case: 'Business Case',
  chro_interview: 'CHRO Interview',
  rejected: 'Rejected',
  hired: 'Hired',
}

function formatStatusLabel(status: string): string {
  return STATUS_LABELS[status] ?? status
}

function extractLinkedIn(responses: Record<string, unknown>): string {
  // Check common field patterns for LinkedIn URL
  for (const [key, value] of Object.entries(responses)) {
    if (typeof value === 'string' && (key.toLowerCase().includes('linkedin') || value.includes('linkedin.com'))) {
      return value
    }
  }
  return ''
}
