// The same storage as the app's, kept in memory. Nothing a visitor does in the demo is saved.
import type { Event } from '../core/evidence.ts'
import type { SavedCourse, SavedItem, Step, Store } from '../main/store.ts'

type Course = SavedCourse & { seenAt: number; step?: Step; paused?: Step; events: Event[]; items: (SavedItem & { asked?: boolean })[] }

/** "checkpoint" returns a way back to how things are now. */
export function memoryStore(): Store & { checkpoint: () => () => void } {
  let courses = new Map<string, Course>()
  let made = 0
  const items = () => [...courses.values()].flatMap((c) => c.items)
  const item = (id: string) => items().find((i) => i.id === id)!
  return {
    checkpoint() {
      const kept = structuredClone(courses)
      return () => void (courses = kept)
    },
    close() {},
    together: (work) => work(),
    addCourse({ title, notes, concepts }, seenAt) {
      const id = `course${++made}`
      const own = (concept: string) => `${id}/${concept}`
      courses.set(id, { id, title, notes, concepts: concepts.map((c) => ({ ...c, id: own(c.id), needs: c.needs.map(own) })), seenAt, events: [], items: [] })
      return id
    },
    courses: () => [...courses.values()].map(({ id, title }) => ({ id, title })),
    subjects: () => [...new Set([...courses.values()].map((c) => c.concepts[0].subject))],
    course: (id) => courses.get(id)!,
    setConcepts: (id, concepts) => void (courses.get(id)!.concepts = concepts),
    everything: () => [],
    erase: () => courses.clear(),
    seenAt: (id) => courses.get(id)!.seenAt,
    see: (id, at) => void (courses.get(id)!.seenAt = at),
    step: (id) => courses.get(id)!.step,
    setStep: (id, step) => void (courses.get(id)!.step = step),
    paused: (id) => courses.get(id)!.paused,
    pause: (id, step) => void (courses.get(id)!.paused = step),
    events: (id) => [...courses.get(id)!.events],
    addEvent: (id, event) => void courses.get(id)!.events.push(event),
    addItems: (id, conceptId, more) => void courses.get(id)!.items.push(...more.map((i) => ({ ...i, id: `item${++made}`, conceptId }))),
    item,
    items: (conceptId) => items().filter((i) => i.conceptId === conceptId),
    unused: (conceptId, question) => items().find((i) => i.conceptId === conceptId && !i.asked && i.question === question),
    markAsked: (id) => void (item(id).asked = true),
    saveResponse: (id, response) => void (item(id).response = response),
  }
}
