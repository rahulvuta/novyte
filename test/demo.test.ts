import assert from 'node:assert/strict'
import test from 'node:test'
import recorded from '../src/demo/recorded.json' with { type: 'json' }
import { openDemo, replay } from '../src/demo/lesson.ts'
import type { Action } from '../src/main/lesson.ts'

type Visit = Awaited<ReturnType<typeof openDemo>>

/** Everything the page offers at each step, followed to the end. */
async function* paths(taken: Action[] = []): AsyncGenerator<{ taken: Action[]; demo: Visit; end: Visit['first'] }> {
  const demo = await openDemo(replay(recorded))
  let screen = demo.first
  for (const action of taken) screen = await demo.act(screen.step!.id, action)
  const step = screen.step!
  if (step.kind === 'finish') return yield { taken, demo, end: screen }
  const says = 'samples' in step && step.samples ? step.samples : [step.draft]
  const offered: Action[] =
    step.kind === 'question' ? says.map((s) => ({ type: 'answer', ...s }))
    : step.kind === 'followUp' ? says.map((s) => ({ type: 'more', text: s.answer }))
    : [{ type: 'read' }, ...(taken.some((a) => a.type === 'anotherWay') ? [] : [{ type: 'anotherWay' } as const])]
  for (const action of offered) yield* paths([...taken, action])
}

test('every path the demo offers was recorded, and the reason alone splits the first two students', async () => {
  const all = await Array.fromAsync(paths())
  assert.deepEqual(all.map(({ taken }) => taken.map((a) => a.type).join(' ')).sort(), [
    'answer answer',
    'answer more anotherWay read answer answer',
    'answer more answer',
    'answer more read answer answer',
  ])
  for (const { end } of all) assert.deepEqual(end.path.map((p) => p.status), ['verified'])
  const firsts = new Set(all.map(({ taken }) => (taken[0] as Extract<Action, { type: 'answer' }>).answer))
  assert.equal(firsts.size, 1)
})

test('something that was never recorded leaves the visitor where they were', async () => {
  const demo = await openDemo(replay(recorded))
  const { step } = demo.first
  assert.ok(step?.kind === 'question')
  await assert.rejects(demo.act(step.id, { type: 'answer', answer: '', why: '' }), { kind: 'demo' })
  await assert.rejects(demo.act(step.id, { type: 'answer', answer: step.choices[0], why: 'my own words' }), { kind: 'demo' })
  const after = await demo.act(step.id, { type: 'answer', ...step.samples![0] })
  assert.equal(after.feedback?.reasoning, 'sound')
  assert.equal(demo.evidence().ideas[0].answers.length, 1)
})
