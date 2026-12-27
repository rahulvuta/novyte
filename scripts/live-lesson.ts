// Four scripted students take real lessons at once, so their paths should split. One of them has notes with a mistake in them.
// Run: npm run live-lesson -- psychology   (or calculus; uses your ChatGPT plan)
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createAi, type Ai, type Ask } from '../src/main/ai.ts'
import { createLesson, type Screen } from '../src/main/lesson.ts'
import { openStore } from '../src/main/store.ts'
import { auth, testModel } from './account.ts'

type Topic = { notes: string; wrongNotes: string; belief: string; repaired: string }
const TOPICS: Record<string, Topic> = {
  calculus: {
    notes: `Integration by parts

Integration by parts reverses the product rule. The formula is: integral of u dv = u v - integral of v du.

To use it, split the integrand into two factors. Choose u to be the factor that becomes simpler when you differentiate it, and dv to be the rest, which you must be able to integrate. For the integral of x e^x, choose u = x, because its derivative is 1. Then dv = e^x dx, so v = e^x, and the integral is x e^x - e^x + C.

If you choose badly, the new integral is harder than the one you started with. Choosing u = e^x and dv = x dx gives an integral containing x^2 e^x, which is worse.`,
    wrongNotes: `Integration by parts

Integration by parts reverses the product rule. The formula is: integral of u dv = u v + integral of v du. Choose u to be the factor that becomes simpler when you differentiate it, and dv to be the rest.`,
    belief: 'You just always make u whichever part is written first.',
    repaired: 'The part I picked gets simpler when I differentiate it, and I can integrate the other part.',
  },
  psychology: {
    notes: `Operant conditioning

In operant conditioning, behavior changes because of what follows it. Reinforcement makes a behavior more likely. Punishment makes a behavior less likely.

Positive means something is added after the behavior. Negative means something is taken away. So negative reinforcement removes something and the behavior increases: buckling a seat belt stops the beeping, so you buckle up more often. Negative punishment removes something and the behavior decreases: a child who hits loses a toy, and hits less.`,
    wrongNotes: `Operant conditioning

In operant conditioning, behavior changes because of what follows it. Reinforcement makes a behavior more likely. Negative reinforcement is another name for punishment: it makes a behavior less likely by doing something unpleasant to the person.`,
    belief: 'Negative means something unpleasant and positive means something nice.',
    repaired: 'I checked whether something was added or taken away, and whether the behavior went up or down.',
  },
}
const topic = TOPICS[process.argv[2] ?? 'calculus']
if (!topic) throw new Error(`Choose one of: ${Object.keys(TOPICS).join(', ')}`)
const MAX_STEPS = Number(process.env.STEPS ?? 9)

const real = createAi({ token: auth.accessToken })
const calls: { name: string; ms: number; input: number; output: number }[] = []
const ai: Ai = {
  async ask<T>(request: Ask<T>) {
    const answer = await real.ask(process.env.MODEL ? request : { ...request, effort: 'low' })
    calls.push({ name: request.name, ms: answer.ms, input: answer.inputTokens, output: answer.outputTokens })
    return answer
  },
}
const store = openStore(join(mkdtempSync(join(tmpdir(), 'novyte-live-')), 'lesson.db'))
const lesson = createLesson({ store, ai, model: async () => testModel })

/** `mistaken`: right answers for a wrong reason until taught. `lost`: wrong every time. `blank`: starts by not knowing. */
async function student(name: string, kind: 'understands' | 'mistaken' | 'lost' | 'blank', notes = topic.notes) {
  const log: string[] = []
  const waits: number[] = []
  const timed = async (work: Promise<Screen>) => {
    const started = Date.now()
    const screen = await work
    waits.push(Math.round((Date.now() - started) / 1000))
    return screen
  }
  let taught = false
  const believes = () => kind === 'lost' || (kind === 'mistaken' && !taught)
  let s = await timed(lesson.create(notes, 35))
  log.push(`\n######## ${name}\nideas: ${s.path.map((p) => p.name).join(' | ')}`)
  for (let i = 0; i < MAX_STEPS; i++) {
    if (!s.step) s = await timed(lesson.next(s.courseId))
    const { step, courseId } = s
    if (!step) throw new Error('No step was prepared')
    log.push(`\n[${step.concept}] ${step.reason}  (waited ${waits.at(-1)}s)`)
    const ahead = lesson.getAhead(courseId)
    if (step.kind === 'finish') {
      log.push(JSON.stringify({ shown: step.shown.map((c) => c.name), started: step.started, notYet: step.notYet, notesMistakes: step.notesMistakes }))
      break
    }
    if (step.kind === 'lesson') {
      const taughtBy = store.step(courseId)
      log.push(`LESSON by ${taughtBy?.kind === 'lesson' ? taughtBy.method : '?'}: ${step.lesson.title}${step.lesson.notesOnly ? ' (fell back to notes)' : ''}`, ...(step.lesson.picture ? [`  PICTURE ${JSON.stringify(step.lesson.picture)}`, `  GUESS ${JSON.stringify(step.lesson.guess)}`] : []), ...step.notesMistakes.map((m) => `  NOTES WRONG: "${m.says}" -> ${m.correct}`), ...step.lesson.parts.map((p) => `  - ${p.fromNotes ? '[notes] ' : ''}${p.text}`))
      taught = true
      s = await timed(lesson.act(courseId, step.id, { type: 'read' }))
    } else if (step.kind === 'stuck') {
      s = await timed(lesson.act(courseId, step.id, { type: 'setAside' }))
    } else if (step.kind === 'followUp') {
      log.push(`FOLLOW-UP about "${step.words}": ${step.ask}`)
      s = await timed(lesson.act(courseId, step.id, { type: 'more', text: believes() ? topic.belief : topic.repaired }))
    } else {
      // Reads the key, because this checks the app and not the student.
      const item = store.items(store.course(courseId).concepts.find((c) => c.name === step.concept)!.id).find((q) => q.text === step.text)!
      const why = believes() ? topic.belief : item.why
      const wrong = item.kind === 'choice' ? item.choices.find((c) => c !== item.answer)! : item.kind === 'maths' ? '0' : topic.belief
      // A written answer is one box, so the reason goes in with it.
      const said =
        kind === 'blank' && !taught ? { answer: '', why: '' }
        : kind === 'lost' ? { answer: wrong, why: item.kind === 'words' ? '' : why }
        : item.kind === 'words' ? { answer: `${item.answer} ${why}`, why: '' }
        : { answer: item.answer, why }
      log.push(`${step.purpose.toUpperCase()} (${step.format}) ${step.text}`, ...step.choices.map((c) => `  ( ) ${c}`), `  key: ${item.answer}`, `  student: ${said.answer || '(I don’t know yet)'} | ${said.why}`)
      s = await timed(lesson.act(courseId, step.id, { type: 'answer', ...said }))
    }
    if (s.feedback) log.push(`  -> ${s.feedback.answer}, reasoning ${s.feedback.reasoning}, their words: "${s.feedback.words}"`)
    log.push(`  known: ${s.path.map((p) => `${p.name}=${p.status}`).join(', ')}`)
    await ahead
  }
  return `${log.join('\n')}\nwaits in seconds: ${waits.join(', ')}`
}

const results = await Promise.allSettled([
  student('Understands it', 'understands'),
  student('Right answers, wrong reason', 'mistaken'),
  student('Keeps getting it wrong', 'lost'),
  student('Has notes with a mistake', 'blank', topic.wrongNotes),
])
for (const r of results) console.log(r.status === 'fulfilled' ? r.value : `\nFAILED ${r.reason?.kind ?? ''} ${r.reason?.stack}`)
const byTask = Object.groupBy(calls, (c) => c.name)
console.log('\ncalls:', calls.length, 'input tokens:', calls.reduce((n, c) => n + c.input, 0), 'output tokens:', calls.reduce((n, c) => n + c.output, 0))
for (const [name, list] of Object.entries(byTask)) console.log(`  ${name}: ${list!.length} calls, ${Math.round(list!.reduce((n, c) => n + c.ms, 0) / list!.length / 100) / 10}s on average`)
store.close()
process.exit(results.some((r) => r.status === 'rejected') ? 1 : 0)
