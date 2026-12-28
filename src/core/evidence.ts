// Turns the saved history of what a student did into what we can honestly say they know.
// Nothing here is stored: every estimate is recomputed from the events, so it can always be explained.

export type Method = 'workedExample' | 'visual' | 'explanation'
export type Situation = 'newIdea' | 'misconception' | 'slip'
export type Reasoning = 'sound' | 'flawed' | 'unclear' | 'notAsked'
export type Question = 'probe' | 'check' | 'transfer' | 'recall'

export type SessionStarted = {
  type: 'sessionStarted'
  at: number
  minutes: number
  /** Only ideas that are due again, and nothing new. */
  review?: boolean
}
export type Taught = { type: 'taught'; at: number; conceptId: string; method: Method | 'repair'; situation: Situation }
export type Answered = {
  type: 'answered'
  at: number
  conceptId: string
  itemId: string
  question: Question
  format: 'typed' | 'choice'
  answer: 'right' | 'wrong' | 'blank'
  reasoning: Reasoning
  /** False when the reading of the student's reasoning was low confidence. */
  sure: boolean
  hints: number
}
/** A second look at the reasoning behind one answer. The latest one wins. */
export type FollowedUp = {
  type: 'followedUp'
  at: number
  conceptId: string
  itemId: string
  reasoning: Reasoning
  sure: boolean
  /** The student said we misread them and put it another way, having already seen the right answer. */
  rephrased?: true
  /** Set when the answer itself had been misread too. */
  answer?: 'right'
}
export type Chose = { type: 'chose'; at: number; conceptId: string; choice: 'anotherWay' | 'setAside' | 'keepGoing' }
/** The app was closed for a while; that time does not count against the session. */
export type Resumed = { type: 'resumed'; at: number; away: number }
/** Something of ours that failed a second check: a question, whose answer then counts for nothing, or parts of a lesson. */
export type Withdrawn = { type: 'withdrawn'; at: number; conceptId: string } & ({ itemId: string } | { wrong: { text: string; problem: string }[] })
export type Event = SessionStarted | Resumed | Taught | Answered | FollowedUp | Chose | Withdrawn
export type ConceptEvent = Exclude<Event, SessionStarted | Resumed | Withdrawn>

export type Attempt = Answered & {
  index: number
  followedUp: boolean
  rephrased: boolean
  /** How the concept was last taught before this answer. */
  after?: Taught
  /** Answered on a later day than the previous work on this concept. */
  later: boolean
  /** Shows the idea is not understood yet: a miss, or slipping twice running, which is no longer a slip. */
  setback: boolean
  /** How sure we were that the student understands it, just after this answer. */
  chance: number
}

/** Everything "verified" requires, and whether the student has done it. */
export type Proof = { oneAlone: boolean; twoAlone: boolean; soundReasoning: boolean; newSetting: boolean; steady: boolean }

export type ConceptState = {
  chance: number
  proof: Proof
  status: 'new' | 'learning' | 'verified' | 'retained'
  attempts: Attempt[]
  /** When a verified concept should be asked again. */
  dueAt?: number
}

// Design judgments in log-odds, not values fitted to students.
const START = -0.4
const toChance = (score: number) => 1 / (1 + Math.exp(-score))
export const START_CHANCE = toChance(START)
const WEIGHT = {
  soundReasoning: 1.5,
  typedOnly: 1.1,
  choiceOnly: 0.7,
  unclear: 0.3,
  oneHint: 0.4,
  moreHints: 0.1,
  rightForWrongReason: -0.6,
  slip: -0.3,
  wrong: -1.0,
  misconception: -1.2,
}
const HARDER_EVIDENCE = 1.3
const UNSURE = 0.3
export const VERIFIED_CHANCE = 0.85
const DAY = 86_400_000
/** Evening to next afternoon is a new day for memory, so this is a little under 24 hours. */
const LATER = 20 * 3_600_000
const REVIEW_GAPS = [1, 3, 7, 16]

/** Tells whether an event is something the student did on an idea that still counts. */
export function counting(events: Event[]): (e: Event) => e is ConceptEvent {
  const gone = new Set(events.flatMap((e) => (e.type === 'withdrawn' && 'itemId' in e ? [e.itemId] : [])))
  return (e): e is ConceptEvent => e.type !== 'sessionStarted' && e.type !== 'resumed' && e.type !== 'withdrawn' && !('itemId' in e && gone.has(e.itemId))
}

export function readConcept(events: Event[], conceptId: string, testAt?: number): ConceptState {
  const attempts: Attempt[] = []
  let taught: Taught | undefined
  let previousAt: number | undefined
  const steps: (Attempt | Taught)[] = []
  const counts = counting(events)

  events.forEach((event, index) => {
    if (!counts(event) || event.conceptId !== conceptId) return
    if (event.type === 'taught') {
      taught = event
      steps.push(event)
    } else if (event.type === 'answered') {
      const later = previousAt !== undefined && event.at - previousAt >= LATER
      const attempt: Attempt = { ...event, index, followedUp: false, rephrased: false, after: taught, later, setback: false, chance: 0 }
      attempts.push(attempt)
      steps.push(attempt)
    } else if (event.type === 'followedUp') {
      const about = attempts.findLast((a) => a.itemId === event.itemId)
      if (about) Object.assign(about, { reasoning: event.reasoning, sure: event.sure, followedUp: true, rephrased: !!event.rephrased, answer: event.answer ?? about.answer })
    }
    previousAt = event.at
  })

  attempts.forEach((a, i) => (a.setback = isMiss(a) || (i > 0 && isSlip(a) && isSlip(attempts[i - 1]))))

  let score = START
  for (const step of steps) {
    // Teaching is never proof. It only lets old mistakes fade, halfway back to where everyone starts.
    if (step.type === 'taught') score = Math.max(score, (score + START) / 2)
    else step.chance = toChance((score += weigh(step)))
  }

  const chance = toChance(score)
  const solid = attempts.slice(attempts.findLastIndex((a) => a.setback) + 1).filter(isSolid)
  const slipped = attempts.length > 0 && isSlip(attempts.at(-1)!)
  const proof: Proof = {
    oneAlone: solid.length > 0,
    twoAlone: new Set(solid.map((a) => a.itemId)).size >= 2,
    soundReasoning: solid.some((a) => a.reasoning === 'sound'),
    newSetting: solid.some((a) => a.question === 'transfer'),
    steady: !slipped && chance >= VERIFIED_CHANCE,
  }
  const verified = Object.values(proof).every(Boolean)
  const laterPasses = solid.filter((a) => a.later).length
  const status = !steps.length ? 'new' : !verified ? 'learning' : laterPasses ? 'retained' : 'verified'

  let dueAt: number | undefined
  if (verified) {
    const last = solid.at(-1)!.at
    dueAt = last + REVIEW_GAPS[Math.min(laterPasses, REVIEW_GAPS.length - 1)] * DAY
    if (testAt && last < testAt && dueAt > testAt - DAY) dueAt = Math.max(last + LATER, testAt - DAY)
  }
  return { chance, proof, status, attempts, dueAt }
}

function weigh(a: Attempt): number {
  const weight = rawWeight(a) * (a.sure ? 1 : UNSURE)
  return weight > 0 && (a.question === 'transfer' || a.later) ? weight * HARDER_EVIDENCE : weight
}

function rawWeight(a: Attempt): number {
  if (a.answer !== 'right') {
    if (a.reasoning === 'sound') return WEIGHT.slip
    return a.reasoning === 'flawed' ? WEIGHT.misconception : WEIGHT.wrong
  }
  // One reading of "flawed" is often a false alarm, so it counts only once a follow-up confirms it.
  if (a.reasoning === 'flawed') return a.followedUp ? WEIGHT.rightForWrongReason : 0
  if (a.hints > 0) return a.hints === 1 ? WEIGHT.oneHint : WEIGHT.moreHints
  // Written after seeing the answer, so it clears up what they meant but can't prove they knew it.
  if (a.rephrased) return WEIGHT.unclear
  if (a.reasoning === 'sound') return WEIGHT.soundReasoning
  if (a.reasoning === 'unclear') return WEIGHT.unclear
  return a.format === 'typed' ? WEIGHT.typedOnly : WEIGHT.choiceOnly
}

export function needsFollowUp(a: Attempt): boolean {
  if (a.followedUp) return false
  return !a.sure || (a.answer === 'right' && (a.reasoning === 'flawed' || (a.reasoning === 'unclear' && a.hints === 0)))
}

/** Right, without help, and nothing wrong with the reasoning. */
export function isSolid(a: Pick<Attempt, 'sure' | 'answer' | 'hints' | 'reasoning' | 'rephrased'>): boolean {
  return a.sure && !a.rephrased && a.answer === 'right' && a.hints === 0 && (a.reasoning === 'sound' || a.reasoning === 'notAsked')
}

export function isSlip(a: Attempt): boolean {
  return a.sure && a.answer === 'wrong' && a.reasoning === 'sound'
}

/** Does not understand it yet: wrong, or right for a reason a follow-up confirmed is wrong. */
function isMiss(a: Attempt): boolean {
  if (!a.sure || needsFollowUp(a) || isSlip(a)) return false
  return a.answer !== 'right' || a.reasoning === 'flawed'
}
