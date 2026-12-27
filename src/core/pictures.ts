// Pictures the student can move. ChatGPT only fills in the description: this code checks it, and works out every line and number.
import { formula } from './answers.ts'

/** Formulas use x, and a for the value the student controls. */
export type Graph = {
  kind: 'graph'
  xName: string
  yName: string
  xMin: number
  xMax: number
  curves: { name: string; formula: string }[]
  areas: { name: string; top: string; bottom: string; from: string; to: string }[]
  /** Where to draw the tangent to the first curve. */
  tangentAt: string | null
  /** "a" starts at "from", and the student drags it towards "to". */
  slider: { name: string; from: number; to: number }
}
export type Causes = {
  kind: 'causes'
  /** All start "off". */
  switches: { id: string; name: string; off: string; on: string }[]
  things: { id: string; name: string; up: string; down: string }[]
  links: { from: string; to: string; effect: 'raises' | 'lowers' }[]
}
export type Picture = Graph | Causes

type Point = [x: number, y: number | undefined]
export type Drawing = {
  curves: Point[][]
  areas: { x: number; top: number; bottom: number }[][]
  sizes: number[]
  tangent?: { x: number; y: number; slope: number }
}
export type Plot = { y: [number, number]; at: (a: number) => Drawing }

const STEPS = 160
const TRIES = 9
/** How much of a curve may be missing, for curves such as 1/x that break somewhere. */
const MISSING = 0.4
const LABEL = 60

/** Something that can be drawn, or a sentence saying what is wrong with it. */
export function plotGraph(graph: Graph): Plot | string {
  const { xMin, xMax, curves, areas, slider } = graph
  if (![xMin, xMax, slider.from, slider.to].every(Number.isFinite) || xMax - xMin < 1e-3 || xMax - xMin > 1e6) return 'xMin and xMax must be ordinary numbers, with xMin smaller.'
  if (Math.abs(slider.to - slider.from) < 1e-3) return 'The slider must go from one number to a different one.'
  if (!curves.length || curves.length > 3 || areas.length > 2) return 'Use one to three curves and at most two areas.'
  if (![graph.xName, graph.yName, slider.name, ...curves.map((c) => c.name), ...areas.map((r) => r.name)].every(isLabel)) return `Every name must be filled in and shorter than ${LABEL} characters.`

  const bad: string[] = []
  const read = (text: string, letters: string[]) => {
    const found = formula(text, letters)
    if (!found) bad.push(text)
    return found ?? (() => undefined)
  }
  const lines = curves.map((c) => read(c.formula, ['x', 'a']))
  const bounds = areas.map((r) => ({ top: read(r.top, ['x', 'a']), bottom: read(r.bottom, ['x', 'a']), from: read(r.from, ['a']), to: read(r.to, ['a']) }))
  const touch = graph.tangentAt === null ? undefined : read(graph.tangentAt, ['a'])
  if (bad.length) return `These formulas could not be read: ${bad.join('; ')}. Use typed maths in x and a, such as x*e^(2*x).`

  const across = (from: number, to: number) => Array.from({ length: STEPS + 1 }, (_, i) => from + ((to - from) * i) / STEPS)
  function at(a: number): Drawing {
    const drawn = bounds.map(({ top, bottom, from, to }) => across(from({ a }) ?? NaN, to({ a }) ?? NaN).map((x) => ({ x, top: top({ x, a }) ?? NaN, bottom: bottom({ x, a }) ?? NaN })))
    const x = touch?.({ a })
    return {
      curves: lines.map((line) => across(xMin, xMax).map((x): Point => [x, line({ x, a })])),
      areas: drawn,
      sizes: drawn.map(area),
      tangent: x === undefined ? undefined : tangent((x) => lines[0]({ x, a }) ?? NaN, x),
    }
  }

  const tries = Array.from({ length: TRIES }, (_, i) => at(slider.from + ((slider.to - slider.from) * i) / (TRIES - 1)))
  const edge = (xMax - xMin) * 1e-6
  for (const drawing of tries) {
    for (const [i, curve] of drawing.curves.entries()) {
      if (curve.filter(([, y]) => y === undefined).length > STEPS * MISSING) return `The curve "${curves[i].name}" has no value over much of the graph.`
    }
    for (const [i, strip] of drawing.areas.entries()) {
      const { name } = areas[i]
      if (strip.some((p) => !Number.isFinite(p.x + p.top + p.bottom))) return `The area "${name}" has no value somewhere.`
      if (strip[0].x > strip[STEPS].x + edge || strip[0].x < xMin - edge || strip[STEPS].x > xMax + edge) return `The area "${name}" must run left to right, inside the graph, wherever the slider is.`
      if (strip.some((p) => p.top < p.bottom - 1e-9)) return `In the area "${name}", "top" goes below "bottom".`
    }
    if (touch && !(drawing.tangent && Number.isFinite(drawing.tangent.slope) && drawing.tangent.x >= xMin - edge && drawing.tangent.x <= xMax + edge)) return 'The tangent must touch the first curve inside the graph, wherever the slider is.'
  }

  const y = heights(tries)
  if (!moves(tries, y)) return 'Moving the slider changes nothing that can be seen.'
  return { y, at }
}

/** Simpson's rule. */
function area(strip: { x: number; top: number; bottom: number }[]): number {
  const width = (strip[STEPS].x - strip[0].x) / STEPS
  return (width / 3) * strip.reduce((sum, p, i) => sum + (p.top - p.bottom) * (i === 0 || i === STEPS ? 1 : i % 2 ? 4 : 2), 0)
}

function tangent(line: (x: number) => number, x: number) {
  const h = 1e-5 * Math.max(1, Math.abs(x))
  const [left, right] = [(line(x) - line(x - h)) / h, (line(x + h) - line(x)) / h]
  // A curve may start or stop here. If both sides exist and disagree, there is a corner and no tangent.
  const slope = Number.isNaN(left) ? right : Number.isNaN(right) ? left : (left + right) / 2
  const corner = Math.abs(left - right) > 1e-2 * Math.max(1, Math.abs(slope))
  return { x, y: line(x), slope: corner ? NaN : slope }
}

/** Fits everything, except that a curve that shoots off, as 1/x does, may leave the graph so it can't flatten the rest. */
function heights(tries: Drawing[]): [number, number] {
  const all = tries.flatMap((d) => d.curves.flat().flatMap(([, y]) => (y === undefined ? [] : [y]))).sort((a, b) => a - b)
  const [q1, q3] = [all[Math.floor(all.length / 4)], all[Math.floor((all.length * 3) / 4)]]
  const whole = all[all.length - 1] - all[0]
  const breaks = tries.some((d) => d.curves.some((curve) => curve.some(([, y], i) => y === undefined || (i > 0 && Math.abs(y - (curve[i - 1][1] ?? y)) > whole / 5))))
  const spread = breaks ? 3 * (q3 - q1 || Math.abs(q1) || 1) : whole
  const must = tries.flatMap((d) => [...d.areas.flat().flatMap((p) => [p.top, p.bottom]), ...(d.tangent ? [d.tangent.y] : [])])
  // reduce, not Math.min(...must): thousands of arguments are slow and can overflow.
  let low = must.reduce((a, b) => Math.min(a, b), Math.max(all[0], q1 - spread))
  let high = must.reduce((a, b) => Math.max(a, b), Math.min(all[all.length - 1], q3 + spread))
  if (low > 0 && low < high / 2) low = 0
  if (high < 0 && high > low / 2) high = 0
  if (high - low < 1e-9) [low, high] = [low - 1, high + 1]
  const room = (high - low) * 0.08
  return [low === 0 ? 0 : low - room, high === 0 ? 0 : high + room]
}

function moves([first, ...others]: Drawing[], [low, high]: [number, number]): boolean {
  const seen = (high - low) * 0.04
  const apart = (a: number | undefined, b: number | undefined) => a !== undefined && b !== undefined && Math.abs(a - b) > seen
  return others.some(
    (d) =>
      d.curves.some((curve, i) => curve.some(([, y], n) => apart(y, first.curves[i][n][1]))) ||
      d.sizes.some((size, i) => Math.abs(size - first.sizes[i]) > 0.04 * Math.max(Math.abs(size), Math.abs(first.sizes[i]))) ||
      (d.tangent !== undefined && Math.abs(d.tangent.slope - first.tangent!.slope) > 0.04 * Math.max(Math.abs(d.tangent.slope), Math.abs(first.tangent!.slope))),
  )
}

export type Change = 'up' | 'down' | 'same' | 'both'

/** The diagram in rows, causes first, or a sentence saying what is wrong with it. */
export function layOut({ switches, things, links }: Causes): string[][] | string {
  const ids = [...switches, ...things].map((n) => n.id)
  if (new Set(ids).size !== ids.length) return 'Every id must be different.'
  if (!switches.length || switches.length > 2 || !things.length || things.length > 5) return 'Use one or two switches and one to five things.'
  if (![...switches.flatMap((s) => [s.name, s.off, s.on]), ...things.flatMap((t) => [t.name, t.up, t.down])].every(isLabel)) return `Every name must be filled in and shorter than ${LABEL} characters.`
  if (links.some((l) => !ids.includes(l.from) || !things.some((t) => t.id === l.to))) return 'Every link must go from a listed switch or thing to a listed thing.'
  if (new Set(links.map((l) => `${l.from} ${l.to}`)).size !== links.length) return 'Two links join the same pair.'
  if (switches.some((s) => !links.some((l) => l.from === s.id))) return 'Every switch must lead to something.'

  const rows = [switches.map((s) => s.id)]
  let left = things.map((t) => t.id)
  while (left.length) {
    const placed = rows.flat()
    const row = left.filter((id) => links.some((l) => l.to === id) && links.every((l) => l.to !== id || placed.includes(l.from)))
    if (!row.length) return 'Every thing must be reached from a switch, and links must not go round in a circle.'
    rows.push(row)
    left = left.filter((id) => !row.includes(id))
  }
  if (rows.length > 4 || rows.some((row) => row.length > 3)) return 'The diagram is too big: at most three steps down and three things side by side.'
  return rows
}

/** What each thing does compared with the start, when these switches are on. Pulled both ways stays unknown. */
export function changes(causes: Causes, on: string[]): Map<string, Change> {
  const found = new Map<string, Change>(causes.switches.map((s) => [s.id, on.includes(s.id) ? 'up' : 'same']))
  const rows = layOut(causes)
  if (typeof rows === 'string') return found
  for (const id of rows.slice(1).flat()) {
    const pulls = causes.links.filter((l) => l.to === id).map((l): Change => {
      const from = found.get(l.from)!
      if (l.effect === 'raises' || from === 'same' || from === 'both') return from
      return from === 'up' ? 'down' : 'up'
    })
    const [up, down] = [pulls.includes('up'), pulls.includes('down')]
    found.set(id, pulls.includes('both') || (up && down) ? 'both' : up ? 'up' : down ? 'down' : 'same')
  }
  return found
}

/**
 * claims: everything the picture says, as statements that can be checked.
 * before: what a student can see without moving it.
 * after: the numbers a graph shows as it moves, worked out here.
 */
export function describe(picture: Picture): { claims: string[]; before: string; after: string } | { problem: string } {
  if (picture.kind === 'graph') {
    const plot = plotGraph(picture)
    if (typeof plot === 'string') return { problem: plot }
    const { curves, areas, slider, xName, yName, tangentAt } = picture
    const axes = `On a graph with ${xName} across (x) and ${yName} up`
    const positions = [0, 0.25, 0.5, 0.75, 1].map((part) => slider.from + (slider.to - slider.from) * part)
    return {
      claims: [
        ...curves.map((c) => `${axes}, the curve y = ${c.formula} is correctly labelled "${c.name}".`),
        ...areas.map((r) => `${axes}, the area between y = ${r.top} (top) and y = ${r.bottom} (bottom), from x = ${r.from} to x = ${r.to}, is correctly labelled "${r.name}".`),
      ],
      before: [
        `${axes}. Curves: ${curves.map((c) => `"${c.name}" is y = ${c.formula}`).join('; ')}.`,
        ...areas.map((r) => `Area "${r.name}": between y = ${r.top} and y = ${r.bottom}, from x = ${r.from} to x = ${r.to}.`),
        ...(tangentAt ? [`The app draws the tangent to the first curve at x = ${tangentAt}, and shows its slope.`] : []),
        `The student moves a, which is "${slider.name}", from ${slider.from} to ${slider.to}.`,
      ].join('\n'),
      after: positions
        .map((a) => {
          const { curves: lines, sizes, tangent } = plot.at(a)
          const ends = lines.map((line, i) => `"${curves[i].name}" goes from ${[line[0], line[STEPS / 2], line[STEPS]].map(([x, y]) => `(${tidy(x)}, ${y === undefined ? 'no value' : tidy(y)})`).join(' through ')}`)
          return [`a = ${tidy(a)}`, ...ends, ...sizes.map((size, i) => `area "${areas[i].name}" = ${tidy(size)}`), ...(tangent && tangentAt ? [`slope of the first curve at x = ${tidy(tangent.x)} is ${tidy(tangent.slope)}`] : [])].join(', ')
        })
        .join('\n'),
    }
  }

  const rows = layOut(picture)
  if (typeof rows === 'string') return { problem: rows }
  const { switches, things, links } = picture
  const says = (id: string, change: 'up' | 'down') => {
    const thing = things.find((t) => t.id === id)!
    return `"${thing.name}" ${thing[change]}`
  }
  const still = switches.some((s) => {
    const effects = changes(picture, [s.id])
    return things.every((t) => ['same', 'both'].includes(effects.get(t.id)!))
  })
  if (still) return { problem: 'Turning on each switch must change something.' }
  return {
    claims: links.map((l) => {
      const from = switches.find((s) => s.id === l.from)
      return `While nothing else changes, ${from ? `when "${from.name}" goes from "${from.off}" to "${from.on}"` : `when ${says(l.from, 'up')}`}, as a direct result ${says(l.to, l.effect === 'raises' ? 'up' : 'down')}.`
    }),
    before: [
      'Each link is about one change by itself: everything else that could matter is held the same.',
      ...switches.map((s) => `The student can switch "${s.name}" from "${s.off}" to "${s.on}".`),
      ...things.map((t) => `"${t.name}" will be shown as "${t.up}", "${t.down}" or unchanged. It depends directly on: ${links.filter((l) => l.to === t.id).map((l) => `"${[...switches, ...things].find((n) => n.id === l.from)!.name}"`).join(', ')}.`),
    ].join('\n'),
    // Its results come from its links, so they would only seem to prove a wrong link right.
    after: '',
  }
}

const isLabel = (text: string) => text.trim().length > 0 && text.length <= LABEL

/** Three figures is as much as anyone can read off a graph. */
export const tidy = (n: number) => String(Math.abs(n) < 5e-4 ? 0 : Number(n.toPrecision(3)))
