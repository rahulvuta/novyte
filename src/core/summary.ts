// What a session showed, worked out from the saved history. No AI, so it can't flatter anyone.
import { readConcept, type Event } from './evidence.ts'
import type { Course } from './decide.ts'

export type Summary = {
  /** Shown without help, including in a new setting. */
  shown: { conceptId: string; reviewAt: number }[]
  /** Some right answers, but not enough to be sure. */
  started: string[]
  /** Taught or tried, with nothing to show yet. */
  notYet: string[]
}

export function summarize(course: Course, events: Event[]): Summary {
  const start = events.findLastIndex((e) => e.type === 'sessionStarted')
  const today = new Set(events.slice(start + 1).flatMap((e) => ('conceptId' in e ? [e.conceptId] : [])))
  const summary: Summary = { shown: [], started: [], notYet: [] }
  for (const { id } of course.concepts) {
    if (!today.has(id)) continue
    const state = readConcept(events, id, course.testAt)
    if (state.dueAt !== undefined) summary.shown.push({ conceptId: id, reviewAt: state.dueAt })
    else if (state.attempts.some((a) => a.index > start && a.answer === 'right' && !a.setback)) summary.started.push(id)
    else summary.notYet.push(id)
  }
  return summary
}
