import { LIMITS } from '@/config/limits'
import { aiDailyKey, rateLimit } from '@/lib/rate-limit'

export class AiBudgetExhaustedError extends Error {
  constructor() {
    super('demo AI budget reached for today')
    this.name = 'AiBudgetExhaustedError'
  }
}

/** Global daily AI call cap (spec 02). Call before each `generateObject`. */
export async function assertAiBudget(): Promise<void> {
  const rl = await rateLimit({
    key: aiDailyKey(),
    limit: LIMITS.AI_DAILY_CALL_CAP,
    windowSeconds: LIMITS.AI_DAILY_WINDOW_SECONDS,
  })
  if (!rl.ok) {
    throw new AiBudgetExhaustedError()
  }
}

export function logAiUsage(
  task: string,
  modelId: string,
  usage: { inputTokens?: number; outputTokens?: number } | undefined,
  latencyMs: number
): void {
  console.info(
    JSON.stringify({
      event: 'ai_call',
      task,
      model: modelId,
      inputTokens: usage?.inputTokens,
      outputTokens: usage?.outputTokens,
      latencyMs,
    })
  )
}

export function isAnthropicCreditsError(error: unknown): boolean {
  if (!(error instanceof Error)) return false
  const msg = error.message.toLowerCase()
  return msg.includes('credit balance') || msg.includes('insufficient credit')
}

export function isRetryableAiApiError(error: unknown): boolean {
  if (!(error instanceof Error) || error.name !== 'AI_APICallError') {
    return false
  }
  const statusCode = (error as Error & { statusCode?: number }).statusCode
  return statusCode === 429 || statusCode === 529
}