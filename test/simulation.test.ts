import assert from 'node:assert/strict'
import { test } from 'node:test'
import { graders, simulate, simulateMany, students } from '../eval/simulate.ts'
import { decide } from '../src/core/decide.ts'

for (const [name, grader] of Object.entries(graders)) {
  test(`1,000 made-up students, ${name}: every session ends and nobody is stuck repeating a step`, () => {
    for (const [kind, r] of Object.entries(simulateMany(grader))) {
      assert.ok(r.longest < 40, `${kind} took ${r.longest} steps`)
      assert.ok(r.repeats <= 2, `${kind} saw the same step ${r.repeats} times running`)
      assert.ok(r.rightlyMarked / r.known > 0.85, `${kind} got credit for ${r.rightlyMarked} of ${r.known} known ideas`)
    }
  })
}

test('with a good reader of reasoning, under 5% of unknown ideas are called verified', () => {
  const all = Object.values(simulateMany(graders['good reader']))
  const sum = (key: 'unknown' | 'wronglyMarked') => all.reduce((n, r) => n + r[key], 0)
  assert.ok(sum('unknown') > 200, 'enough unknown ideas to mean something')
  assert.ok(sum('wronglyMarked') / sum('unknown') < 0.05, `${sum('wronglyMarked')} of ${sum('unknown')}`)
})

test('replaying a saved history gives the same decision at every point', () => {
  const { events, course } = simulate(students.slipper, graders['good reader'], 42)
  const decisions = (log: typeof events) => log.map((e, i) => decide(course, log.slice(0, i + 1), e.at))
  assert.deepEqual(decisions(JSON.parse(JSON.stringify(events))), decisions(events))
})
