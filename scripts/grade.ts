// Measures how well ChatGPT reads students' reasoning, against labels written beforehand. Only a run with MODEL set rewrites eval/grading-report.md.
// Run: npm run grade   (uses your ChatGPT plan, about 210 short requests, a minute or so)
import { writeFile } from 'node:fs/promises'
import { simulateMany } from '../eval/simulate.ts'
import { studentAnswers } from '../eval/student-answers.ts'
import { createAi } from '../src/main/ai.ts'
import { readAnswer, type Reading } from '../src/main/tasks/read-answer.ts'
import { auth, testModel as model } from './account.ts'

// Set before the first run.
const CATCH_AT_LEAST = 0.8
const FALSE_ALARMS_AT_MOST = 0.1
const RUNS = 2
const AT_ONCE = 12

const ai = createAi({ token: auth.accessToken })
const jobs = Array.from({ length: RUNS }, () => studentAnswers).flat()
const readings: Reading[] = []
let next = 0
async function worker() {
  while (next < jobs.length) {
    const i = next++
    const { item, answer, why } = jobs[i]
    readings[i] = await readAnswer(ai, model, item, { answer, why })
  }
}
const started = Date.now()
await Promise.all(Array.from({ length: AT_ONCE }, worker))

type Outcome = 'accepted' | 'questioned' | 'called flawed'
/** What the engine does with a reading: trust it as sound, ask a follow-up, or treat it as a mistaken idea. */
const outcome = (r: Reading): Outcome => (r.reasoning === 'flawed' && r.sure ? 'called flawed' : r.reasoning === 'sound' && r.sure ? 'accepted' : 'questioned')
const results = jobs.map((sample, i) => ({ sample, reading: readings[i], outcome: outcome(readings[i]) }))

/** 95% range for a rate, which stays honest with small counts (Wilson). */
function range(hits: number, n: number): [number, number] {
  const z = 1.96
  const p = hits / n
  const middle = p + (z * z) / (2 * n)
  const spread = z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))
  return [Math.max(0, (middle - spread) / (1 + (z * z) / n)), Math.min(1, (middle + spread) / (1 + (z * z) / n))]
}
const percent = (x: number) => `${Math.round(x * 100)}%`
function rate(group: typeof results, is: Outcome) {
  const hits = group.filter((r) => r.outcome === is).length
  // Two readings of one answer are not independent, so the range counts answers, not readings.
  const [low, high] = range(hits / RUNS, group.length / RUNS)
  return { hits, value: hits / group.length, high, text: `${hits} of ${group.length} (${percent(hits / group.length)}, plausibly ${percent(low)}–${percent(high)})` }
}

const flawed = results.filter((r) => r.sample.right && r.sample.reasoning === 'flawed')
const sound = results.filter((r) => r.sample.right && r.sample.reasoning === 'sound')
const caught = rate(flawed, 'called flawed')
const missed = rate(flawed, 'accepted')
const alarms = rate(sound, 'called flawed')
const steady = studentAnswers.filter((_, i) => outcome(readings[i]) === outcome(readings[i + studentAnswers.length])).length
const wrongMarks = results.filter((r) => (r.reading.answer === 'right') !== r.sample.right)
const misunderstood = results.filter((r) => !r.sample.right && r.sample.reasoning === 'flawed')
const slips = results.filter((r) => !r.sample.right && r.sample.reasoning === 'sound')

const expected: Record<string, Outcome> = { flawed: 'called flawed', sound: 'accepted', unclear: 'questioned' }

function verified(misses: number, sticky: boolean) {
  const all = Object.values(simulateMany({ misses, falseAlarms: alarms.value, sticky }))
  const [wrong, unknown] = [all.reduce((n, r) => n + r.wronglyMarked, 0), all.reduce((n, r) => n + r.unknown, 0)]
  return `${wrong} of ${unknown} (${percent(wrong / unknown)})`
}
const cell = (text: string) => text.replace(/\|/g, '\\|').replace(/\n/g, ' ')
const row = (id: string, runs: typeof results) => {
  const { sample } = runs[0]
  return `| ${id} | ${cell(sample.why || sample.answer)} | ${sample.right ? 'right' : 'wrong'}, ${sample.reasoning} | ${cell(sample.because)} | ${[...new Set(runs.map((r) => r.outcome))].join(' / ')} |`
}
const rows = studentAnswers.map((s, i) => ({ id: s.id, runs: [results[i], results[i + studentAnswers.length]] }))
const disagreements = rows.filter(({ runs }) => runs.some((r) => r.outcome !== expected[r.sample.reasoning]))
const HEADER = '| Answer | What the student wrote | Label | Why it has that label | ChatGPT |\n|---|---|---|---|---|'

const report = `# How well ChatGPT reads reasoning

${new Intl.DateTimeFormat('en-CA').format(new Date())}, model \`${model}\`. ${studentAnswers.length} made-up student answers in calculus and psychology, labelled before ChatGPT read them, each read ${RUNS} times.

| | Result | Target |
|---|---|---|
| Bad reasoning behind a right answer, caught | ${caught.text} | at least ${percent(CATCH_AT_LEAST)}: **${caught.value >= CATCH_AT_LEAST ? 'met' : 'missed'}** |
| Bad reasoning accepted as sound | ${missed.text} | |
| Good reasoning wrongly called flawed | ${alarms.text} | at most ${percent(FALSE_ALARMS_AT_MOST)}: **${alarms.value <= FALSE_ALARMS_AT_MOST ? 'met' : 'missed'}** |
| Good reasoning sent to a follow-up it didn't need | ${rate(sound, 'questioned').text} | |
| Wrong answer from a slip, recognised as a slip | ${rate(slips, 'accepted').text} | |
| Wrong answer from a mistaken idea, caught | ${rate(misunderstood, 'called flawed').text} | |
| Same reading both times | ${steady} of ${studentAnswers.length} | |
| Right or wrong marked incorrectly | ${wrongMarks.length} of ${results.length} | |

By set, readings that match the label: ${['first', 'harder', 'after the fix'].map((set) => { const mine = results.filter((r) => r.sample.set === set); return `${set} ${mine.filter((r) => r.outcome === expected[r.sample.reasoning]).length} of ${mine.length}` }).join('; ')}. "Harder" was written because the first set scored almost perfectly. "After the fix" was written after the instructions were changed: until then, all four sign and arithmetic slips were read as mistaken ideas.

By topic, bad reasoning caught: ${(['calculus', 'psychology'] as const).map((t) => `${t} ${rate(flawed.filter((r) => r.sample.topic === t), 'called flawed').text}`).join('; ')}.

## What that means for "verified"

Ideas a simulated student does not know, but the engine calls verified (target: under 5%):

| If ChatGPT accepts bad reasoning | Mistakes at random | Same mistake every time |
|---|---|---|
| as often as measured (${percent(missed.value)}) | ${verified(missed.value, false)} | ${verified(missed.value, true)} |
| as often as is still plausible (${percent(missed.high)}) | ${verified(missed.high, false)} | ${verified(missed.high, true)} |

## Limits

- The answers were made up by the AI assistant that helped write this app, not collected from students. Real answers are messier, so expect worse results.
- ${studentAnswers.length} answers is a small set. The plausible ranges above are 95% intervals.
- The instructions were changed after seeing the slips in the first two sets, so only the last set is a fair test of that change, and it is tiny.
- The simulation tests the engine's rules. It is not evidence that anyone learns more.

## Where ChatGPT and the label differ

${disagreements.length ? `${HEADER}\n${disagreements.map((d) => row(d.id, d.runs)).join('\n')}` : 'Nowhere.'}

## Every answer

${HEADER}
${rows.map((d) => row(d.id, d.runs)).join('\n')}
`
if (process.env.MODEL) await writeFile('eval/grading-report.md', report)
console.log(report.slice(0, report.indexOf('## Every answer')))
console.log(`${jobs.length} requests in ${Math.round((Date.now() - started) / 1000)}s`)
