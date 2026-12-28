// The only messages the window may send, and what it gets back.
import { z } from 'zod'
import type { Evidence } from './evidence.ts'
import type { Screen } from './lesson.ts'

const id = z.string().max(100)
const text = z.string().max(100_000)
const minutes = z.number().int().min(5).max(180)

export const messages = {
  home: z.tuple([]),
  signIn: z.tuple([]),
  signOut: z.tuple([]),
  usage: z.tuple([]),
  save: z.tuple([]),
  erase: z.tuple([]),
  zoom: z.tuple([z.number().min(1).max(1.5)]),
  evidence: z.tuple([id]),
  create: z.tuple([text, minutes]),
  start: z.tuple([id, minutes]),
  review: z.tuple([id]),
  next: z.tuple([id]),
  act: z.tuple([
    id,
    id,
    z.discriminatedUnion('type', [
      z.object({ type: z.literal('answer'), answer: text, why: text }),
      z.object({ type: z.literal('more'), text }),
      z.object({ type: z.literal('hint') }),
      z.object({ type: z.literal('read') }),
      z.object({ type: z.literal('anotherWay') }),
      z.object({ type: z.literal('looksWrong'), about: z.enum(['lesson', 'answer']) }),
      z.object({ type: z.literal('rephrase'), text }),
      z.object({ type: z.literal('setAside') }),
      z.object({ type: z.literal('keepGoing') }),
    ]),
  ]),
  draft: z.tuple([id, id, z.object({ answer: text, why: text })]),
}

/** The course whose ideas have waited longest to be checked again, and how many more courses are waiting. */
export type Due = { courseId: string; title: string; ideas: string[]; more: number }
export type Home = { due?: Due; email: string | null; signedIn: boolean; courses: { id: string; title: string; ideas: number; shown: number }[]; /** Signed out here, but OpenAI didn't confirm it. */ unconfirmed?: boolean }
type Replies = { home: Home; signIn: Home; signOut: Home; usage: void; /** False when the student changed their mind. */ save: boolean; erase: Home; zoom: void; evidence: Evidence; create: Screen; start: Screen; review: Screen; next: Screen; act: Screen; draft: void }
export type Name = keyof typeof messages
export type Args<N extends Name> = z.infer<(typeof messages)[N]>
export type Handlers = { [N in Name]: (...args: Args<N>) => Promise<Replies[N]> }
/** Errors cross to the window as plain data, because Electron drops everything but their message. */
export type Reply<N extends Name> = { ok: true; value: Replies[N] } | { ok: false; kind: string; message: string }
export type Bridge = <N extends Name>(name: N, ...args: Args<N>) => Promise<Reply<N>>

export async function answerMessage(handlers: Handlers, name: unknown, args: unknown): Promise<Reply<Name>> {
  const known = typeof name === 'string' && Object.hasOwn(messages, name) ? messages[name as Name].safeParse(args) : undefined
  if (!known?.success) return { ok: false, kind: 'invalid_message', message: 'That request was not understood.' }
  try {
    return { ok: true, value: await (handlers[name as Name] as (...a: unknown[]) => Promise<never>)(...known.data) }
  } catch (error) {
    return { ok: false, kind: (error as { kind?: string }).kind ?? 'other', message: (error as Error).message }
  }
}
