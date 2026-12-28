// Runs a study session: the engine decides, ChatGPT writes and reads, and everything is saved before it is needed.
import { toLatex } from '../core/answers.ts'
import { decide, REASONS, timeLeft, type Decision } from '../core/decide.ts'
import { pickMethod } from '../core/methods.ts'
import { needsFollowUp, readConcept, type Attempt, type ConceptState, type Event, type Question, type Reasoning } from '../core/evidence.ts'
import { MAX_NOTES } from '../core/pdf-text.ts'
import { summarize } from '../core/summary.ts'
import { AiError, type Ai } from './ai.ts'
import { elsewhere } from './evidence.ts'
import type { NotesMistake, SavedCourse, SavedItem, SavedResponse, Step, Store } from './store.ts'
import { checkFacts, confirmMistakes } from './tasks/check-facts.ts'
import { mapNotes } from './tasks/map-notes.ts'
import { checkAnswer, explained, readAnswer } from './tasks/read-answer.ts'
import { recheckLesson, teachWithPicture } from './tasks/teach-picture.ts'
import { teach, type Lesson } from './tasks/teach.ts'
import { checkQuestions, writeQuestions } from './tasks/write-questions.ts'

export type Action =
  | { type: 'answer'; answer: string; why: string }
  | { type: 'more'; text: string }
  | { type: 'hint' }
  | { type: 'read' }
  | { type: 'anotherWay' }
  | { type: 'looksWrong'; about: 'lesson' | 'answer' }
  | { type: 'rephrase'; text: string }
  | { type: 'setAside' }
  | { type: 'keepGoing' }

/** Everything the window may show. Answer keys stay out of it until the question is settled. */
export type Screen = {
  courseId: string
  title: string
  minutesLeft: number
  path: { id: string; name: string; status: ConceptState['status']; current: boolean }[]
  feedback?: { question: string; answer: 'right' | 'wrong' | 'blank'; yours: { answer: string; why: string }; words: string; reasoning: Reasoning; rightAnswer: string; why: string; heldUp: boolean; rephrased: boolean; canRephrase: boolean }
  /** What we just took back after a second check, until the student moves on. */
  withdrawn?: { about: 'answer' } | { about: 'lesson'; said: string[] }
  /** Missing while the next step still has to be written. */
  step?: { id: string; reason: string; concept: string; draft: Step['draft']; /** Only in the browser demo: what its made-up students can say here. */ samples?: Step['draft'][] } & (
    | { kind: 'question'; purpose: Question; text: string; format: SavedItem['kind']; choices: string[]; hints: string[]; moreHints: boolean }
    | { kind: 'followUp'; question: string; yours: { answer: string; why: string }; words: string; ask: string }
    | { kind: 'lesson'; lesson: Lesson; heldUp: boolean; notes: string; notesMistakes: NotesMistake[] }
    | { kind: 'stuck' }
    | { kind: 'finish'; shown: { name: string; reviewAt: number }[]; started: string[]; notYet: string[]; notesMistakes: NotesMistake[] }
  )
}

const MIN_NOTES = 40
const MAX_ANSWER = 4_000
/** A longer silence than this means the app was closed or the computer slept. */
const AWAY = 2 * 60_000
const REVIEW_MINUTES = 15

export function createLesson({ store, ai, model, now = Date.now }: { store: Store; ai: Ai; model: () => Promise<string>; now?: () => number }) {
  const queues = new Map<string, Promise<unknown>>()
  const writing = new Map<string, Promise<void>>()
  const checkingNotes = new Map<string, Promise<void>>()

  /** One thing at a time per course, so a double click can't count twice. */
  function inTurn<T>(courseId: string, work: () => Promise<T>): Promise<T> {
    const run = (queues.get(courseId) ?? Promise.resolve()).then(work, work)
    queues.set(courseId, run)
    return run
  }

  async function create(notes: string, minutes: number): Promise<Screen> {
    const source = notes.trim()
    if (source.length < MIN_NOTES) throw new Error('Paste a little more. A paragraph or two is enough.')
    if (source.length > MAX_NOTES) throw new Error('That is a lot of notes. Paste one topic at a time.')
    const { title, subject, concepts } = await mapNotes(ai, await model(), source, store.subjects())
    if (!concepts.length) throw new Error("We couldn't find an idea to teach in that. Try notes that explain something.")
    const id = store.addCourse({ title, notes: source, concepts: concepts.map((c) => ({ ...c, subject, visual: c.picture !== 'none' })) }, now())
    return start(id, minutes)
  }

  function start(courseId: string, minutes: number): Promise<Screen> {
    return inTurn(courseId, async () => {
      touch(courseId)
      const step = store.step(courseId)
      if (!store.events(courseId).length || step?.kind === 'finish') {
        store.together(() => {
          store.addEvent(courseId, { type: 'sessionStarted', at: now(), minutes })
          store.setStep(courseId, store.paused(courseId))
          store.pause(courseId, undefined)
          store.see(courseId, now())
        })
      }
      return show(courseId)
    })
  }

  /** Asks only about ideas that are due. Unfinished work is set aside, and start() brings it back. */
  function review(courseId: string): Promise<Screen> {
    return inTurn(courseId, async () => {
      touch(courseId)
      const step = store.step(courseId)
      const session = store.events(courseId).findLast((e) => e.type === 'sessionStarted')
      const underway = session?.type === 'sessionStarted' && session.review && step?.kind !== 'finish'
      if (!underway) {
        store.together(() => {
          if (step && step.kind !== 'finish') store.pause(courseId, step)
          store.addEvent(courseId, { type: 'sessionStarted', at: now(), minutes: REVIEW_MINUTES, review: true })
          store.setStep(courseId, undefined)
          store.see(courseId, now())
        })
      }
      return show(courseId)
    })
  }

  /** Picks up exactly where things were: marks a waiting answer, then writes the next step if there is none. */
  function next(courseId: string): Promise<Screen> {
    return inTurn(courseId, async () => {
      touch(courseId)
      const waiting = store.step(courseId)
      if (waiting?.submitted) await mark(courseId, waiting)
      const checked = checkNotes(courseId)
      checked.catch(() => {})
      if (!store.step(courseId)) {
        const then = decision(courseId)
        // Never teach from notes nobody has checked. A first question can be written meanwhile.
        if (then.move === 'teach') await checked
        await prepare(courseId, then)
      }
      return show(courseId)
    })
  }

  function act(courseId: string, stepId: string, action: Action): Promise<Screen> {
    return inTurn(courseId, async () => {
      touch(courseId)
      const step = store.step(courseId)
      if (!step || step.id !== stepId) return show(courseId)
      const at = now()
      const clip = (text: string) => text.slice(0, MAX_ANSWER)

      if (action.type === 'hint' && step.kind === 'question' && step.hintsAllowed) {
        const { hints } = store.item(step.itemId)
        store.setStep(courseId, { ...step, hintsShown: Math.min(step.hintsShown + 1, hints.length) })
        return show(courseId)
      }
      if (action.type === 'looksWrong') {
        if (!(await recheck(courseId, step, action.about))) return show(courseId)
      } else if (action.type === 'rephrase') {
        if (!(await reread(courseId, step, clip(action.text)))) return show(courseId)
      } else if ((action.type === 'answer' && step.kind === 'question') || (action.type === 'more' && step.kind === 'followUp')) {
        const said = action.type === 'answer' ? { answer: clip(action.answer), why: clip(action.why) } : { answer: clip(action.text), why: '' }
        const submitted = { ...step, draft: said, submitted: { at, ...said } }
        store.setStep(courseId, submitted)
        await mark(courseId, submitted)
      } else if (step.kind === 'lesson' && (action.type === 'read' || action.type === 'anotherWay')) {
        const { method, situation } = step
        const conceptId = step.conceptId!
        const { type } = action
        store.together(() => {
          store.addEvent(courseId, { type: 'taught', at, conceptId, method, situation })
          if (type === 'anotherWay') store.addEvent(courseId, { type: 'chose', at, conceptId, choice: 'anotherWay' })
          store.setStep(courseId, undefined)
        })
      } else if (step.kind === 'stuck' && (action.type === 'setAside' || action.type === 'keepGoing')) {
        const choice = action.type
        store.together(() => {
          store.addEvent(courseId, { type: 'chose', at, conceptId: step.conceptId!, choice })
          store.setStep(courseId, undefined)
        })
      } else {
        return show(courseId)
      }

      // Show the result now. Only make the student wait when something has to be written.
      const then = decision(courseId)
      if (then.move !== 'teach' && (then.move !== 'ask' || store.unused(then.conceptId!, then.question))) await prepare(courseId, then)
      return show(courseId)
    })
  }

  /** Checks something the student doubts. True when it was taken back and the next step has to be decided again. */
  async function recheck(courseId: string, step: Step, about: 'lesson' | 'answer'): Promise<boolean> {
    const { concepts } = store.course(courseId)
    if (about === 'lesson') {
      if (step.kind !== 'lesson' || step.heldUp) return false
      const conceptId = step.conceptId!
      const wrong = await recheckLesson(ai, await model(), step.lesson)
      if (!wrong.length) {
        store.setStep(courseId, { ...step, heldUp: true })
        return false
      }
      store.together(() => {
        // These were the student's own notes, so they can't be the fallback for the next lesson either.
        if (step.lesson.notesOnly) store.setConcepts(courseId, concepts.map((c) => (c.id === conceptId ? { ...c, notesCheck: { ok: false, mistakes: c.notesCheck?.mistakes ?? [] } } : c)))
        store.addEvent(courseId, { type: 'withdrawn', at: now(), conceptId, wrong })
        store.setStep(courseId, undefined)
      })
      return true
    }
    const item = settled(store.events(courseId))?.item
    if (!item || item.response.heldUp) return false
    const { response, id, conceptId, ...question } = item
    const holds = await checkQuestions(ai, await model(), [question], concepts.find((c) => c.id === conceptId)!.quote, true)
    if (holds.length) {
      store.saveResponse(id, { ...response, heldUp: true })
      return false
    }
    // A question already on screen is still worth answering, and may be half typed. Anything else was chosen because of this answer.
    const keep = step.kind === 'question'
    store.together(() => {
      store.addEvent(courseId, { type: 'withdrawn', at: now(), conceptId, itemId: id })
      if (!keep) store.setStep(courseId, undefined)
    })
    return !keep
  }

  /** Reads an answer again with what the student says they meant. True when the next step has to be decided again. */
  async function reread(courseId: string, step: Step, meant: string): Promise<boolean> {
    const last = settled(store.events(courseId))
    if (!meant.trim() || !last || !canRephrase(last)) return false
    const { response, ...item } = last.item
    const { answer, why, more } = response
    const reading = await readAnswer(ai, await model(), item, { answer, why, more, meant }, more && response.followUp)
    // Anything but a question already on screen was chosen because of the old reading.
    const keep = step.kind === 'question'
    store.together(() => {
      store.saveResponse(item.id, { ...response, meant, words: reading.words })
      store.addEvent(courseId, {
        type: 'followedUp', at: now(), conceptId: item.conceptId, itemId: item.id, reasoning: reading.reasoning, sure: reading.sure, rephrased: true,
        ...(reading.answer === 'right' && { answer: 'right' }),
      })
      if (!keep) store.setStep(courseId, undefined)
    })
    return !keep
  }

  function draft(courseId: string, stepId: string, written: Step['draft']) {
    touch(courseId)
    const step = store.step(courseId)
    if (step?.id !== stepId) return
    const draft = { answer: written.answer.slice(0, MAX_ANSWER), why: written.why.slice(0, MAX_ANSWER) }
    // Changing an answer that could not be marked takes it back.
    const same = step.submitted?.answer === draft.answer && step.submitted.why === draft.why
    store.setStep(courseId, { ...step, draft, submitted: same ? step.submitted : undefined })
  }

  /** Call often. A gap since the last call is time away, which must not use up the session. */
  function touch(courseId: string) {
    const [at, before] = [now(), store.seenAt(courseId)]
    const step = store.step(courseId)
    store.together(() => {
      if (at - before > AWAY && step?.kind !== 'finish' && store.events(courseId).length) store.addEvent(courseId, { type: 'resumed', at, away: at - before })
      store.see(courseId, at)
    })
  }

  const decision = (courseId: string): Decision => decide({ ...store.course(courseId), elsewhere: elsewhere(store, courseId) }, store.events(courseId), now())

  async function mark(courseId: string, step: Step) {
    if ((step.kind !== 'question' && step.kind !== 'followUp') || !step.submitted) return
    const item = store.item(step.itemId)
    const { at, answer, why } = step.submitted
    const about = { at, conceptId: item.conceptId, itemId: item.id }

    if (step.kind === 'question') {
      const reading = await readAnswer(ai, await model(), item, { answer, why })
      store.together(() => {
        store.saveResponse(item.id, { answer, why, words: reading.words, followUp: reading.followUp })
        store.addEvent(courseId, {
          ...about,
          type: 'answered',
          question: item.question,
          format: item.kind === 'choice' ? 'choice' : 'typed',
          answer: reading.answer,
          reasoning: reading.reasoning,
          sure: reading.sure,
          hints: step.hintsShown,
        })
        store.setStep(courseId, undefined)
      })
      return
    }
    const first = item.response!
    // Saying nothing more is not a mistaken idea. It just leaves the reasoning unknown.
    const reading = answer.trim()
      ? await readAnswer(ai, await model(), item, { answer: first.answer, why: first.why, more: answer }, first.followUp)
      : { reasoning: 'unclear' as const, sure: true, words: '' }
    store.together(() => {
      store.saveResponse(item.id, { ...first, more: answer, words: reading.words || first.words })
      store.addEvent(courseId, { ...about, type: 'followedUp', reasoning: reading.reasoning, sure: reading.sure })
      store.setStep(courseId, undefined)
    })
  }

  async function prepare(courseId: string, next: Decision) {
    const base = { id: crypto.randomUUID(), reason: next.reason, conceptId: next.conceptId, draft: { answer: '', why: '' } }
    if (next.move === 'finish') return store.setStep(courseId, { ...base, kind: 'finish' })
    if (next.move === 'offerSetAside') return store.setStep(courseId, { ...base, kind: 'stuck' })

    const concept = store.course(courseId).concepts.find((c) => c.id === next.conceptId)!
    if (next.move === 'followUp') {
      const itemId = (store.events(courseId)[next.evidence[0]] as Extract<Event, { type: 'answered' }>).itemId
      return store.setStep(courseId, { ...base, kind: 'followUp', itemId, hintsAllowed: false, hintsShown: 0 })
    }
    if (next.move === 'teach') {
      const events = store.events(courseId)
      const last = readConcept(events, concept.id).attempts.at(-1)
      const item = last && store.item(last.itemId)
      const before = events.findLast((e) => (e.type === 'taught' || (e.type === 'withdrawn' && 'wrong' in e)) && e.conceptId === concept.id)
      const request = {
        concept,
        situation: next.situation,
        student: item?.response && { question: item.text, answer: item.response.answer, why: explained(item.response) },
        rejected: before?.type === 'withdrawn' && 'wrong' in before ? before.wrong : undefined,
      }
      let lesson: Lesson
      if (next.method === 'visual') {
        // If no picture passes its checks, use the best other method that wasn't just tried.
        const taught = events.findLast((e) => e.type === 'taught' && e.conceptId === concept.id) as Extract<Event, { type: 'taught' }> | undefined
        const backup = pickMethod(next.considered.filter((e) => e.method !== 'visual'), taught?.method === 'repair' ? undefined : taught?.method)
        lesson = await teachWithPicture(ai, await model(), { ...request, picture: concept.picture === 'causes' ? 'causes' : 'graph', backup: backup === 'explanation' ? 'explanation' : 'workedExample' })
      } else lesson = await teach(ai, await model(), { ...request, method: next.method })
      return store.setStep(courseId, { ...base, kind: 'lesson', lesson, method: lesson.method, situation: next.situation })
    }
    await stock(courseId, concept.id, next.question)
    const item = store.unused(concept.id, next.question)
    if (!item) throw new AiError('bad_output', "ChatGPT's questions didn't pass our checks.")
    store.together(() => {
      store.markAsked(item.id)
      store.setStep(courseId, { ...base, kind: 'question', itemId: item.id, hintsAllowed: next.hints, hintsShown: 0 })
    })
  }

  /** Checks what the student's own notes say, once per course, one sentence at a time. */
  function checkNotes(courseId: string): Promise<void> {
    const underway = checkingNotes.get(courseId)
    if (underway) return underway
    const { concepts } = store.course(courseId)
    if (concepts.every((c) => c.notesCheck)) return Promise.resolve()
    const job = (async () => {
      const sentences = concepts.map((c) => c.quote.split(/(?<=[.!?])\s+/))
      const claims = sentences.flatMap((list, c) => list.map((text, i) => ({ id: `${c}-${i}`, text, quote: null })))
      const { rulings } = await checkFacts(ai, { model: await model(), claims, notes: '', context: 'Sentences from a student’s own notes, in order.' })
      const doubted = claims.flatMap(({ id, text }, i) => (rulings[i].reason === 'contradicted' ? [{ id, says: text, objection: rulings[i].correction ?? '' }] : []))
      const wrong = await confirmMistakes(ai, await model(), doubted)
      const results = new Map(rulings.map((r) => [r.id, r]))
      store.setConcepts(courseId, concepts.map((concept, c) => {
        const mine = sentences[c].map((says, i) => ({ says, ruling: results.get(`${c}-${i}`)! }))
        const mistakes = mine.filter((m) => wrong.has(m.ruling.id)).map((m) => ({ says: m.says, correct: m.ruling.correction ?? '' }))
        return { ...concept, notesCheck: { ok: mine.every((m) => m.ruling.show || (m.ruling.reason === 'contradicted' && !wrong.has(m.ruling.id))), mistakes } }
      }))
    })().finally(() => checkingNotes.delete(courseId))
    checkingNotes.set(courseId, job)
    return job
  }

  /** Makes sure a checked question of this kind is waiting, trying twice. */
  async function stock(courseId: string, conceptId: string, question: Question) {
    const underway = writing.get(`${conceptId} ${question}`)
    if (underway) await underway.catch(() => {})
    for (let tries = 0; tries < 2 && !store.unused(conceptId, question); tries++) await write(courseId, conceptId, [question])
  }

  function write(courseId: string, conceptId: string, wanted: Question[]): Promise<void> {
    const { concepts, notes } = store.course(courseId)
    const keys = wanted.map((question) => `${conceptId} ${question}`)
    const job = (async () => {
      const earlier = concepts.flatMap((c) => store.items(c.id)).map((i) => i.text)
      const items = await writeQuestions(ai, await model(), concepts.find((c) => c.id === conceptId)!, wanted, earlier, notes)
      store.together(() => store.addItems(courseId, conceptId, items))
    })().finally(() => keys.forEach((key) => writing.delete(key)))
    keys.forEach((key) => writing.set(key, job))
    return job
  }

  /** Writes likely next questions while the student is busy with this step. Never fails out loud: next() will try again. */
  async function getAhead(courseId: string) {
    const step = store.step(courseId)
    if (step?.kind !== 'lesson' && step?.kind !== 'question') return
    const conceptId = step.conceptId!
    // Most recalls go well, and then this idea needs nothing more. Writing for a miss would waste the student's plan.
    const recalling = step.kind === 'question' && store.item(step.itemId).question === 'recall'
    const likely: Question[] = recalling ? [] : step.kind === 'lesson' ? ['check', 'transfer', 'recall'] : ['check', 'transfer']
    const missing = likely.filter(
      (question) => !store.unused(conceptId, question) && !writing.has(`${conceptId} ${question}`),
    )
    const jobs = missing.length ? [write(courseId, conceptId, missing)] : []
    // What would come next if this idea were finished?
    const after = decide(store.course(courseId), [...store.events(courseId), { type: 'chose', at: now(), conceptId, choice: 'setAside' }], now())
    if (after.move === 'ask' && after.conceptId) jobs.push(stock(courseId, after.conceptId, after.question))
    await Promise.allSettled(jobs)
  }

  function show(courseId: string): Screen {
    const course = store.course(courseId)
    const events = store.events(courseId)
    const step = store.step(courseId)
    const name = (id?: string) => course.concepts.find((c) => c.id === id)?.name ?? ''
    return {
      courseId,
      title: course.title,
      minutesLeft: Math.max(0, Math.round(timeLeft(events, now()))),
      path: course.concepts.map((c) => ({ id: c.id, name: c.name, status: readConcept(events, c.id).status, current: c.id === step?.conceptId })),
      feedback: step?.kind === 'followUp' ? undefined : feedback(events),
      withdrawn: withdrawn(events),
      step: step && { id: step.id, reason: REASONS[step.reason], concept: name(step.conceptId), draft: step.draft, ...details(step, course, events) },
    }
  }

  function details(step: Step, course: SavedCourse, events: Event[]) {
    const name = (id: string) => course.concepts.find((c) => c.id === id)!.name
    if (step.kind === 'question') {
      const item = store.item(step.itemId)
      return {
        kind: 'question' as const,
        purpose: item.question,
        text: item.text,
        format: item.kind,
        choices: item.choices,
        hints: item.hints.slice(0, step.hintsShown),
        moreHints: step.hintsAllowed && step.hintsShown < item.hints.length,
      }
    }
    if (step.kind === 'followUp') {
      const item = store.item(step.itemId)
      const { answer, why, words, followUp } = item.response!
      return { kind: 'followUp' as const, question: item.text, yours: { answer, why }, words, ask: followUp }
    }
    if (step.kind === 'lesson') {
      const { quote, notesCheck } = course.concepts.find((c) => c.id === step.conceptId)!
      return { kind: 'lesson' as const, lesson: step.lesson, heldUp: !!step.heldUp, notes: quote, notesMistakes: notesCheck?.mistakes ?? [] }
    }
    if (step.kind === 'stuck') return { kind: 'stuck' as const }
    const { shown, started, notYet } = summarize(course, events)
    // Two ideas can cover the same sentence of the notes.
    const mistakes = new Map(course.concepts.flatMap((c) => c.notesCheck?.mistakes ?? []).map((m) => [m.says, m]))
    return { kind: 'finish' as const, shown: shown.map((s) => ({ name: name(s.conceptId), reviewAt: s.reviewAt })), started: started.map(name), notYet: notYet.map(name), notesMistakes: [...mistakes.values()] }
  }

  function withdrawn(events: Event[]): Screen['withdrawn'] {
    const last = events.findLast((e) => e.type !== 'resumed')
    if (last?.type !== 'withdrawn') return undefined
    return 'wrong' in last ? { about: 'lesson', said: last.wrong.map((w) => w.text) } : { about: 'answer' }
  }

  /** The question just answered, if nothing has happened since. Taking back a lesson doesn't change what it answered. */
  function answered(events: Event[]): SavedItem | undefined {
    const last = events.findLast((e) => e.type !== 'resumed' && !(e.type === 'withdrawn' && 'wrong' in e))
    return last?.type === 'answered' || last?.type === 'followedUp' ? store.item(last.itemId) : undefined
  }

  type Settled = { item: SavedItem & { response: SavedResponse }; attempt: Attempt }
  /** The answer just given and what we made of it, once there is nothing left to ask about it. */
  function settled(events: Event[]): Settled | undefined {
    const item = answered(events)
    const attempt = item && readConcept(events, item.conceptId).attempts.findLast((a) => a.itemId === item.id)
    return attempt && item.response && !needsFollowUp(attempt) ? { item: { ...item, response: item.response }, attempt } : undefined
  }

  /** Once per answer, and only where ChatGPT read the student's words and wasn't happy with them. */
  function canRephrase({ item, attempt }: Settled): boolean {
    if (attempt.rephrased) return false
    const { answer, why, more } = item.response
    // Without a calculated result, whether the answer is right was a reading too.
    if (attempt.answer === 'wrong' && !checkAnswer(item, answer)) return true
    return ['flawed', 'unclear'].includes(attempt.reasoning) && (item.kind === 'words' || !!(why || more))
  }

  function feedback(events: Event[]): Screen['feedback'] {
    const last = settled(events)
    if (!last) return undefined
    const { item, attempt } = last
    const { answer, words, heldUp } = item.response
    const maths = item.kind === 'maths' ? toLatex(item.answer) : undefined
    return {
      question: item.text,
      answer: attempt.answer,
      yours: { answer, why: explained(item.response) },
      words,
      reasoning: attempt.reasoning,
      rightAnswer: maths ? `$${maths}$` : item.answer,
      why: item.why,
      heldUp: !!heldUp,
      rephrased: attempt.rephrased,
      canRephrase: canRephrase(last),
    }
  }

  return { create, start, review, next, act, draft, touch, getAhead }
}
