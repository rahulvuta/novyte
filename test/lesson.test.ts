import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, beforeEach, test } from 'node:test'
import { readEvidence, readHome } from '../src/main/evidence.ts'
import { AiError, type Ai } from '../src/main/ai.ts'
import { createLesson, type Screen } from '../src/main/lesson.ts'
import { openStore, type Store } from '../src/main/store.ts'
import { recheckLesson } from '../src/main/tasks/teach-picture.ts'

const MIN = 60_000
const NOTES = 'Integration by parts reverses the product rule. Choose u to be the part that gets simpler when you differentiate it.'
const SECRET = 'SECRET-WHY'

let dir: string
let store: Store
let lesson: ReturnType<typeof createLesson>
let clock: number
/** What the pretend ChatGPT says, by task. Each test changes only what it is about. */
let says: Record<string, (input: any) => any>
let asked: string[]
let written: number

const item = (question: string, n: number) => ({
  question, text: `${question} ${n}: integrate x e^x`, kind: 'maths', choices: [], answer: `x*e^x - e^x + ${n} + C`, why: SECRET, wrongIdeas: [], hints: ['Look at x.', 'Let u = x.'],
})
const reading = (reasoning: string, studentWords = '', confident = true) => () => ({ thinking: '', answerIsRight: true, reasoning, studentWords, confident, followUp: 'What if the order were swapped?' })

function open() {
  store = openStore(join(dir, 'test.db'))
  const ai = {
    ask: async ({ name, input }: any) => {
      asked.push(name)
      let parsed = input
      try { parsed = JSON.parse(input) } catch {}
      return { data: says[name](parsed), inputTokens: 0, outputTokens: 0, ms: 0, searches: 0 }
    },
  } as unknown as Ai
  lesson = createLesson({ store, ai, model: async () => 'test', now: () => clock })
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'novyte-'))
  clock = Date.UTC(2027, 0, 4, 16)
  asked = []
  written = 0
  says = {
    map_notes: () => ({ title: 'Parts', subject: 'calculus', concepts: [{ id: 'c1', name: 'Choosing u', goal: 'Choose u', importance: 5, needs: ['c1', 'gone'], picture: 'none', quote: 'Choose u to be the part that gets simpler' }, { id: 'c2', name: 'Made up', goal: 'x', importance: 1, needs: [], picture: 'none', quote: 'words that are not in the notes' }] }),
    questions: ({ write }) => ({ questions: write.map((q: string) => item(q, ++written)) }),
    solve: (questions) => ({ answers: questions.map((q: any) => ({ id: q.id, working: '', answer: 'e^x (x - 1)' })) }),
    fact_check: ({ statements }) => ({ verdicts: statements.map((s: any) => ({ id: s.id, working: '', verdict: 'supported', quoteSaysThis: s.quote ? true : null, correction: null })) }),
    confirm_mistakes: (doubted) => ({ results: doubted.map((d: any) => ({ id: d.id, working: '', realMistake: true })) }),
    lesson: () => ({ title: 'Why simpler wins', parts: [{ text: 'First part.', quote: null }, { text: 'Second part.', quote: null }] }),
    reading: reading('sound', 'x gets simpler'),
  }
  open()
})
afterEach(() => {
  store.close()
  rmSync(dir, { recursive: true, force: true })
})

async function begin() {
  const { courseId } = await lesson.create(NOTES, 35)
  return lesson.next(courseId)
}
const answer = (s: Screen, text = 'x e^x - e^x + C', why = 'x gets simpler') => lesson.act(s.courseId, s.step!.id, { type: 'answer', answer: text, why })
function is<K extends NonNullable<Screen['step']>['kind']>(s: Screen, kind: K) {
  assert.equal(s.step?.kind, kind)
  return s.step as Extract<NonNullable<Screen['step']>, { kind: K }>
}

test('a student who understands goes from first look to a new setting to the end', async () => {
  let s = await begin()
  assert.deepEqual(s.path.map((p) => p.name), ['Choosing u'], 'an idea with an invented quote is dropped')
  assert.equal(is(s, 'question').purpose, 'probe')
  assert.ok(!JSON.stringify(s).includes(SECRET) && !JSON.stringify(s).includes('x*e^x'), 'the answer key stays out of the window')

  s = await answer(s)
  assert.deepEqual([s.feedback?.answer, s.feedback?.words, s.feedback?.why, s.step], ['right', 'x gets simpler', SECRET, undefined], 'the result shows before the next question is written')
  s = await lesson.next(s.courseId)
  assert.equal(is(s, 'question').purpose, 'transfer')

  s = await answer(s)
  assert.equal(s.path[0].status, 'verified')
  assert.deepEqual(is(s, 'finish').shown.map((c) => c.name), ['Choosing u'])
  assert.ok(!asked.includes('lesson'))
})

test('a right answer for a wrong reason gets a follow-up, then a lesson on that idea', async () => {
  let s = await begin()
  says.reading = reading('flawed', 'it comes first')
  s = await answer(s, 'x e^x - e^x + C', 'x because it comes first')
  assert.deepEqual([is(s, 'followUp').words, is(s, 'followUp').ask], ['it comes first', 'What if the order were swapped?'])
  assert.equal(s.feedback, undefined, 'does not give the result away before the follow-up')
  assert.ok(!JSON.stringify(s).includes(SECRET))

  s = await lesson.act(s.courseId, s.step!.id, { type: 'more', text: 'still whatever comes first' })
  assert.deepEqual([s.step, s.feedback?.answer, s.feedback?.reasoning], [undefined, 'right', 'flawed'])

  let taughtWith: any
  says.lesson = (input) => ((taughtWith = input), { title: 'T', parts: [{ text: 'One.', quote: null }] })
  s = await lesson.next(s.courseId)
  assert.equal(is(s, 'lesson').reason, "One idea is getting in the way. Let’s look at that.")
  assert.equal(taughtWith.student.why, 'x because it comes first\n\nstill whatever comes first')

  await lesson.act(s.courseId, s.step!.id, { type: 'read' })
  s = await lesson.next(s.courseId)
  assert.deepEqual([is(s, 'question').purpose, is(s, 'question').moreHints], ['check', true])
  s = await lesson.act(s.courseId, s.step!.id, { type: 'hint' })
  assert.deepEqual(is(s, 'question').hints, ['Look at x.'])
  says.reading = reading('sound', 'x gets simpler')
  await answer(s)
  s = await lesson.next(s.courseId)
  assert.equal(s.step?.reason, 'You got there with a hint. Now try one without.')
})

test('closing the app mid-question brings back the same question, the typing and the time', async () => {
  const before = await begin()
  for (let i = 0; i < 5; i++) {
    clock += MIN
    lesson.touch(before.courseId)
  }
  lesson.draft(before.courseId, before.step!.id, { answer: 'x e^', why: 'because' })
  store.close()
  clock += 9 * 60 * MIN
  open()
  const after = await lesson.start(before.courseId, 50)
  assert.deepEqual(after.step, { ...before.step, draft: { answer: 'x e^', why: 'because' } })
  assert.equal(after.minutesLeft, 30)
})

test('an answer given while ChatGPT is down is kept, and marked once it is back', async () => {
  const s = await begin()
  const working = says.reading
  says.reading = () => { throw new AiError('unavailable', 'down') }
  await assert.rejects(answer(s), { kind: 'unavailable' })
  store.close()
  open()
  await assert.rejects(lesson.next(s.courseId), { kind: 'unavailable' })
  says.reading = working
  const after = await lesson.next(s.courseId)
  assert.equal(after.feedback?.yours.answer, 'x e^x - e^x + C')
  assert.equal(is(after, 'question').purpose, 'transfer')
})

test('after an outage the student can change the answer and send it again', async () => {
  const s = await begin()
  const working = says.reading
  says.reading = () => { throw new AiError('unavailable', 'down') }
  await assert.rejects(answer(s, 'x e^x'), { kind: 'unavailable' })
  lesson.draft(s.courseId, s.step!.id, { answer: 'x e^x - e^x', why: 'x gets simpler' })
  assert.equal((await lesson.next(s.courseId)).step?.draft.answer, 'x e^x - e^x', 'the old answer is no longer waiting to be marked')
  says.reading = working
  assert.equal((await answer(s, 'x e^x - e^x')).feedback?.answer, 'right')
})

test('a failure while writing ahead is retried, not shown', async () => {
  const s = await begin()
  const working = says.questions
  says.questions = () => { throw new AiError('unavailable', 'down') }
  const ahead = lesson.getAhead(s.courseId)
  says.questions = working
  const [after] = await Promise.all([answer(s).then(() => lesson.next(s.courseId)), ahead])
  assert.equal(is(after, 'question').purpose, 'transfer')
})

test('a double click counts one answer, and a click on an old screen counts none', async () => {
  const s = await begin()
  await Promise.all([answer(s), answer(s)])
  await answer(s)
  assert.equal(store.events(s.courseId).filter((e) => e.type === 'answered').length, 1)
})

test('a question the blind solver disagrees with is never asked', async () => {
  const solver = (answers: string[]) => (questions: any) => ({ answers: questions.map((q: any) => ({ id: q.id, working: '', answer: answers.shift() ?? 'none' })) })
  says.solve = solver(['x e^x + e^x', 'x e^x - e^x'])
  assert.equal(is(await begin(), 'question').text, 'probe 2: integrate x e^x', 'the first one was thrown away')
  says.solve = solver([])
  const { courseId } = await lesson.create(NOTES, 35)
  await assert.rejects(lesson.next(courseId), { kind: 'bad_output' })
})

test('questions are written ahead, so moving on needs no writing', async () => {
  says.map_notes = () => ({ title: 'T', subject: 's', concepts: ['c1', 'c2'].map((id) => ({ id, name: id, goal: 'g', importance: 3, needs: [], picture: 'none', quote: 'Integration by parts reverses the product rule.' })) })
  let s = await begin()
  await Promise.all([lesson.getAhead(s.courseId), lesson.getAhead(s.courseId)])
  assert.equal(asked.filter((a) => a === 'questions').length, 3, 'first question, rest of this idea, start of the next')
  s = await answer(s)
  assert.deepEqual([s.step?.concept, is(s, 'question').purpose], ['c1', 'transfer'])
  s = await answer(s)
  assert.deepEqual([s.step?.concept, is(s, 'question').purpose], ['c2', 'probe'])
  assert.equal(asked.filter((a) => a === 'questions').length, 3)
})

test('a wrong part of a lesson is rewritten, and if it stays wrong the student sees their own notes', async () => {
  const wrong = (bad: (text: string) => boolean) => ({ statements }: any) => ({
    verdicts: statements.map((s: any) => ({ id: s.id, working: '', verdict: bad(s.text) ? 'contradicted' : 'supported', quoteSaysThis: null, correction: bad(s.text) ? 'The fix.' : null })),
  })
  let s = await begin()
  says.reading = reading('flawed', 'dunno')
  says.fact_check = wrong((t) => t === 'Second part.')
  let rejected: any
  const first = says.lesson
  says.lesson = (input) => (input.rejected ? ((rejected = input.rejected), { title: 'T', parts: [{ text: 'Fixed part.', quote: null }] }) : first(input))
  s = await lesson.next((await answer(s, 'x', 'dunno')).courseId)
  assert.deepEqual(rejected, [{ text: 'Second part.', problem: 'The fix.' }])
  assert.deepEqual(is(s, 'lesson').lesson.parts.map((p) => p.text), ['Fixed part.'])

  says.lesson = first
  s = await lesson.act(s.courseId, s.step!.id, { type: 'anotherWay' })
  s = await lesson.next(s.courseId)
  assert.deepEqual([is(s, 'lesson').reason, is(s, 'lesson').lesson.notesOnly], ["Let’s come at it a different way.", true])
  assert.equal(is(s, 'lesson').lesson.parts[0].text, 'Choose u to be the part that gets simpler')
})

test('a mistake in the notes is reported, and those notes are never used to teach', async () => {
  const bad = 'Choose u to be the part that gets simpler'
  says.fact_check = ({ statements }) => ({ verdicts: statements.map((s: any) => ({ id: s.id, working: '', verdict: [bad, 'Second part.'].includes(s.text) ? 'contradicted' : 'supported', quoteSaysThis: null, correction: 'The true version.' })) })
  let taughtWith: any
  const lessonText = says.lesson
  says.lesson = (input) => ((taughtWith = input), lessonText(input))
  let s = await begin()
  assert.ok(!JSON.stringify(s).includes('The true version.'), 'a correction would give the first question away')
  s = await answer(s, '', '')
  await assert.rejects(lesson.next(s.courseId), { kind: 'bad_output' }, 'better nothing than notes known to be wrong')
  assert.deepEqual(taughtWith.mistakesInNotes, [{ says: bad, correct: 'The true version.' }])

  says.lesson = () => ({ title: 'T', parts: [{ text: 'First part.', quote: null }] })
  s = await lesson.next(s.courseId)
  assert.deepEqual(is(s, 'lesson').notesMistakes, [{ says: bad, correct: 'The true version.' }])
})

test('notes are not called wrong over a simplification every textbook makes', async () => {
  says.fact_check = ({ statements }) => ({ verdicts: statements.map((s: any) => ({ id: s.id, working: '', verdict: s.text.startsWith('Choose u') || s.text === 'Second part.' ? 'contradicted' : 'supported', quoteSaysThis: null, correction: 'Usually, choose u to be simpler.' })) })
  let referee: any
  says.confirm_mistakes = (doubted) => ((referee = doubted), { results: doubted.map((d: any) => ({ id: d.id, working: '', realMistake: false })) })
  const s = await lesson.next((await answer(await begin(), '', '')).courseId)
  assert.deepEqual(referee.map((d: any) => [d.says, d.objection]), [['Choose u to be the part that gets simpler', 'Usually, choose u to be simpler.']])
  assert.deepEqual([is(s, 'lesson').notesMistakes, is(s, 'lesson').lesson.notesOnly], [[], true], 'and they can still stand in for a lesson that failed')
})

test('a written answer is judged on the reason inside it, not on an empty box', async () => {
  const written = says.questions
  says.questions = (input) => ({ questions: written(input).questions.map((q: any) => ({ ...q, kind: 'words' })) })
  let sent: any
  says.reading = (input) => ((sent = input), reading('sound', 'gets simpler')())
  await answer(await begin(), 'x, because it gets simpler', '')
  assert.ok(!('why' in sent.student))
})

test('a student who never needs a lesson still hears about a mistake in their notes', async () => {
  says.fact_check = ({ statements }) => ({ verdicts: statements.map((s: any) => ({ id: s.id, working: '', verdict: s.text.startsWith('Choose u') ? 'contradicted' : 'supported', quoteSaysThis: null, correction: 'The true version.' })) })
  const idea = { goal: 'Choose u', importance: 5, needs: [], picture: 'none', quote: 'Choose u to be the part that gets simpler' }
  says.map_notes = () => ({ title: 'Parts', subject: 'calculus', concepts: [{ ...idea, id: 'c1', name: 'One' }, { ...idea, id: 'c2', name: 'Two' }] })
  let s = await begin()
  for (let i = 0; i < 4; i++) s = await answer(s.step ? s : await lesson.next(s.courseId))
  assert.deepEqual(is(s, 'finish').notesMistakes.map((m) => m.correct), ['The true version.'], 'once, though two ideas share the sentence')
})

test('a true part with a bad quote is kept, without the "from your notes" label', async () => {
  says.lesson = () => ({ title: 'T', parts: [{ text: 'True.', quote: 'words that are not in the notes' }] })
  const s = await lesson.next((await answer(await begin(), '', '')).courseId)
  assert.deepEqual(is(s, 'lesson').lesson.parts.map((p) => [p.text, p.fromNotes]), [['True.', false]])
  assert.equal(asked.filter((a) => a === 'lesson').length, 1, 'no rewrite needed')
})

const GRAPH = {
  xName: 'u', yName: 'v', xMin: 0, xMax: 1.6, tangentAt: null, slider: { name: 'right edge', from: 0.4, to: 1.5 },
  curves: [{ name: 'v = sin u', formula: 'sin(x)' }], areas: [{ name: 'under', top: 'sin(x)', bottom: '0', from: '0', to: 'a' }],
}
const drawn = (more = {}) => ({
  title: 'Two areas', picture: GRAPH, guess: { question: 'What happens to the area?', choices: ['It grows', 'It shrinks'], answer: 'It grows', why: 'The edge moves right.' },
  parts: [{ text: 'A curve.', quote: null }, { text: 'It grew.', quote: null }], ...more,
})
/** Up to the point where the student has read a worked example and asked for another way. */
async function anotherWay() {
  const map = says.map_notes
  says.map_notes = (input) => { const mapped = map(input); return { ...mapped, concepts: mapped.concepts.map((c: any) => ({ ...c, picture: 'graph' })) } }
  const s = await lesson.next((await answer(await begin(), '', '')).courseId)
  assert.equal(is(s, 'lesson').lesson.method, 'workedExample')
  const solve = says.solve
  says.solve = (questions) => (questions[0].id === 'guess' ? { answers: [{ id: 'guess', working: '', answer: 'It grows' }] } : solve(questions))
  await lesson.act(s.courseId, s.step!.id, { type: 'anotherWay' })
  return s.courseId
}
const taughtBy = async (courseId: string, s: Screen) => {
  await lesson.act(courseId, s.step!.id, { type: 'read' })
  return store.events(courseId).findLast((e) => e.type === 'taught')
}

test('asking for another way can bring a picture, checked label by label before it is shown', async () => {
  const id = await anotherWay()
  says.picture_lesson = () => drawn()
  const checked: string[] = []
  const check = says.fact_check
  says.fact_check = (input) => (checked.push(...input.statements.map((s: any) => s.text)), check(input))
  const s = await lesson.next(id)
  assert.deepEqual([is(s, 'lesson').lesson.picture, is(s, 'lesson').lesson.guess?.answer], [{ kind: 'graph', ...GRAPH }, 'It grows'])
  assert.equal(checked.filter((text) => text.includes('is correctly labelled "under"')).length, 1)
  assert.equal(((await taughtBy(id, s)) as any).method, 'visual')
})

test('a picture that fails any check is replaced by a method not just tried, and saved as that method', async () => {
  const check = says.fact_check
  const bad: [string, () => void][] = [
    ['cannot be drawn', () => (says.picture_lesson = () => drawn({ picture: { ...GRAPH, curves: [{ name: 'f', formula: 'what(x)' }] } }))],
    ['has a wrong label', () => (says.fact_check = ({ statements }) => ({ verdicts: statements.map((s: any) => ({ id: s.id, working: '', verdict: s.text.includes('labelled "under"') ? 'contradicted' : 'supported', quoteSaysThis: null, correction: null })) }))],
    ['never arrives', () => (says.picture_lesson = () => { throw new AiError('limit', 'Too many requests.') })],
    ['asks for a guess the blind solver disagrees with', () => (says.picture_lesson = () => drawn({ guess: { ...drawn().guess, answer: 'It shrinks' } }))],
  ]
  for (const [why, breakIt] of bad) {
    const [solve, map] = [says.solve, says.map_notes]
    const id = await anotherWay()
    says.picture_lesson = () => drawn()
    breakIt()
    const s = await lesson.next(id)
    assert.deepEqual([is(s, 'lesson').lesson.picture, is(s, 'lesson').lesson.method], [undefined, 'explanation'], why)
    assert.equal(((await taughtBy(id, s)) as any).method, 'explanation')
    Object.assign(says, { fact_check: check, solve, map_notes: map })
  }
})

test('the checker is never told that a diagram’s links are true', async () => {
  const map = says.map_notes
  const id = await anotherWay()
  const course = store.course(id)
  store.setConcepts(id, course.concepts.map((c) => ({ ...c, picture: 'causes' as const })))
  says.map_notes = map
  says.picture_lesson = () => drawn({ picture: {
    switches: [{ id: 's', name: 'Insulin', off: 'is low', on: 'is high' }], things: [{ id: 't', name: 'Blood glucose', up: 'rises', down: 'falls' }], links: [{ from: 's', to: 't', effect: 'raises' }],
  } })
  let sent: any
  const check = says.fact_check
  says.fact_check = (input) => ((sent = input.context?.startsWith('One lesson') ? input : sent), check(input))
  await lesson.next(id)
  assert.equal(sent.statements.filter((s: any) => /when "Insulin" goes from "is low" to "is high", as a direct result "Blood glucose" rises/.test(s.text)).length, 1, 'the wrong link is there to be judged')
  assert.doesNotMatch(sent.context, /glucose" rises|raises/)
})

test('the guess is solved from what the student can see, without the result', async () => {
  const id = await anotherWay()
  says.picture_lesson = () => drawn()
  let seen = ''
  says.solve = (questions) => ((seen = questions[0].question), { answers: [{ id: 'guess', working: '', answer: 'none' }] })
  assert.equal(is(await lesson.next(id), 'lesson').lesson.picture, undefined, 'nobody could have known')
  assert.match(seen, /A curve\.[^]*from 0\.4 to 1\.5/)
  assert.doesNotMatch(seen, /a = 0\.4,|area "under" =/)
})

test('"I don\'t know" is taken as an honest blank, with no reading of the reasoning', async () => {
  const s = await answer(await begin(), '', '')
  assert.deepEqual([s.feedback?.answer, asked.includes('reading')], ['blank', false])
  is(await lesson.next(s.courseId), 'lesson')
})

test('the evidence shows the student’s own words, and never the answer key', async () => {
  says.reading = reading('flawed', 'it comes first')
  const first = await answer(await begin(), 'x e^x - e^x + C', 'it comes first')
  const waiting = readEvidence(store, first.courseId).ideas[0].answers[0]
  assert.deepEqual([waiting.waiting, waiting.yours.why], [true, 'it comes first'])
  await lesson.act(first.courseId, first.step!.id, { type: 'more', text: 'It is the first letter' })
  const { title, ideas } = readEvidence(store, first.courseId)
  const [shown] = ideas[0].answers
  assert.equal(title, 'Parts')
  assert.equal(ideas[0].status, 'learning')
  assert.deepEqual([shown.waiting, shown.reasoning, shown.words, shown.yours], [false, 'flawed', 'it comes first', { answer: 'x e^x - e^x + C', why: 'it comes first\n\nIt is the first letter' }])
  assert.doesNotMatch(JSON.stringify(ideas), new RegExp(SECRET))
})

test('a saved copy holds everything, and deleting leaves nothing behind in the file', async () => {
  const s = await answer(await begin(), 'x e^x - e^x + C', 'PRIVATE-WORDS')
  const [copy] = store.everything()
  assert.equal(copy.notes, NOTES)
  assert.deepEqual(copy.events, store.events(s.courseId))
  assert.ok(copy.questions.some((q) => q.response?.why === 'PRIVATE-WORDS'))
  const saved = () => ['test.db', 'test.db-wal'].map((name) => readFileSync(join(dir, name), 'latin1')).join('')
  assert.match(saved(), /PRIVATE-WORDS/)
  store.erase()
  assert.deepEqual(store.everything(), [])
  assert.doesNotMatch(saved(), /PRIVATE-WORDS|Integration by parts/)
})

test('what helped in one course is used in the next', async () => {
  says.reading = reading('unclear')
  const wrong = () => ((says.reading = () => ({ ...reading('unclear')(), answerIsRight: false })), undefined)
  wrong()
  const teachAfterMiss = async () => {
    const s = await answer(await begin(), 'x^2', 'guess')
    is(await lesson.next(s.courseId), 'lesson')
    return s.courseId
  }
  const method = (id: string) => (store.step(id) as { method?: string }).method
  const first = await teachAfterMiss()
  assert.equal(method(first), 'workedExample')
  const check = await lesson.act(first, store.step(first)!.id, { type: 'read' })
  await answer(check.step ? check : await lesson.next(first), 'x^2', 'guess')

  assert.equal(method(await teachAfterMiss()), 'explanation', 'the worked example didn’t help last time')
  const [example] = readEvidence(store, first).methods
  assert.deepEqual([example.tries, example.passed], [1, 0])
  const map = says.map_notes
  says.map_notes = (notes) => ({ ...map(notes), subject: 'Psychology ' })
  clock += MIN
  const other = readEvidence(store, (await begin()).courseId)
  assert.deepEqual([other.subject, other.methods[0].tries], ['psychology', 0], 'other subjects are not shown as this one')
  assert.deepEqual(store.subjects(), ['psychology', 'calculus'])
})

test('a review sets unfinished work aside and brings it back, typing and all', async () => {
  const idea = { goal: 'g', needs: [], picture: 'none', quote: 'Integration by parts reverses the product rule.' }
  says.map_notes = () => ({ title: 'Parts', subject: 'calculus', concepts: [{ ...idea, id: 'c1', name: 'One', importance: 5 }, { ...idea, id: 'c2', name: 'Two', importance: 1 }] })
  let s = await begin()
  const id = s.courseId
  while (s.step?.concept !== 'Two') s = s.step ? await answer(s) : await lesson.next(id)
  assert.equal(s.path[0].status, 'verified')
  lesson.draft(id, s.step.id, { answer: 'half an ans', why: 'because' })

  clock += 25 * 60 * MIN
  s = await lesson.review(id)
  assert.equal(s.step, undefined)
  s = await lesson.next(id)
  assert.deepEqual([is(s, 'question').purpose, s.step?.concept], ['recall', 'One'])
  asked = []
  await lesson.getAhead(id)
  assert.deepEqual(asked, [], 'nothing is written for a miss that may never come')
  assert.equal((await lesson.review(id)).step?.id, s.step?.id, 'pressing it again changes nothing')
  store.close()
  open()

  s = await answer(await lesson.start(id, 35))
  s = s.step ? s : await lesson.next(id)
  assert.equal(is(s, 'finish').reason, 'That’s everything that was due.')
  assert.equal(s.path[0].status, 'retained')
  s = await lesson.start(id, 35)
  assert.deepEqual([is(s, 'question').draft, s.step?.concept, s.minutesLeft], [{ answer: 'half an ans', why: 'because' }, 'Two', 35])
  assert.equal(store.paused(id), undefined)
})

test('a file from before reviews still opens', () => {
  store.close()
  const db = new DatabaseSync(join(dir, 'test.db'))
  db.exec('ALTER TABLE courses DROP COLUMN paused')
  db.close()
  open()
  const id = store.addCourse({ title: 'T', notes: 'n', concepts: [] }, 0)
  assert.equal(store.paused(id), undefined)
})

const doubt = (s: Screen, about: 'lesson' | 'answer') => lesson.act(s.courseId, s.step!.id, { type: 'looksWrong', about })
/** The fact checker finds fault with anything containing these words. */
const against = (words: string) => ({ statements }: any) => ({ verdicts: statements.map((s: any) => ({ id: s.id, working: '', verdict: s.text.includes(words) ? 'contradicted' : 'supported', quoteSaysThis: s.quote ? true : null, correction: s.text.includes(words) ? 'The truth.' : null })) })
async function lessonOnScreen() {
  const s = await begin()
  says.reading = reading('unclear')
  const { courseId } = await answer(s, 'x', '')
  return lesson.next(courseId)
}

test('a doubted lesson that holds up stays, and is not checked twice', async () => {
  let s = await lessonOnScreen()
  const before = is(s, 'lesson')
  asked = []
  s = await doubt(s, 'lesson')
  assert.deepEqual(is(s, 'lesson'), { ...before, heldUp: true })
  assert.equal(s.withdrawn, undefined)
  await doubt(s, 'lesson')
  assert.deepEqual(asked, ['fact_check'])
})

test('a doubted lesson that is wrong is taken back and written again, even if the app closes in between', async () => {
  let s = await lessonOnScreen()
  const { feedback } = s
  let checkedWith: any
  says.fact_check = (input) => ((checkedWith = input), against('Second')(input))
  s = await doubt(s, 'lesson')
  assert.ok(!JSON.stringify(checkedWith).match(/doubt|student/i), 'the checker is not told anyone doubts it')
  assert.deepEqual([s.step, s.withdrawn], [undefined, { about: 'lesson', said: ['Second part.'] }])
  store.close()
  open()

  let taughtWith: any
  says.lesson = (input) => ((taughtWith = input), { title: 'Better', parts: [{ text: 'All true.', quote: null }] })
  s = await lesson.next(s.courseId)
  assert.deepEqual(taughtWith.rejected, [{ text: 'Second part.', problem: 'The truth.' }])
  assert.deepEqual([is(s, 'lesson').lesson.title, is(s, 'lesson').heldUp, s.withdrawn?.about], ['Better', false, 'lesson'])
  assert.deepEqual(s.feedback, feedback, 'the answer the lesson is about stays beside it')
  s = await lesson.act(s.courseId, s.step!.id, { type: 'anotherWay' })
  assert.equal(s.withdrawn, undefined)
  await lesson.next(s.courseId)
  assert.equal(taughtWith.rejected, undefined, 'an old mistake is not brought up again')
})

test('a doubted answer key that is wrong is taken back, and the lesson it caused goes with it', async () => {
  let s = await lessonOnScreen()
  assert.equal(s.feedback?.answer, 'wrong')
  says.solve = (questions) => ({ answers: questions.map((q: any) => ({ id: q.id, working: '', answer: 'x' })) })
  s = await doubt(s, 'answer')
  assert.deepEqual([s.step, s.feedback, s.withdrawn, s.path[0].status], [undefined, undefined, { about: 'answer' }, 'new'])
  assert.deepEqual(readEvidence(store, s.courseId).ideas[0].answers, [])
  says.solve = (questions) => ({ answers: questions.map((q: any) => ({ id: q.id, working: '', answer: 'e^x (x - 1)' })) })
  assert.equal(is(await lesson.next(s.courseId), 'question').purpose, 'probe')
})

test('doubting an answer keeps the next question and what is typed there', async () => {
  let s = await lesson.next((await answer(await begin())).courseId)
  const typed = { answer: 'x sin', why: 'bec' }
  lesson.draft(s.courseId, s.step!.id, typed)
  const id = s.step!.id
  s = await doubt(s, 'answer')
  assert.deepEqual([s.feedback?.heldUp, s.step?.id, s.step?.draft], [true, id, typed])
  asked = []
  await doubt(s, 'answer')
  assert.deepEqual(asked, [], 'it is not checked twice')
})

test('taking back an answer keeps the next question and what is typed there', async () => {
  let s = await lesson.next((await answer(await begin())).courseId)
  const typed = { answer: 'x sin', why: 'bec' }
  const id = s.step!.id
  says.fact_check = (input) => {
    lesson.draft(s.courseId, id, typed)
    return against('right answer')(input)
  }
  s = await doubt(s, 'answer')
  assert.deepEqual([s.withdrawn, s.feedback, s.step?.id, s.step?.draft], [{ about: 'answer' }, undefined, id, typed])
})

test('doubted notes that are wrong are not used as the fallback again', async () => {
  const good = says.fact_check
  says.fact_check = against('part.')
  let s = await lessonOnScreen()
  assert.equal(is(s, 'lesson').lesson.notesOnly, true)
  says.fact_check = against('gets simpler')
  s = await doubt(s, 'lesson')
  assert.deepEqual(s.withdrawn, { about: 'lesson', said: ['Choose u to be the part that gets simpler'] })
  says.fact_check = against('part.')
  await assert.rejects(lesson.next(s.courseId), { kind: 'bad_output' })
  says.fact_check = good
  assert.equal(is(await lesson.next(s.courseId), 'lesson').lesson.notesOnly, false)
})

test('a check that fails to run changes nothing', async () => {
  const s = await lessonOnScreen()
  says.fact_check = () => { throw new AiError('limit', 'used up') }
  await assert.rejects(doubt(s, 'lesson'), { kind: 'limit' })
  assert.deepEqual(await lesson.start(s.courseId, 35), s)
})

test('a doubted picture is checked with its labels, its links and its guess', async () => {
  const picture = { kind: 'causes', switches: [{ id: 'w', name: 'Wolves', off: 'stay', on: 'are removed' }], things: [{ id: 'd', name: 'Deer', up: 'increase', down: 'decrease' }], links: [{ from: 'w', to: 'd', effect: 'raises' }] } as const
  let seen: any
  const ai = { ask: async ({ input, webSearch }: any) => ((seen = { ...JSON.parse(input), webSearch }), { data: against('Because fewer')(JSON.parse(input)) }) } as unknown as Ai
  const guess = { question: 'What happens to deer?', choices: ['They increase', 'They decrease'], answer: 'They increase', why: 'Because fewer are eaten.' }
  const wrong = await recheckLesson(ai, 'test', { title: 'T', method: 'visual', notesOnly: false, picture: picture as any, guess, parts: [{ id: 'p1', text: 'One.', fromNotes: false }] })
  assert.deepEqual(wrong, [{ text: 'Because fewer are eaten.', problem: 'The truth.' }])
  assert.equal(seen.webSearch, true)
  assert.ok(seen.statements.some((s: any) => s.id === 'd1') && seen.context.includes('Wolves'))
})

const reword = (s: Screen, text = 'I meant x gets simpler') => lesson.act(s.courseId, s.step!.id, { type: 'rephrase', text })

test('a misread answer put another way is read again, and the lesson it caused goes away', async () => {
  let s = await begin()
  says.reading = reading('flawed', 'the first one')
  s = await answer(s, 'x e^x - e^x + C', 'the first one shrinks')
  s = await lesson.next((await lesson.act(s.courseId, s.step!.id, { type: 'more', text: 'x shrinks' })).courseId)
  is(s, 'lesson')
  assert.deepEqual([s.feedback?.reasoning, s.feedback?.canRephrase], ['flawed', true])
  let sent: any
  says.reading = (input) => ((sent = input), reading('sound', 'x gets simpler')())
  asked = []
  s = await reword(s, '   ')
  assert.deepEqual([asked, s.step?.kind], [[], 'lesson'], 'nothing written, nothing read')

  s = await reword(s)
  assert.deepEqual(sent.student, { answer: 'x e^x - e^x + C', why: 'the first one shrinks', followUpAsked: 'What if the order were swapped?', more: 'x shrinks', meant: 'I meant x gets simpler' })
  assert.deepEqual([s.step, s.feedback?.reasoning, s.feedback?.words, s.feedback?.rephrased, s.feedback?.canRephrase], [undefined, 'sound', 'x gets simpler', true, false])
  assert.equal(s.feedback?.yours.why, 'the first one shrinks\n\nx shrinks\n\nI meant x gets simpler')
  const [shown] = readEvidence(store, s.courseId).ideas[0].answers
  assert.deepEqual([shown.rephrased, shown.reasoning, shown.yours.why], [true, 'sound', s.feedback?.yours.why])

  s = await lesson.next(s.courseId)
  assert.deepEqual([is(s, 'question').purpose, s.step?.reason, s.path[0].status], ['check', 'Nearly there. One more to be sure.', 'learning'])
  asked = []
  await reword(s)
  assert.deepEqual(asked, [], 'once per answer')
})

test('a rewording that shows the same mistake keeps the judgment, and the new lesson hears it', async () => {
  let s = await begin()
  says.reading = reading('flawed', 'first')
  s = await lesson.next((await answer(s, 'x', 'it comes first')).courseId)
  s = await reword(s, 'I pick what is first')
  assert.deepEqual([s.step, s.feedback?.answer, s.feedback?.reasoning, s.feedback?.canRephrase], [undefined, 'wrong', 'flawed', false], 'calculating still says the answer is wrong')
  let taughtWith: any
  says.lesson = (input) => ((taughtWith = input), { title: 'T', parts: [{ text: 'One.', quote: null }] })
  assert.equal((await lesson.next(s.courseId)).step?.reason, 'One idea is getting in the way. Let’s look at that.')
  assert.equal(taughtWith.student.why, 'it comes first\n\nI pick what is first')
})

test('a written answer that was misread as wrong can become right', async () => {
  const written = says.questions
  says.questions = (input) => ({ questions: written(input).questions.map((q: any) => ({ ...q, kind: 'words', answer: 'The part that gets simpler.' })) })
  let s = await begin()
  says.reading = () => ({ ...reading('sound', 'the easy one')(), answerIsRight: false })
  s = await lesson.next((await answer(s, 'the easy one', '')).courseId)
  assert.deepEqual([s.feedback?.answer, s.feedback?.canRephrase], ['wrong', true])
  const typed = { answer: 'half', why: '' }
  lesson.draft(s.courseId, s.step!.id, typed)
  const id = s.step!.id
  says.reading = reading('sound', 'gets simpler')
  s = await reword(s, 'the one that gets simpler')
  assert.deepEqual([s.feedback?.answer, s.step?.id, s.step?.draft], ['right', id, typed], 'the next question and its typing stay')
})

test('rewording is offered only where words were read and doubted', async () => {
  let s = await lesson.next((await answer(await begin())).courseId)
  assert.equal(s.feedback?.canRephrase, false, 'nothing was held against them')
  asked = []
  await reword(s)
  assert.deepEqual(asked, [])
  s = await lesson.next((await answer(await begin(), 'x', '')).courseId)
  assert.deepEqual([s.feedback?.answer, s.feedback?.canRephrase], ['wrong', false], 'they gave no reason to misread')
  s = await lesson.next((await answer(await begin(), '', '')).courseId)
  assert.equal(s.feedback?.canRephrase, false)
})

test('a rewording that cannot be read changes nothing', async () => {
  let s = await begin()
  says.reading = reading('flawed', 'first')
  s = await lesson.next((await answer(s, 'x', 'it comes first')).courseId)
  says.reading = () => { throw new AiError('unavailable', 'down') }
  await assert.rejects(reword(s), { kind: 'unavailable' })
  assert.deepEqual(await lesson.start(s.courseId, 35), s)
})

test('home shows what is due, longest waiting first', async () => {
  const learn = async (title: string) => {
    says.map_notes = () => ({ title, subject: 'calculus', concepts: [{ id: 'c1', name: `${title} idea`, goal: 'g', importance: 5, needs: [], picture: 'none', quote: 'Integration by parts reverses the product rule.' }] })
    await answer(await lesson.next((await answer(await begin())).courseId))
    clock += MIN
  }
  await learn('First')
  await learn('Second')
  assert.equal(readHome(store, clock).due, undefined, 'too soon')
  assert.deepEqual(readHome(store, clock).courses.map((c) => [c.title, c.shown, c.ideas]), [['Second', 1, 1], ['First', 1, 1]])
  const { due } = readHome(store, clock + 25 * 60 * MIN)
  assert.deepEqual([due?.title, due?.ideas, due?.more], ['First', ['First idea'], 1])
})
