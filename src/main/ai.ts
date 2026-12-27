// One schema-checked request to ChatGPT on the user's plan.
// Limits of this route: https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations
import OpenAI from 'openai'
import { z } from 'zod'

export type AiErrorKind = 'limit' | 'reconnect' | 'not_eligible' | 'unavailable' | 'unsupported' | 'bad_output'

export class AiError extends Error {
  kind: AiErrorKind
  constructor(kind: AiErrorKind, message: string) {
    super(message)
    this.kind = kind
  }
}

export type Ask<T> = {
  model: string
  instructions: string
  input: string
  name: string
  schema: z.ZodType<T>
  effort?: 'low' | 'medium' | 'high'
  webSearch?: boolean
}

export type Answer<T> = { data: T; inputTokens: number; outputTokens: number; ms: number; searches: number }

export function createAi({ token, baseURL = 'https://api.openai.com/v1' }: { token: () => Promise<string>; baseURL?: string }) {
  async function models(): Promise<{ slug: string; name: string }[]> {
    const response = await fetch(`${baseURL}/models`, {
      headers: { authorization: `Bearer ${await token()}` },
      signal: AbortSignal.timeout(30_000),
    }).catch((error) => {
      throw toAiError(error)
    })
    if (!response.ok) throw kindFrom(response.status, undefined, (await response.text()).slice(0, 300))
    const body = (await response.json()) as { models?: { slug: string; display_name?: string; visibility?: string }[] }
    return (body.models ?? []).filter((m) => m.visibility === 'list').map((m) => ({ slug: m.slug, name: m.display_name ?? m.slug }))
  }

  async function ask<T>(request: Ask<T>): Promise<Answer<T>> {
    const first = await send(request)
    const parsed = parse(request.schema, first.text)
    if (parsed.success) return { ...first, data: parsed.data }
    const second = await send(request)
    const retried = parse(request.schema, second.text)
    if (!retried.success) throw new AiError('bad_output', `ChatGPT returned an unusable ${request.name}.`)
    return {
      data: retried.data,
      inputTokens: first.inputTokens + second.inputTokens,
      outputTokens: first.outputTokens + second.outputTokens,
      ms: first.ms + second.ms,
      searches: first.searches + second.searches,
    }
  }

  async function send<T>(request: Ask<T>) {
    const apiKey = await token()
    const { $schema: _, ...schema } = z.toJSONSchema(request.schema)
    const started = performance.now()
    let text = ''
    let searches = 0
    try {
      const client = new OpenAI({ apiKey, baseURL, maxRetries: 0, timeout: 180_000 })
      const stream = await client.responses.create({
        model: request.model,
        instructions: request.instructions,
        input: [{ role: 'user', content: request.input }],
        text: { format: { type: 'json_schema', name: request.name, schema, strict: true } },
        ...(request.effort && { reasoning: { effort: request.effort } }),
        ...(request.webSearch && { tools: [{ type: 'web_search' as const }] }),
        store: false,
        stream: true,
      })
      for await (const event of stream) {
        if (event.type === 'response.output_text.delta') text += event.delta
        else if (event.type === 'response.output_item.done' && event.item.type === 'web_search_call') searches++
        else if (event.type === 'response.failed') throw kindFrom(undefined, event.response.error?.code, event.response.error?.message)
        else if (event.type === 'response.incomplete') throw new AiError('bad_output', 'ChatGPT stopped before finishing.')
        else if (event.type === 'error') throw kindFrom(undefined, event.code ?? undefined, event.message)
        else if (event.type === 'response.completed') {
          const usage = event.response.usage
          return { text, searches, inputTokens: usage?.input_tokens ?? 0, outputTokens: usage?.output_tokens ?? 0, ms: Math.round(performance.now() - started) }
        }
      }
    } catch (error) {
      throw toAiError(error)
    }
    throw new AiError('unavailable', 'The connection to ChatGPT dropped before the answer finished.')
  }

  return { models, ask }
}

export type Ai = Pick<ReturnType<typeof createAi>, 'ask'>

function parse<T>(schema: z.ZodType<T>, text: string) {
  try {
    return schema.safeParse(JSON.parse(text))
  } catch {
    return { success: false as const }
  }
}

function toAiError(error: unknown): Error {
  if (error instanceof AiError) return error
  // Errors that arrive partway through an answer have a code but no status.
  if (error instanceof OpenAI.APIError && (error.status || error.code)) return kindFrom(error.status, error.code ?? undefined, error.message, error.param ?? undefined)
  if (error instanceof OpenAI.APIError || error instanceof TypeError || (error as Error)?.name === 'TimeoutError') {
    return new AiError('unavailable', 'Could not reach ChatGPT.')
  }
  return error as Error
}

function kindFrom(status?: number, code?: string, message = '', param?: string): AiError {
  const detail = [status, code, param, message].filter(Boolean).join(' ')
  if (code === 'subscription_sharing_usage_limit_exceeded' || status === 429) return new AiError('limit', detail)
  if (code === 'subscription_sharing_invalid_user' || status === 401) return new AiError('reconnect', detail)
  if (code === 'subscription_sharing_unsupported_capability' || status === 400) return new AiError('unsupported', detail)
  if (status === 403 || code === 'subscription_sharing_user_not_eligible') return new AiError('not_eligible', detail)
  return new AiError('unavailable', detail)
}
