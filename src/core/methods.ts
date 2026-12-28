// Compares teaching methods using what happened to this student afterwards.
import { isSolid, readConcept, type Event, type Method, type Situation } from './evidence.ts'

export type Concept = {
  id: string
  subject: string
  importance: number
  needs: string[]
  /** Whether a graph or diagram can truthfully show this idea. */
  visual: boolean
}
export type Estimate = { method: Method; chance: number; tries: number }
type Outcome = { method: Method; situation: Situation; subject: string; passed: boolean }

// Teaching defaults, not measurements: examples suit beginners, contrast suits misconceptions.
const DEFAULTS: Record<Situation, Record<Method, number>> = {
  newIdea: { workedExample: 0.6, visual: 0.55, explanation: 0.5 },
  misconception: { workedExample: 0.5, visual: 0.55, explanation: 0.5 },
  slip: { workedExample: 0.6, visual: 0.45, explanation: 0.5 },
}
const DEFAULT_STRENGTH = 4
const OTHER_SUBJECT = 0.5
const CLOSE = 0.1
export const CLAIM_TRIES = 5
const CLAIM_PROBABILITY = 0.8

/** For each time a concept was taught: did the student then pass without help? */
function outcomes(events: Event[], concepts: Concept[]): Outcome[] {
  return concepts.flatMap(({ id, subject }) => {
    const { attempts } = readConcept(events, id)
    return events.flatMap((taught): Outcome[] => {
      if (taught.type !== 'taught' || taught.conceptId !== id || taught.method === 'repair') return []
      const result = attempts.find((a) => a.after === taught && (isSolid(a) || a.setback))
      return result ? [{ method: taught.method, situation: taught.situation, subject, passed: isSolid(result) }] : []
    })
  })
}

export function estimateMethods(events: Event[], concepts: Concept[], concept: Concept, situation: Situation): Estimate[] {
  const seen = outcomes(events, concepts).filter((o) => o.situation === situation)
  return (Object.entries(DEFAULTS[situation]) as [Method, number][])
    .filter(([method]) => method !== 'visual' || concept.visual)
    .map(([method, fallback]) => {
      let passed = fallback * DEFAULT_STRENGTH
      let tries = 0
      for (const o of seen) {
        if (o.method !== method) continue
        const weight = o.subject === concept.subject ? 1 : OTHER_SUBJECT
        tries += weight
        if (o.passed) passed += weight
      }
      return { method, tries, chance: passed / (DEFAULT_STRENGTH + tries) }
    })
}

/** The best method, unless a less-tried one is close enough to deserve a turn. */
export function pickMethod(estimates: Estimate[], avoid?: Method): Method {
  const allowed = estimates.filter((e) => e.method !== avoid)
  const best = Math.max(...allowed.map((e) => e.chance))
  return allowed.filter((e) => e.chance > best - CLOSE).sort((a, b) => a.tries - b.tries || b.chance - a.chance)[0].method
}

const tally = (seen: Outcome[]) =>
  (['workedExample', 'visual', 'explanation'] as const).map((method) => {
    const mine = seen.filter((o) => o.method === method)
    return { method, tries: mine.length, passed: mine.filter((o) => o.passed).length }
  })

/** What happened after each way of teaching, as plain counts. */
export const methodResults = (events: Event[], concepts: Concept[]) => tally(outcomes(events, concepts))

/** What may be said about how this student learns, or null while there is too little evidence. */
export function methodClaim(events: Event[], concepts: Concept[], subject: string, situation: Situation) {
  const seen = outcomes(events, concepts).filter((o) => o.subject === subject && o.situation === situation)
  const tried = tally(seen)
    .filter((m) => m.tries >= CLAIM_TRIES)
    .sort((a, b) => b.passed / b.tries - a.passed / a.tries)
  const [best, ...others] = tried
  if (!others.length) return null
  const probability = Math.min(...others.map((other) => chanceBetter(best, other)))
  return probability >= CLAIM_PROBABILITY ? { better: best.method, than: others.map((o) => o.method), probability } : null
}

/** Probability that a's true pass rate beats b's, starting with no opinion about either. */
function chanceBetter(a: { tries: number; passed: number }, b: { tries: number; passed: number }): number {
  const steps = 1000
  const curve = ({ tries, passed }: { tries: number; passed: number }) => {
    const heights = Array.from({ length: steps }, (_, i) => {
      const p = (i + 0.5) / steps
      return p ** passed * (1 - p) ** (tries - passed)
    })
    const sum = heights.reduce((x, y) => x + y, 0)
    return heights.map((h) => h / sum)
  }
  const [pa, pb] = [curve(a), curve(b)]
  let below = 0
  let total = 0
  for (let i = 0; i < steps; i++) {
    total += pa[i] * (below + pb[i] / 2)
    below += pb[i]
  }
  return total
}
