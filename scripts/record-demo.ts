// Walks every path the browser demo offers and records the ChatGPT replies it is missing.
// Run: npm run record-demo   (uses your ChatGPT plan, about 40 requests from nothing)
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { createAi, type Ai } from '../src/main/ai.ts'
import { openDemo, replyKey, type Recorded } from '../src/demo/lesson.ts'
import type { Action } from '../src/main/lesson.ts'
import { auth, testModel } from './account.ts'

const FILE = new URL('../src/demo/recorded.json', import.meta.url)
const MAX_REQUESTS = 40
const recorded: Recorded = existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')) : {}
const live = createAi({ token: auth.accessToken })
const used = new Set<string>()
let requests = 0
const ai: Ai = {
  async ask(request) {
    const key = replyKey(request)
    used.add(key)
    if (!recorded[key]) {
      if (++requests > MAX_REQUESTS) throw new Error(`Stopped after ${MAX_REQUESTS} requests`)
      recorded[key] = (await live.ask({ ...request, model: testModel })).data
      writeFileSync(FILE, JSON.stringify(recorded, null, 1))
    }
    return { data: request.schema.parse(recorded[key]), inputTokens: 0, outputTokens: 0, ms: 0, searches: 0 }
  },
}

/** Follows one list of choices to its end, and returns the choices still open there. */
async function walk(path: number[]): Promise<number> {
  const demo = await openDemo(ai)
  let screen = demo.first
  let taught = 0
  const said: string[] = []
  for (let i = 0; ; i++) {
    const step = screen.step!
    if (screen.feedback) said.push(`   -> ${screen.feedback.answer}, ${screen.feedback.reasoning}: "${screen.feedback.words}"`)
    const actions: Action[] =
      step.kind === 'question' ? (step.samples ?? (step.draft.answer ? [step.draft] : [])).map((s) => ({ type: 'answer', ...s }))
      : step.kind === 'followUp' ? (step.samples ?? []).map((s) => ({ type: 'more', text: s.answer }))
      : step.kind === 'lesson' ? (taught++ ? [{ type: 'read' }] : [{ type: 'read' }, { type: 'anotherWay' }])
      : []
    said.push(`${i + 1}. [${step.reason}] ${step.kind === 'question' ? `${step.text}\n     ${step.choices.join('\n     ')}` : step.kind === 'followUp' ? step.ask : step.kind === 'lesson' ? `${step.lesson.title}\n     ${step.lesson.parts.map((p) => p.text).join('\n     ')}${step.lesson.picture ? `\n     ${JSON.stringify(step.lesson.picture)}` : ''}` : step.kind}`)
    if (path[i] === undefined || !actions.length) {
      if (!actions.length) console.log(`\n=== ${path.join(' ') || 'start'} ${step.kind === 'finish' ? '(finished)' : 'NEEDS ANSWERS in src/demo/students.ts'}\n${said.join('\n')}`)
      return actions.length
    }
    said.push(`   ${JSON.stringify(actions[path[i]])}`)
    screen = await demo.act(step.id, actions[path[i]])
  }
}

async function explore(path: number[]) {
  const open = await walk(path)
  for (let i = 0; i < open; i++) await explore([...path, i])
}
try {
  await explore([])
  // Replies no path uses any more only make the page slower to load.
  for (const key of Object.keys(recorded)) if (!used.has(key)) delete recorded[key]
  writeFileSync(FILE, JSON.stringify(recorded, null, 1))
} finally {
  console.log(`\n${requests} live requests, ${Object.keys(recorded).length} replies saved`)
}
