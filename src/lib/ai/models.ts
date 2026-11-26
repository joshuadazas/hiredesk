import { anthropic } from '@ai-sdk/anthropic'

const DEFAULT_MODEL = process.env.ANTHROPIC_MODEL ?? 'claude-haiku-5-5'

export type AiTask = 'form' | 'ranking'

function providerOptionsFor(modelId: string) {
  if (!/-5-/.test(modelId)) {
    return undefined
  }
  const effort = process.env.ANTHROPIC_EFFORT ?? 'low'
  return { anthropic: { effort } as const }
}

export function assertAnthropicApiKey(): void {
  if (!process.env.ANTHROPIC_API_KEY?.trim()) {
    throw new AnthropicConfigError('ANTHROPIC_API_KEY is not set')
  }
}

export class AnthropicConfigError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'AnthropicConfigError'
  }
}

export function modelFor(task: AiTask) {
  assertAnthropicApiKey()
  const id =
  (task === 'form' ? process.env.ANTHROPIC_MODEL_FORM : process.env.ANTHROPIC_MODEL_RANKING) ||
    DEFAULT_MODEL
  return {
    id,
    model: anthropic(id),
    providerOptions: providerOptionsFor(id),
  }
}