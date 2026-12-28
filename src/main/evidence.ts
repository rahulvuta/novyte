// What the evidence page shows: the engine's own reading of the saved history, next to the words it was based on.
import { needsFollowUp, readConcept, type ConceptState, type Question, type Reasoning, type Situation, type Taught } from '../core/evidence.ts'
import { methodClaim, outcomes, tally, type Outcome } from '../core/methods.ts'
import type { Home } from './bridge.ts'
import type { Store } from './store.ts'
import { explained } from './tasks/read-answer.ts'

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
  rephrased: boolean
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
  subject: string
  /** From every course in this subject. */
  methods: ReturnType<typeof tally>
  claims: (NonNullable<ReturnType<typeof methodClaim>> & { situation: Situation })[]
}

/** How teaching went in every course but this one. */
export const elsewhere = (store: Store, courseId: string): Outcome[] =>
  store.courses().flatMap(({ id }) => (id === courseId ? [] : outcomes(store.events(id), store.course(id).concepts)))

export function readEvidence(store: Store, courseId: string): Evidence {
  const { title, concepts } = store.course(courseId)
  const events = store.events(courseId)
  const { subject } = concepts[0]
  const results = [...elsewhere(store, courseId), ...outcomes(events, concepts)]
  return {
    courseId,
    title,
    ideas: concepts.map(({ id, name }) => {
      const { status, proof, dueAt, attempts } = readConcept(events, id)
      const answers = attempts.map((a, i): Shown => {
        const item = store.item(a.itemId)
        const { answer, words } = item.response!
        return {
          id: a.itemId,
          at: a.at,
          question: a.question,
          text: item.text,
          yours: { answer, why: explained(item.response!) },
          words,
          answer: a.answer,
          reasoning: a.reasoning,
          hints: a.hints,
          later: a.later,
          sure: a.sure,
          rephrased: a.rephrased,
          waiting: needsFollowUp(a),
          taught: a.after === attempts[i - 1]?.after ? undefined : a.after?.method,
          chance: a.chance,
        }
      })
      return { id, name, status, proof, dueAt, answers }
    }),
    subject,
    methods: tally(results.filter((r) => r.subject === subject)),
    claims: (['newIdea', 'misconception', 'slip'] as const).flatMap((situation) => {
      const claim = methodClaim(results, subject, situation)
      return claim ? [{ ...claim, situation }] : []
    }),
  }
}

/** How each course stands, and which ideas are due to be checked again. */
export function readHome(store: Store, now: number): Pick<Home, 'courses' | 'due'> {
  const all = store.courses().map(({ id, title }) => {
    const events = store.events(id)
    const ideas = store.course(id).concepts.map((c) => ({ name: c.name, dueAt: readConcept(events, c.id).dueAt }))
    const due = ideas.filter((i) => i.dueAt !== undefined && i.dueAt <= now).sort((a, b) => a.dueAt! - b.dueAt!)
    // Only an idea the student has shown has a day to be checked again.
    return { id, title, ideas: ideas.length, shown: ideas.filter((i) => i.dueAt !== undefined).length, due }
  })
  const [first, ...others] = all.filter((c) => c.due.length).sort((a, b) => a.due[0].dueAt! - b.due[0].dueAt!)
  return {
    courses: all.map(({ id, title, ideas, shown }) => ({ id, title, ideas, shown })),
    due: first && { courseId: first.id, title: first.title, ideas: first.due.map((i) => i.name), more: others.length },
  }
}
