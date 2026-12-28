// The app's own engine and lesson code, answering from recorded ChatGPT replies.
import { readEvidence } from '../main/evidence.ts'
import { createLesson, type Action, type Screen } from '../main/lesson.ts'
import type { Ai, Ask } from '../main/ai.ts'
import { NOTES, SAYS } from './students.ts'
import { memoryStore } from './store.ts'

export type Recorded = Record<string, unknown>

/** The same request always gets the same reply, so every path a visitor can take has to be recorded once. */
export function replyKey({ name, input, instructions }: Pick<Ask<unknown>, 'name' | 'input' | 'instructions'>): string {
  // Two ways of teaching ask with the same input. Only the instructions say which.
  const all = name === 'lesson' ? instructions + input : input
  let [a, b] = [0xdeadbeef, 0x41c6ce57]
  for (const letter of all) {
    const code = letter.codePointAt(0)!
    a = Math.imul(a ^ code, 2654435761)
    b = Math.imul(b ^ code, 1597334677)
  }
  return `${name} ${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}`
}

export const replay = (recorded: Recorded): Ai => ({
  async ask({ schema, ...request }) {
    const saved = recorded[replyKey(request)]
    if (!saved) throw Object.assign(new Error('This demo only has replies for the answers it offers. The app itself can do this.'), { kind: 'demo' })
    return { data: schema.parse(saved), inputTokens: 0, outputTokens: 0, ms: 0, searches: 0 }
  },
})

/** One visit. The clock barely moves, so leaving the page open doesn't use up the session. */
export async function openDemo(ai: Ai) {
  const store = memoryStore()
  const began = Date.now()
  let ticks = 0
  const lesson = createLesson({ store, ai, model: async () => 'recorded', now: () => began + 1000 * ticks++ })
  const offer = (screen: Screen): Screen => {
    const { step } = screen
    if (step?.kind !== 'question' && step?.kind !== 'followUp') return screen
    const samples = SAYS[step.kind === 'question' ? step.text : step.ask]
    // With only one thing to say, it is already written.
    return { ...screen, step: samples?.length === 1 ? { ...step, draft: samples[0] } : { ...step, samples } }
  }
  const settle = async (screen: Screen) => offer(screen.step ? screen : await lesson.next(screen.courseId))
  const first = await settle(await lesson.create(NOTES, 35))
  return {
    first,
    /** Up to the next step. Something that was never recorded changes nothing, so the visitor can try something else. */
    async act(stepId: string, action: Action) {
      const undo = store.checkpoint()
      try {
        return await settle(await lesson.act(first.courseId, stepId, action))
      } catch (error) {
        undo()
        throw error
      }
    },
    evidence: () => readEvidence(store, first.courseId),
  }
}
