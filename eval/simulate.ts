// Made-up students for stress-testing the engine. This shows the engine behaves as designed; it says nothing about real learning.
import { decide, type Course } from '../src/core/decide.ts'
import { readConcept, type Answered, type Event, type Reasoning } from '../src/core/evidence.ts'

type Student = {
  /** Chance of already knowing each concept, of a right answer by luck, of slipping, of learning per lesson, of using an offered hint. */
  knows: number; luck: number; slips: number; learns: number; hints: number
  /** Concepts this student cannot learn until the concepts they need are known. */
  gated?: boolean
}
export const students: Record<string, Student> = {
  guesser: { knows: 0.1, luck: 0.4, slips: 0.1, learns: 0.15, hints: 0.2 },
  slipper: { knows: 0.5, luck: 0.1, slips: 0.35, learns: 0.5, hints: 0.2 },
  fastLearner: { knows: 0.4, luck: 0.1, slips: 0.05, learns: 0.9, hints: 0.1 },
  missingPrerequisite: { knows: 0.1, luck: 0.15, slips: 0.1, learns: 0.5, hints: 0.3, gated: true },
  hintDependent: { knows: 0.1, luck: 0.15, slips: 0.1, learns: 0.3, hints: 0.95 },
}
/** How often reading the reasoning goes wrong. `sticky` repeats the same mistake for the same student and idea every time. */
export type Grader = { misses: number; falseAlarms: number; sticky: boolean }

const MIN = 60_000
const DAY = 86_400_000
const ids = ['a', 'b', 'c', 'd']
const course: Course = {
  concepts: ids.map((id, i) => ({ id, subject: 's', importance: ids.length - i, needs: i ? [ids[i - 1]] : [], visual: i % 2 === 0 })),
}

export function simulate(student: Student, grader: Grader, seed: number, sessions = 3) {
  let s = seed >>> 0
  const random = () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const chance = (p: number) => random() < p
  const knows = new Set(ids.filter(() => chance(student.knows)))
  const fooled = new Set(ids.filter(() => chance(grader.misses)))
  const events: Event[] = []
  let longest = 0
  let repeats = 0

  const readReasoning = (id: string): Reasoning => {
    if (knows.has(id)) return chance(grader.falseAlarms) ? 'flawed' : 'sound'
    return (grader.sticky ? fooled.has(id) : chance(grader.misses)) ? 'sound' : 'flawed'
  }

  for (let day = 0; day < sessions; day++) {
    let now = day * DAY
    events.push({ type: 'sessionStarted', at: now, minutes: 35 })
    let steps = 0
    let run = 0
    let before = ''
    for (; steps < 200; steps++) {
      const d = decide(course, events, now)
      if (d.move === 'finish') break
      const id = d.conceptId!
      const same = JSON.stringify([d.move, id, d.reason])
      run = same === before ? run + 1 : 1
      before = same
      repeats = Math.max(repeats, run)
      if (d.move === 'teach') {
        now += 3 * MIN
        events.push({ type: 'taught', at: now, conceptId: id, method: d.method, situation: d.situation })
        const ready = !student.gated || course.concepts.find((c) => c.id === id)!.needs.every((n) => knows.has(n))
        if (ready && chance(student.learns)) knows.add(id)
      } else if (d.move === 'followUp') {
        now += MIN
        const itemId = events.findLast((e): e is Answered => e.type === 'answered' && e.conceptId === id)!.itemId
        events.push({ type: 'followedUp', at: now, conceptId: id, itemId, reasoning: readReasoning(id), sure: true })
      } else if (d.move === 'ask') {
        now += 1.5 * MIN
        const hints = d.hints && chance(student.hints) ? 1 : 0
        const right = chance(knows.has(id) ? 1 - student.slips : hints ? 0.7 : d.question === 'transfer' ? student.luck / 2 : student.luck)
        events.push({
          type: 'answered', at: now, conceptId: id, itemId: `q${events.length}`, question: d.question, format: 'typed',
          answer: right ? 'right' : 'wrong', reasoning: readReasoning(id), sure: chance(0.95), hints,
        })
      } else {
        now += MIN / 4
        events.push({ type: 'chose', at: now, conceptId: id, choice: chance(0.5) ? 'setAside' : 'keepGoing' })
      }
    }
    longest = Math.max(longest, steps)
  }
  const marked = ids.filter((id) => ['verified', 'retained'].includes(readConcept(events, id).status))
  return { events, course, longest, repeats, known: knows.size, unknown: ids.length - knows.size, marked: marked.length, wronglyMarked: marked.filter((id) => !knows.has(id)).length }
}

export function simulateMany(grader: Grader, perKind = 200) {
  return Object.fromEntries(
    Object.entries(students).map(([kind, student], k) => {
      const runs = Array.from({ length: perKind }, (_, i) => simulate(student, grader, k * 100_000 + i))
      const sum = (pick: (r: (typeof runs)[number]) => number) => runs.reduce((total, r) => total + pick(r), 0)
      return [kind, {
        unknown: sum((r) => r.unknown),
        wronglyMarked: sum((r) => r.wronglyMarked),
        known: sum((r) => r.known),
        rightlyMarked: sum((r) => r.marked - r.wronglyMarked),
        longest: Math.max(...runs.map((r) => r.longest)),
        repeats: Math.max(...runs.map((r) => r.repeats)),
      }]
    }),
  )
}

export const graders = {
  'good reader': { misses: 0.16, falseAlarms: 0.1, sticky: false },
  'poor reader': { misses: 0.43, falseAlarms: 0.1, sticky: false },
  'poor reader, same mistake every time': { misses: 0.43, falseAlarms: 0.1, sticky: true },
} satisfies Record<string, Grader>

if (import.meta.main) {
  for (const [name, grader] of Object.entries(graders)) {
    console.log(`\n${name}`)
    console.table(Object.fromEntries(Object.entries(simulateMany(grader)).map(([kind, r]) => [kind, {
      'not known, but verified': `${r.wronglyMarked} of ${r.unknown}`, 'known and verified': `${r.rightlyMarked} of ${r.known}`, 'most steps': r.longest, 'most repeats': r.repeats,
    }])))
  }
}
