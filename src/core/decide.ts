// Chooses the next step. No AI, clock or randomness, so the same history always gives the same decision.
import { isSlip, isSolid, needsFollowUp, readConcept, type ConceptEvent, type Event, type Method, type Question, type Situation } from './evidence.ts'
import { estimateMethods, outcomes, pickMethod, type Concept, type Estimate, type Outcome } from './methods.ts'

export type Course = {
  concepts: Concept[]
  testAt?: number
  /** How teaching went in the student's other courses. */
  elsewhere?: Outcome[]
}

/** Why each decision was made, in the words the student sees. */
export const REASONS = {
  timeUp: "That’s your time. Here’s what you showed today.",
  allDone: "You’ve shown you understand everything here.",
  reviewed: 'That’s everything that was due.',
  closing: "Before you stop, let’s see what stuck.",
  unclearAnswer: 'I want to be sure I understood your thinking.',
  askedForAnotherWay: "Let’s come at it a different way.",
  firstLook: "Let’s see what you already know.",
  justTaught: 'Now try one yourself.',
  misconception: "One idea is getting in the way. Let’s look at that.",
  notYet: "This one isn’t solid yet, so let’s work through it.",
  switchMethod: "That way of teaching isn’t helping, so let’s try a different one.",
  prerequisite: 'This depends on something earlier. Going back will make it easier.',
  stuck: 'This one is being stubborn. Keep going, or come back to it another day?',
  slip: 'Your thinking was right and something small went wrong. Try another.',
  repeatedSlip: "The same kind of slip came up twice, so let’s go through the steps.",
  neededHelp: 'You got there with a hint. Now try one without.',
  tryNewSetting: 'You have the idea. Can you use it somewhere new?',
  moreProof: 'Nearly there. One more to be sure.',
  reviewDue: "It’s been a while. Do you still remember this?",
} as const
export type Reason = keyof typeof REASONS

export type Decision = { reason: Reason; conceptId?: string; /** Positions in the history this was based on. */ evidence: number[] } & (
  | { move: 'finish' }
  | { move: 'followUp' }
  | { move: 'offerSetAside' }
  | { move: 'ask'; question: Question; hints: boolean }
  | { move: 'teach'; method: Method | 'repair'; situation: Situation; considered: Estimate[] }
)

const MINUTE = 60_000
const CLOSING_MINUTES = 5
const CLOSING_QUESTIONS = 2
const REVIEW_SHARE = 0.2
const MINUTES_PER_REVIEW = 2
const STUCK_AFTER = 3

const isAboutConcept = (e: Event): e is ConceptEvent => e.type !== 'sessionStarted' && e.type !== 'resumed'

/** Minutes left in the latest session, not counting time the app was closed. */
export function timeLeft(events: Event[], now: number): number {
  const start = events.findLastIndex((e) => e.type === 'sessionStarted')
  const session = events[start]
  if (session?.type !== 'sessionStarted') return 0
  const away = events.slice(start).reduce((sum, e) => sum + (e.type === 'resumed' ? e.away : 0), 0)
  return session.minutes - (now - session.at - away) / MINUTE
}

export function decide(course: Course, events: Event[], now: number): Decision {
  const start = events.findLastIndex((e) => e.type === 'sessionStarted')
  const session = events[start]
  if (session?.type !== 'sessionStarted') throw new Error('decide() needs a started session')
  const today = events.slice(start + 1).filter(isAboutConcept)
  const minutesLeft = timeLeft(events, now)

  const read = (id: string) => readConcept(events, id, course.testAt)
  const setAside = (id: string) => today.some((e) => e.type === 'chose' && e.choice === 'setAside' && e.conceptId === id)
  const done = (id: string) => ['verified', 'retained'].includes(read(id).status)
  const open = course.concepts.filter((c) => !setAside(c.id) && !done(c.id))

  if (minutesLeft <= 0) return { move: 'finish', reason: 'timeUp', evidence: [] }
  if (minutesLeft < CLOSING_MINUTES) return closing()

  const last = today.at(-1)
  const current = course.concepts.find((c) => c.id === last?.conceptId && !setAside(c.id))
  if (current) {
    const latest = read(current.id).attempts.at(-1)
    const asked = last?.type === 'chose' && last.choice === 'anotherWay'
    if (!done(current.id) || asked || (latest && needsFollowUp(latest))) return step(current)
  }

  // A review only carries on with ideas it has already touched, such as one the student turned out to have forgotten.
  const left = session.review ? open.filter((c) => today.some((e) => e.conceptId === c.id)) : open
  const due = course.concepts.filter((c) => !setAside(c.id) && (read(c.id).dueAt ?? Infinity) <= now)
  const reviewed = today.filter((e) => e.type === 'answered' && e.question === 'recall').length
  const reviewLimit = Math.floor((session.minutes * REVIEW_SHARE) / MINUTES_PER_REVIEW)
  if (due.length && (session.review || reviewed < reviewLimit || !open.length)) {
    due.sort((a, b) => read(a.id).dueAt! - read(b.id).dueAt!)
    return { move: 'ask', question: 'recall', hints: false, conceptId: due[0].id, reason: 'reviewDue', evidence: [] }
  }

  if (!left.length) return { move: 'finish', reason: session.review ? 'reviewed' : 'allDone', evidence: [] }
  const waiting = (c: Concept) => c.needs.some((id) => open.some((o) => o.id === id))
  const started = (c: Concept) => read(c.id).status === 'learning'
  left.sort((a, b) => +waiting(a) - +waiting(b) || +started(b) - +started(a) || b.importance - a.importance)
  return step(left[0])

  function closing(): Decision {
    const taught = [...new Set(today.filter((e) => e.type === 'taught' && !setAside(e.conceptId)).map((e) => e.conceptId))]
    const waiting = taught.filter((id) => {
      const work = today.filter((e) => e.conceptId === id)
      return !work.slice(work.findLastIndex((e) => e.type === 'taught')).some((e) => e.type === 'answered' && e.question === 'recall')
    })
    if (!waiting.length || taught.length - waiting.length >= CLOSING_QUESTIONS) return { move: 'finish', reason: 'timeUp', evidence: [] }
    return { move: 'ask', question: 'recall', hints: false, conceptId: waiting[0], reason: 'closing', evidence: [] }
  }

  function step(concept: Concept): Decision {
    const conceptId = concept.id
    const { attempts, proof } = read(conceptId)
    const latest = attempts.at(-1)
    const lastEvent = events.findLast((e): e is ConceptEvent => isAboutConcept(e) && e.conceptId === conceptId)
    const evidence = latest ? [latest.index] : []
    const ask = (question: Question, reason: Reason, hints = false): Decision => ({ move: 'ask', question, hints, conceptId, reason, evidence })

    if (lastEvent?.type === 'chose' && lastEvent.choice === 'anotherWay') {
      const previous = events.findLast((e) => e.type === 'taught' && e.conceptId === conceptId)
      return teach('askedForAnotherWay', situationOf(), previous?.type === 'taught' ? previous.method : undefined)
    }
    if (latest && needsFollowUp(latest)) return { move: 'followUp', conceptId, reason: 'unclearAnswer', evidence }
    if (lastEvent?.type === 'taught') return ask('check', 'justTaught', true)
    if (!latest) return ask('probe', 'firstLook')

    if (latest.setback) {
      if (setbacksSinceArriving() >= STUCK_AFTER) {
        const earlier = open.find((c) => c.id !== conceptId && concept.needs.includes(c.id))
        if (earlier) return { ...step(earlier), reason: 'prerequisite' }
        return { move: 'offerSetAside', conceptId, reason: 'stuck', evidence }
      }
      const method = latest.after?.method
      const lastSolid = attempts.findLast(isSolid)?.index ?? -1
      const repaired = events.some((e, i) => i > lastSolid && e.type === 'taught' && e.conceptId === conceptId && e.method === 'repair')
      if (latest.reasoning === 'flawed' && !repaired) {
        return { move: 'teach', method: 'repair', situation: 'misconception', considered: [], conceptId, reason: 'misconception', evidence }
      }
      const [before] = attempts.filter((a) => a.setback).slice(-2)
      const failedTwice = method !== undefined && before !== latest && before.after?.method === method
      return teach(failedTwice ? 'switchMethod' : isSlip(latest) ? 'repeatedSlip' : 'notYet', situationOf(), failedTwice ? method : undefined)
    }
    if (isSlip(latest)) return ask('check', 'slip')
    if (isSolid(latest)) return proof.newSetting ? ask('check', 'moreProof') : ask('transfer', 'tryNewSetting')
    return ask('check', latest.hints > 0 ? 'neededHelp' : 'moreProof')

    function situationOf(): Situation {
      if (!latest || isSolid(latest)) return 'newIdea'
      return isSlip(latest) ? 'slip' : latest.reasoning === 'flawed' ? 'misconception' : 'newIdea'
    }

    function teach(reason: Reason, situation: Situation, avoid?: Method | 'repair'): Decision {
      const considered = estimateMethods([...(course.elsewhere ?? []), ...outcomes(events, course.concepts)], concept, situation)
      const method = pickMethod(considered, avoid === 'repair' ? undefined : avoid)
      const before = latest?.after?.method
      if (reason === 'notYet' && before && before !== 'repair' && before !== method) reason = 'switchMethod'
      return { move: 'teach', method, situation, considered, conceptId, reason, evidence }
    }

    /** Working on something else, a new session, or choosing to keep going all start the count again. */
    function setbacksSinceArriving(): number {
      const from = events.findLastIndex((e) => e.type === 'sessionStarted' || (isAboutConcept(e) && e.conceptId !== conceptId) || (e.type === 'chose' && e.choice === 'keepGoing'))
      return attempts.filter((a) => a.index > from && a.question !== 'probe' && a.setback).length
    }
  }
}
