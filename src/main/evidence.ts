// What the evidence page shows: the engine's own reading of the saved history, next to the words it was based on.
import { needsFollowUp, readConcept, type ConceptState, type Question, type Reasoning, type Situation, type Taught } from '../core/evidence.ts'
import { methodClaim, methodResults } from '../core/methods.ts'
import type { Store } from './store.ts'

export type Shown = {
  id: string
  at: number
  question: Question
  text: string
  yours: { answer: string; why: string }
  words: string
  answer: 'right' | 'wrong' | 'blank'
  reasoning: Reasoning
  hints: number
  later: boolean
  sure: boolean
  /** Novyte asked about this one and is still waiting, so it says nothing yet. */
  waiting: boolean
  /** The teaching that came just before it. */
  taught?: Taught['method']
  chance: number
}
export type Evidence = {
  courseId: string
  title: string
  ideas: (Pick<ConceptState, 'status' | 'proof' | 'dueAt'> & { id: string; name: string; answers: Shown[] })[]
  methods: ReturnType<typeof methodResults>
  claims: (NonNullable<ReturnType<typeof methodClaim>> & { situation: Situation })[]
}

export function readEvidence(store: Store, courseId: string): Evidence {
  const { title, concepts } = store.course(courseId)
  const events = store.events(courseId)
  return {
    courseId,
    title,
    ideas: concepts.map(({ id, name }) => {
      const { status, proof, dueAt, attempts } = readConcept(events, id)
      const answers = attempts.map((a, i): Shown => {
        const item = store.item(a.itemId)
        const { answer, why, more, words } = item.response!
        return {
          id: a.itemId,
          at: a.at,
          question: a.question,
          text: item.text,
          yours: { answer, why: [why, more].filter(Boolean).join('\n') },
          words,
          answer: a.answer,
          reasoning: a.reasoning,
          hints: a.hints,
          later: a.later,
          sure: a.sure,
          waiting: needsFollowUp(a),
          taught: a.after === attempts[i - 1]?.after ? undefined : a.after?.method,
          chance: a.chance,
        }
      })
      return { id, name, status, proof, dueAt, answers }
    }),
    methods: methodResults(events, concepts),
    claims: (['newIdea', 'misconception', 'slip'] as const).flatMap((situation) => {
      const claim = methodClaim(events, concepts, concepts[0].subject, situation)
      return claim ? [{ ...claim, situation }] : []
    }),
  }
}
