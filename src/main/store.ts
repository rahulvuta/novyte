// Everything the student has done, in one local SQLite file.
import { randomUUID } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import type { Event, Question } from '../core/evidence.ts'
import type { Concept } from '../core/methods.ts'
import type { Reason } from '../core/decide.ts'
import type { PictureKind } from './tasks/teach-picture.ts'
import type { Lesson, TeachRequest } from './tasks/teach.ts'
import type { Response } from './tasks/read-answer.ts'
import type { Item } from './tasks/write-questions.ts'

export type NotesMistake = { says: string; correct: string }
export type SavedConcept = Concept & {
  name: string
  goal: string
  /** The part of the student's notes that covers this idea. */
  quote: string
  /** What kind of picture suits it. Missing in courses made before there were pictures. */
  picture?: PictureKind | 'none'
  /** Whether those notes are right. Missing until they have been checked. */
  notesCheck?: { ok: boolean; mistakes: NotesMistake[] }
}
export type SavedCourse = { id: string; title: string; notes: string; concepts: SavedConcept[] }
/** What the student said about a question, and what we took from it. */
export type SavedResponse = Response & { words: string; followUp: string; /** The student doubted this question, and it held up. */ heldUp?: boolean }
export type SavedItem = Item & { id: string; conceptId: string; response?: SavedResponse }
/** The step on screen. Saved whole, so closing the app loses nothing. */
export type Step = { id: string; reason: Reason; conceptId?: string; draft: { answer: string; why: string }; submitted?: { at: number; answer: string; why: string } } & (
  | { kind: 'question' | 'followUp'; itemId: string; hintsAllowed: boolean; hintsShown: number }
  | { kind: 'lesson'; lesson: Lesson; method: Lesson['method']; situation: TeachRequest['situation']; /** The student doubted it, and it held up. */ heldUp?: boolean }
  | { kind: 'stuck' | 'finish' }
)

export type Store = ReturnType<typeof openStore>

export function openStore(path: string) {
  const db = new DatabaseSync(path)
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS courses (id TEXT PRIMARY KEY, title TEXT NOT NULL, notes TEXT NOT NULL, concepts TEXT NOT NULL, step TEXT, seen_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS items (id TEXT PRIMARY KEY, course_id TEXT NOT NULL REFERENCES courses(id), concept_id TEXT NOT NULL, asked INTEGER NOT NULL DEFAULT 0, data TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS events (n INTEGER PRIMARY KEY AUTOINCREMENT, course_id TEXT NOT NULL REFERENCES courses(id), data TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS events_by_course ON events (course_id, n);
    CREATE INDEX IF NOT EXISTS items_by_concept ON items (concept_id);
  `)
  // Added after the first version, so older files get it here.
  if (!db.prepare("SELECT 1 FROM pragma_table_info('courses') WHERE name = 'paused'").get()) db.exec('ALTER TABLE courses ADD COLUMN paused TEXT')
  const text = (row: Record<string, unknown> | undefined, column: string) => row?.[column] as string
  const toItem = (row: Record<string, unknown>): SavedItem => ({ ...JSON.parse(text(row, 'data')), id: text(row, 'id'), conceptId: text(row, 'concept_id') })

  return {
    close: () => db.close(),

    /** All of it is saved, or none of it. */
    together(work: () => void) {
      db.exec('BEGIN IMMEDIATE')
      try {
        work()
        db.exec('COMMIT')
      } catch (error) {
        db.exec('ROLLBACK')
        throw error
      }
    },

    addCourse(course: { title: string; notes: string; concepts: SavedConcept[] }, at: number): string {
      const id = randomUUID()
      // Concept ids from different courses must never collide.
      const own = (concept: string) => `${id}/${concept}`
      const concepts = course.concepts.map((c) => ({ ...c, id: own(c.id), needs: c.needs.map(own) }))
      db.prepare('INSERT INTO courses (id, title, notes, concepts, seen_at) VALUES (?, ?, ?, ?, ?)').run(id, course.title, course.notes, JSON.stringify(concepts), at)
      return id
    },
    courses: () => db.prepare('SELECT id, title FROM courses ORDER BY seen_at DESC').all() as { id: string; title: string }[],
    /** Newest first. */
    subjects(): string[] {
      return [...new Set(this.courses().map(({ id }) => this.course(id).concepts[0].subject))]
    },
    course(id: string): SavedCourse {
      const row = db.prepare('SELECT id, title, notes, concepts FROM courses WHERE id = ?').get(id)
      if (!row) throw new Error('No such course')
      return { id, title: text(row, 'title'), notes: text(row, 'notes'), concepts: JSON.parse(text(row, 'concepts')) }
    },
    setConcepts: (id: string, concepts: SavedConcept[]) => void db.prepare('UPDATE courses SET concepts = ? WHERE id = ?').run(JSON.stringify(concepts), id),

    /** All of it, for the student to keep. The saved login is stored elsewhere and is never part of this. */
    everything() {
      return this.courses().map(({ id }) => ({ ...this.course(id), step: this.step(id), paused: this.paused(id), events: this.events(id), questions: this.course(id).concepts.flatMap((c) => this.items(c.id)) }))
    },
    erase() {
      this.together(() => db.exec('DELETE FROM items; DELETE FROM events; DELETE FROM courses'))
      // Deleted rows stay readable inside the file until it is rewritten.
      db.exec('VACUUM; PRAGMA wal_checkpoint(TRUNCATE)')
    },

    seenAt: (id: string) => db.prepare('SELECT seen_at FROM courses WHERE id = ?').get(id)?.seen_at as number,
    see: (id: string, at: number) => void db.prepare('UPDATE courses SET seen_at = ? WHERE id = ?').run(at, id),

    step(id: string): Step | undefined {
      const saved = text(db.prepare('SELECT step FROM courses WHERE id = ?').get(id), 'step')
      return saved ? JSON.parse(saved) : undefined
    },
    setStep: (id: string, step: Step | undefined) => void db.prepare('UPDATE courses SET step = ? WHERE id = ?').run(step ? JSON.stringify(step) : null, id),

    /** The step a review interrupted, waiting to come back. */
    paused(id: string): Step | undefined {
      const saved = text(db.prepare('SELECT paused FROM courses WHERE id = ?').get(id), 'paused')
      return saved ? JSON.parse(saved) : undefined
    },
    pause: (id: string, step: Step | undefined) => void db.prepare('UPDATE courses SET paused = ? WHERE id = ?').run(step ? JSON.stringify(step) : null, id),

    events: (id: string): Event[] => db.prepare('SELECT data FROM events WHERE course_id = ? ORDER BY n').all(id).map((row) => JSON.parse(text(row, 'data'))),
    addEvent: (id: string, event: Event) => void db.prepare('INSERT INTO events (course_id, data) VALUES (?, ?)').run(id, JSON.stringify(event)),

    addItems(courseId: string, conceptId: string, items: Item[]) {
      const insert = db.prepare('INSERT INTO items (id, course_id, concept_id, data) VALUES (?, ?, ?, ?)')
      for (const item of items) insert.run(randomUUID(), courseId, conceptId, JSON.stringify(item))
    },
    item(id: string): SavedItem {
      const row = db.prepare('SELECT * FROM items WHERE id = ?').get(id)
      if (!row) throw new Error('No such question')
      return toItem(row)
    },
    items: (conceptId: string): SavedItem[] => db.prepare('SELECT * FROM items WHERE concept_id = ? ORDER BY rowid').all(conceptId).map(toItem),
    unused: (conceptId: string, question: Question): SavedItem | undefined =>
      db.prepare('SELECT * FROM items WHERE concept_id = ? AND asked = 0 ORDER BY rowid').all(conceptId).map(toItem).find((i) => i.question === question),
    markAsked: (id: string) => void db.prepare('UPDATE items SET asked = 1 WHERE id = ?').run(id),
    saveResponse(id: string, response: SavedResponse) {
      db.prepare("UPDATE items SET data = json_set(data, '$.response', json(?)) WHERE id = ?").run(JSON.stringify(response), id)
    },
  }
}
