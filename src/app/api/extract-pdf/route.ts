// DEPRECATED: PDF upload feature excluded from v1 (2026-01-14)
// Kept for potential future re-implementation
// See: Notion spec US-03 - https://www.notion.so/ontopai/2e74648927368083868dc1264f715706

import { NextRequest, NextResponse } from 'next/server'

const LLAMA_CLOUD_API_URL = 'https://api.cloud.llamaindex.ai/api/v1/parsing'

interface LlamaParseJobResponse {
  id: string
  status: string
}

interface LlamaParseStatusResponse {
  id: string
  status: 'PENDING' | 'SUCCESS' | 'ERROR' | 'CANCELLED'
  error_message?: string
}

interface LlamaParseResultResponse {
  text?: string
  markdown?: string
}

async function uploadFile(buffer: Buffer, filename: string, apiKey: string): Promise<string> {
  const formData = new FormData()
  // Convert Buffer to Uint8Array for Blob compatibility
  const uint8Array = new Uint8Array(buffer)
  const blob = new Blob([uint8Array], { type: 'application/pdf' })
  formData.append('file', blob, filename)

  const response = await fetch(`${LLAMA_CLOUD_API_URL}/upload`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${apiKey}`,
      'Accept': 'application/json',
    },
    body: formData,
  })

  if (!response.ok) {
    const errorText = await response.text()
    throw new Error(`Upload failed: ${response.status} - ${errorText}`)
  }

  const data: LlamaParseJobResponse = await response.json()
  return data.id
}

async function waitForCompletion(jobId: string, apiKey: string, maxAttempts = 90): Promise<void> {
  // Poll the job status endpoint until completion (up to 3 minutes with 2s intervals)
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const response = await fetch(`${LLAMA_CLOUD_API_URL}/job/${jobId}`, {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Accept': 'application/json',
      },
    })

    if (!response.ok) {
      const errorText = await response.text()
      throw new Error(`Status check failed: ${response.status} - ${errorText}`)
    }

    const data: LlamaParseStatusResponse = await response.json()
    console.log(`Job ${jobId} status: ${data.status} (attempt ${attempt + 1})`)

    if (data.status === 'SUCCESS') {
      return // Job completed successfully
    } else if (data.status === 'ERROR') {
      throw new Error(`Parsing failed: ${data.error_message || 'Unknown error'}`)
    } else if (data.status === 'CANCELLED') {
      throw new Error('Parsing was cancelled')
    }

    // Still PENDING, wait 2 seconds before polling again
    await new Promise(resolve => setTimeout(resolve, 2000))
  }

  throw new Error('Parsing timed out after 3 minutes')
}

async function getResult(jobId: string, apiKey: string): Promise<string> {
  // Get the text result
  const response = await fetch(`${LLAMA_CLOUD_API_URL}/job/${jobId}/result/text`, {
    method: 'GET',
    headers: {
      'Authorization': `Bearer ${apiKey}`,
      'Accept': 'application/json',
    },
  })

  if (!response.ok) {
    // Try markdown endpoint as fallback
    const mdResponse = await fetch(`${LLAMA_CLOUD_API_URL}/job/${jobId}/result/markdown`, {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Accept': 'application/json',
      },
    })

    if (!mdResponse.ok) {
      const errorText = await mdResponse.text()
      throw new Error(`Failed to get results: ${mdResponse.status} - ${errorText}`)
    }

    const mdData: LlamaParseResultResponse = await mdResponse.json()
    return mdData.markdown || ''
  }

  const data: LlamaParseResultResponse = await response.json()
  return data.text || ''
}

export async function POST(request: NextRequest) {
  try {
    const apiKey = process.env.LLAMA_CLOUD_API_KEY
    
    if (!apiKey) {
      return NextResponse.json(
        { error: 'LlamaParse API key not configured. Please add LLAMA_CLOUD_API_KEY to your environment variables.' },
        { status: 500 }
      )
    }

    const formData = await request.formData()
    const file = formData.get('file') as File

    if (!file) {
      return NextResponse.json({ error: 'No file provided' }, { status: 400 })
    }

    // Convert file to buffer
    const bytes = await file.arrayBuffer()
    const buffer = Buffer.from(bytes)

    console.log(`Processing PDF: ${file.name} (${buffer.length} bytes)`)

    // Step 1: Upload file and get job ID
    const jobId = await uploadFile(buffer, file.name, apiKey)
    console.log(`LlamaParse job created: ${jobId}`)

    // Step 2: Poll for job completion
    await waitForCompletion(jobId, apiKey)
    console.log(`Job ${jobId} completed successfully`)

    // Step 3: Get the result
    const text = await getResult(jobId, apiKey)
    console.log(`Extraction complete: ${text.length} characters`)

    return NextResponse.json({
      text,
      success: true
    })
  } catch (error) {
    console.error('PDF extraction error:', error)
    const message = error instanceof Error ? error.message : 'Unknown error'
    return NextResponse.json(
      { error: `Failed to extract PDF: ${message}` },
      { status: 500 }
    )
  }
}
