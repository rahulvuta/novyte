import assert from 'node:assert/strict'
import { test } from 'node:test'
import { changes, describe, layOut, plotGraph, type Causes, type Graph, type Plot } from '../src/core/pictures.ts'

/** Integration by parts as areas: u = x across, v = sin x up. */
const parts: Graph = {
  kind: 'graph', xName: '$u$', yName: '$v$', xMin: 0, xMax: 1.6,
  curves: [{ name: '$v=\\sin u$', formula: 'sin x' }],
  areas: [
    { name: '$\\int v\\,du$', top: 'sin(x)', bottom: '0', from: '0', to: 'a' },
    { name: '$\\int u\\,dv$', top: 'sin(a)', bottom: 'sin(x)', from: '0', to: 'a' },
  ],
  tangentAt: null, slider: { name: 'right edge', from: 0.4, to: 1.5 },
}
const plot = (more: Partial<Graph> = {}) => plotGraph({ ...parts, ...more }) as Plot
const problem = (more: Partial<Graph>) => {
  const found = plotGraph({ ...parts, ...more })
  return typeof found === 'string' ? found : 'drawn'
}
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, `${a} is not ${b}`)

test('areas and slopes match the exact answers', () => {
  const { sizes } = plot().at(1.2)
  near(sizes[0], 1 - Math.cos(1.2))
  near(sizes[1], 1.2 * Math.sin(1.2) - (1 - Math.cos(1.2)))
  near(sizes[0] + sizes[1], 1.2 * Math.sin(1.2))
  const { tangent } = plot({ curves: [{ name: 'f', formula: 'x^3' }], areas: [], tangentAt: 'a' }).at(1.5)
  near(tangent!.y, 3.375)
  assert.ok(Math.abs(tangent!.slope - 6.75) < 1e-4)
})

test('a curve that divides by zero is drawn in pieces, and does not flatten the rest', () => {
  const { y, at } = plot({ xMin: -2, xMax: 2, curves: [{ name: 'f', formula: 'a/x' }], areas: [], slider: { name: 'a', from: 1, to: 2 } })
  assert.equal(at(1).curves[0].find(([x]) => x === 0)![1], undefined)
  assert.ok(y[0] > -20 && y[1] < 20, String(y))
})

test('a steep curve that never breaks is shown whole', () => {
  const { y } = plot({ xMin: 0, xMax: 3, curves: [{ name: 'linear', formula: 'a + 2x' }, { name: 'doubling', formula: 'a*2^x' }], areas: [], slider: { name: 'start', from: 2, to: 6 } })
  assert.ok(y[0] === 0 && y[1] > 48 && y[1] < 60, String(y))
})

test('a graph that would mislead or cannot be drawn is refused', () => {
  const line = { curves: [{ name: 'f', formula: 'x*a' }], areas: [] }
  assert.match(problem({ xMin: 2, xMax: 1 }), /xMin/)
  assert.match(problem({ xMax: Infinity }), /ordinary numbers/)
  assert.match(problem({ xMax: 1e9 }), /ordinary numbers/)
  assert.match(problem({ curves: [{ name: 'f', formula: 'import("fs")' }] }), /could not be read/)
  assert.match(problem({ curves: [{ name: 'f', formula: 'x*b' }] }), /could not be read: x\*b/)
  assert.match(problem({ curves: [{ name: ' ', formula: 'x' }] }), /name/)
  assert.match(problem({ curves: [{ name: 'f', formula: 'ln(x)' }], areas: [], xMin: -5, xMax: 1, tangentAt: 'a' }), /no value over much/)
  assert.match(problem({ areas: [{ ...parts.areas[0], to: 'a + 1' }] }), /inside the graph/)
  assert.match(problem({ areas: [{ ...parts.areas[0], top: '0', bottom: 'sin x' }] }), /goes below/)
  assert.match(problem({ areas: [{ ...parts.areas[0], top: '1/x' }] }), /no value somewhere/)
  assert.match(problem({ curves: [{ name: 'f', formula: 'abs(x - 1)' }], areas: [], tangentAt: '1', slider: { name: 'a', from: 0, to: 1 } }), /tangent/)
  assert.match(problem({ ...line, curves: [{ name: 'f', formula: 'x' }] }), /changes nothing/)
  assert.equal(problem(line), 'drawn')
})

/** Fewer wolves means more deer, and more deer means fewer young trees. */
const wood: Causes = {
  kind: 'causes',
  switches: [{ id: 'w', name: 'Wolves', off: 'stay', on: 'are removed' }, { id: 'h', name: 'Deer hunting', off: 'is banned', on: 'is allowed' }],
  things: [{ id: 'd', name: 'Deer', up: 'increase', down: 'decrease' }, { id: 't', name: 'Young trees', up: 'increase', down: 'decrease' }],
  links: [{ from: 'w', to: 'd', effect: 'raises' }, { from: 'h', to: 'd', effect: 'lowers' }, { from: 'd', to: 't', effect: 'lowers' }],
}

test('causes pass down the links, and opposite pulls stay unknown', () => {
  const seen = (...on: string[]) => { const c = changes(wood, on); return [c.get('d'), c.get('t')] }
  assert.deepEqual(layOut(wood), [['w', 'h'], ['d'], ['t']])
  assert.deepEqual(seen(), ['same', 'same'])
  assert.deepEqual(seen('w'), ['up', 'down'])
  assert.deepEqual(seen('h'), ['down', 'up'])
  assert.deepEqual(seen('w', 'h'), ['both', 'both'])
})

test('a diagram that goes in a circle, leads nowhere or does nothing is refused', () => {
  const says = (more: Partial<Causes>) => layOut({ ...wood, ...more })
  assert.match(String(says({ links: [...wood.links, { from: 't', to: 'd', effect: 'raises' }] })), /circle/)
  assert.match(String(says({ links: wood.links.slice(1) })), /Every switch/)
  assert.match(String(says({ links: wood.links.slice(0, 2) })), /reached/)
  assert.match(String(says({ links: [...wood.links, { from: 'd', to: 'w', effect: 'raises' }] })), /listed thing/)
  assert.match(String(says({ things: wood.things.map((t) => ({ ...t, id: 'd' })) })), /different/)
  const stuck = describe({ ...wood, switches: wood.switches.slice(0, 1), things: [...wood.things, { id: 'x', name: 'X', up: 'grows', down: 'shrinks' }], links: [{ from: 'w', to: 'd', effect: 'raises' }, { from: 'w', to: 't', effect: 'raises' }, { from: 'd', to: 'x', effect: 'raises' }, { from: 't', to: 'x', effect: 'lowers' }] })
  assert.ok('claims' in stuck, 'pulled both ways is allowed while something else still changes')
})

test('every label and link becomes a statement to check, with calculated results beside it', () => {
  const graph = describe(parts)
  assert.ok('claims' in graph)
  assert.equal(graph.claims.length, 3)
  assert.match(graph.claims[2], /between y = sin\(a\) \(top\) and y = sin\(x\) \(bottom\), from x = 0 to x = a, is correctly labelled "\$\\int u\\,dv\$"/)
  assert.match(graph.after, /a = 1\.5, "\$v=\\sin u\$" goes from \(0, 0\) through \(0\.8, 0\.717\) through \(1\.6, 1\), area "\$\\int v\\,du\$" = 0\.929, area "\$\\int u\\,dv\$" = 0\.567/)
  const diagram = describe(wood)
  assert.ok('claims' in diagram)
  assert.deepEqual(diagram.claims, [
    'While nothing else changes, when "Wolves" goes from "stay" to "are removed", as a direct result "Deer" increase.',
    'While nothing else changes, when "Deer hunting" goes from "is banned" to "is allowed", as a direct result "Deer" decrease.',
    'While nothing else changes, when "Deer" increase, as a direct result "Young trees" decrease.',
  ])
  assert.doesNotMatch(diagram.before, /raises|lowers|is pulled/, 'what is seen first does not give the answer away')
  assert.match(diagram.before, /everything else that could matter is held the same/)
  assert.equal(diagram.after, '', 'results of a wrong link must never look like proof of it')
})
