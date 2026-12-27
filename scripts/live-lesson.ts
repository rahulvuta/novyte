// Two scripted students take the same real lesson. They give the same answers for different reasons, so their paths should split.
// Run: npm run live-lesson   (uses your ChatGPT plan)
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createAi, type Ai, type Ask } from '../src/main/ai.ts'
import { createLesson, type Screen } from '../src/main/lesson.ts'
import { openStore } from '../src/main/store.ts'
import { auth } from './account.ts'

const NOTES = `Integration by parts

Integration by parts reverses the product rule. The formula is: integral of u dv = u v - integral of v du.

To use it, split the integrand into two factors. Choose u to be the factor that becomes simpler when you differentiate it, and dv to be the rest, which you must be able to integrate. For the integral of x e^x, choose u = x, because its derivative is 1. Then dv = e^x dx, so v = e^x, and the integral is x e^x - e^x + C.

If you choose badly, the new integral is harder than the one you started with. Choosing u = e^x and dv = x dx gives an integral containing x^2 e^x, which is worse.`
const MAX_STEPS = Number(process.env.STEPS ?? 14)

const real = createAi({ token: auth.accessToken })
const calls: { name: string; ms: number; input: number; output: number }[] = []
const ai: Ai = {
  async ask<T>(request: Ask<T>) {
    const answer = await real.ask(request)
    calls.push({ name: request.name, ms: answer.ms, input: answer.inputTokens, output: answer.outputTokens })
    return answer
  },
}
const slug = process.env.MODEL ?? (await real.models())[0].slug
const store = openStore(join(mkdtempSync(join(tmpdir(), 'novyte-live-')), 'lesson.db'))
const lesson = createLesson({ store, ai, model: async () => slug })

async function student(name: string, believes: string | null) {
  const log: string[] = []
  const waits: number[] = []
  const timed = async (work: Promise<Screen>) => {
    const started = Date.now()
    const screen = await work
    waits.push(Math.round((Date.now() - started) / 1000))
    return screen
  }
  let taught = false
  let s = await timed(lesson.create(NOTES, 35))
  log.push(`\n######## ${name}\nideas: ${s.path.map((p) => p.name).join(' | ')}`)
  for (let i = 0; i < MAX_STEPS; i++) {
    if (!s.step) s = await timed(lesson.next(s.courseId))
    const { step, courseId } = s
    if (!step) throw new Error('No step was prepared')
    log.push(`\n[${step.concept}] ${step.reason}  (waited ${waits.at(-1)}s)`)
    const ahead = lesson.getAhead(courseId)
    if (step.kind === 'finish') {
      log.push(JSON.stringify({ shown: step.shown.map((c) => c.name), started: step.started, notYet: step.notYet }))
      break
    }
    if (step.kind === 'lesson') {
      log.push(`LESSON ${step.lesson.title}${step.lesson.notesOnly ? ' (fell back to notes)' : ''}`, ...step.lesson.parts.map((p) => `  - ${p.fromNotes ? '[notes] ' : ''}${p.text}`))
      taught = true
      s = await timed(lesson.act(courseId, step.id, { type: 'read' }))
    } else if (step.kind === 'stuck') {
      s = await timed(lesson.act(courseId, step.id, { type: 'setAside' }))
    } else if (step.kind === 'followUp') {
      log.push(`FOLLOW-UP about "${step.words}": ${step.ask}`)
      s = await timed(lesson.act(courseId, step.id, { type: 'more', text: (!taught && believes) || 'The part I picked gets simpler when I differentiate it, and I can integrate the other part.' }))
    } else {
      // Reads the key, because this checks the app and not the student.
      const item = store.items(store.course(courseId).concepts.find((c) => c.name === step.concept)!.id).find((q) => q.text === step.text)!
      const why = (!taught && believes) || item.why
      log.push(`${step.purpose.toUpperCase()} (${step.format}) ${step.text}`, ...step.choices.map((c) => `  ( ) ${c}`), `  key: ${item.answer}`, `  student's why: ${why}`)
      s = await timed(lesson.act(courseId, step.id, { type: 'answer', answer: item.answer, why }))
    }
    if (s.feedback) log.push(`  -> ${s.feedback.answer}, reasoning ${s.feedback.reasoning}, their words: "${s.feedback.words}"`)
    log.push(`  known: ${s.path.map((p) => `${p.name}=${p.status}`).join(', ')}`)
    await ahead
  }
  return `${log.join('\n')}\nwaits in seconds: ${waits.join(', ')}`
}

const results = await Promise.allSettled([
  student('Understands it', null),
  student('Right answers, wrong reason', 'You just always make u whichever part is written first.'),
])
for (const r of results) console.log(r.status === 'fulfilled' ? r.value : `\nFAILED ${r.reason?.kind ?? ''} ${r.reason?.stack}`)
const byTask = Object.groupBy(calls, (c) => c.name)
console.log('\ncalls:', calls.length, 'input tokens:', calls.reduce((n, c) => n + c.input, 0), 'output tokens:', calls.reduce((n, c) => n + c.output, 0))
for (const [name, list] of Object.entries(byTask)) console.log(`  ${name}: ${list!.length} calls, ${Math.round(list!.reduce((n, c) => n + c.ms, 0) / list!.length / 100) / 10}s on average`)
store.close()
process.exit(results.some((r) => r.status === 'rejected') ? 1 : 0)
