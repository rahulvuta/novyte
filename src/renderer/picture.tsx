import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent, type RefObject } from 'react'
import { changes, layOut, plotGraph, tidy, type Causes, type Change, type Graph, type Picture as Shown, type Plot } from '../core/pictures.ts'
import type { Guess } from '../main/tasks/teach-picture.ts'
import { Maths } from './maths.tsx'

/** Guess, move the picture, then find out. "seen" fires once the student has moved it far enough to know. */
export function Picture({ picture, guess, seen, onSeen }: { picture: Shown; guess: Guess; seen: boolean; onSeen: () => void }) {
  const [picked, pick] = useState('')
  const [guessed, commit] = useState(false)
  const right = picked === guess.answer
  const control = useRef<HTMLElement>(null)
  useEffect(() => {
    if (guessed) control.current?.focus({ preventScroll: true })
  }, [guessed])
  const moving = { live: guessed, control, onSeen }
  return (
    <div className="picture">
      {picture.kind === 'graph' ? <GraphStage graph={picture} {...moving} /> : <CausesStage causes={picture} {...moving} />}
      {!guessed ? (
        <form
          onSubmit={(e: FormEvent) => {
            e.preventDefault()
            commit(true)
          }}
        >
          <fieldset className="choices">
            <legend>
              <strong>Guess first.</strong> <Maths>{guess.question}</Maths>
            </legend>
            {guess.choices.map((choice) => (
              <label key={choice}>
                <input type="radio" name="guess" checked={picked === choice} onChange={() => pick(choice)} />
                <span>
                  <Maths>{choice}</Maths>
                </span>
              </label>
            ))}
          </fieldset>
          <button className="primary" disabled={!picked}>
            That’s my guess
          </button>
        </form>
      ) : (
        <div className="outcome" role="status">
          {seen ? (
            <h2>{right ? 'You guessed right.' : 'That’s not what happens.'}</h2>
          ) : (
            <p className="reason">{picture.kind === 'graph' ? 'Now drag the handle and find out.' : picture.switches.length > 1 ? 'Now flip each switch and find out.' : 'Now flip the switch and find out.'}</p>
          )}
          <p className="asked">
            <Maths>{guess.question}</Maths>
          </p>
          <p className="sheet">
            <Maths>{picked}</Maths>
          </p>
          {seen && !right && (
            <p>
              <span className="asked">What happens: </span>
              <Maths>{guess.answer}</Maths>
            </p>
          )}
          {seen && (
            <p>
              <Maths>{guess.why}</Maths>
            </p>
          )}
        </div>
      )}
    </div>
  )
}

type Moving = { live: boolean; control: RefObject<HTMLElement | null>; onSeen: () => void }

/** Pictures are drawn at their real size, so their words stay readable in a narrow window. */
function useWidth() {
  const ref = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  useEffect(() => {
    const watcher = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width))
    watcher.observe(ref.current!)
    return () => watcher.disconnect()
  }, [])
  return [ref, width] as const
}

const EDGE = { left: 46, right: 14, top: 32, bottom: 40 }
const THUMB = 28

function GraphStage({ graph, live, control, onSeen }: { graph: Graph } & Moving) {
  const { from, to } = graph.slider
  const [a, setA] = useState(from)
  const plot = useMemo(() => plotGraph(graph), [graph])
  const [ref, width] = useWidth()
  // The main process has already refused anything that can't be drawn.
  if (typeof plot === 'string') return null
  const { sizes, tangent } = plot.at(a)

  // When a is a place on the x axis, the axis itself is what the student drags.
  const onAxis = [graph.tangentAt, ...graph.areas.flatMap((r) => [r.from, r.to])].some((text) => text?.trim() === 'a') && Math.min(from, to) >= graph.xMin && Math.max(from, to) <= graph.xMax
  const height = Math.min(310, Math.max(250, width * 0.47))
  const across = (x: number) => EDGE.left + ((x - graph.xMin) / (graph.xMax - graph.xMin)) * (width - EDGE.left - EDGE.right)
  const up = (y: number) => height - EDGE.bottom - ((y - plot.y[0]) / (plot.y[1] - plot.y[0])) * (height - EDGE.top - EDGE.bottom)
  const [low, high] = [Math.min(from, to), Math.max(from, to)]
  const place: CSSProperties = onAxis ? { position: 'absolute', left: across(low) - THUMB / 2, width: across(high) - across(low) + THUMB, top: up(Math.min(Math.max(0, plot.y[0]), plot.y[1])) - 22 } : {}
  const range = (
    <input
      ref={control as RefObject<HTMLInputElement>}
      className={`handle ${live && a === from ? 'waiting-for-you' : ''}`}
      type="range"
      min={low}
      max={high}
      step={(high - low) / 200}
      value={a}
      disabled={!live}
      style={place}
      aria-label={plain(graph.slider.name)}
      aria-valuetext={[tidy(a), ...graph.areas.map((r, i) => `${plain(r.name)} ${tidy(sizes[i])}`), ...(tangent ? [`slope ${tidy(tangent.slope)}`] : [])].join(', ')}
      onChange={(e) => {
        const next = Number(e.target.value)
        setA(next)
        if (Math.abs(next - from) >= Math.abs(to - from) / 2) onSeen()
      }}
    />
  )
  return (
    <figure>
      <div className="stage" ref={ref} style={{ height }}>
        {width > 0 && <Drawn {...{ graph, plot, a, width, height, across, up, onAxis }} />}
        {width > 0 && onAxis && range}
      </div>
      {!onAxis && range}
      {live && <dl className="measured">
        <div>
          <dt>
            <Maths>{graph.slider.name}</Maths>
          </dt>
          <dd>{tidy(a)}</dd>
        </div>
        {graph.areas.map((r, i) => (
          <div key={r.name}>
            <dt>
              <i className={`swatch area-${i}`} />
              <Maths>{r.name}</Maths>
            </dt>
            <dd>{tidy(sizes[i])}</dd>
          </div>
        ))}
        {tangent && (
          <div>
            <dt>Slope of the tangent</dt>
            <dd>{tidy(tangent.slope)}</dd>
          </div>
        )}
      </dl>}
    </figure>
  )
}

type Frame = { graph: Graph; plot: Plot; a: number; width: number; height: number; across: (x: number) => number; up: (y: number) => number; onAxis: boolean }

function Drawn({ graph, plot, a, width, height, across, up, onAxis }: Frame) {
  const id = useId()
  const { curves, areas, tangent } = plot.at(a)
  const [low, high] = plot.y
  const floor = Math.min(Math.max(0, low), high)
  const middle = Math.min(Math.max(0, graph.xMin), graph.xMax)

  const lines = curves.map((curve) => {
    let path = ''
    let last: number | undefined
    for (const [x, y] of curve) {
      // Lift the pen where the curve has no value or jumps past both edges, as 1/x does.
      const jump = last !== undefined && y !== undefined && ((last > high && y < low) || (last < low && y > high))
      if (y !== undefined) path += `${last === undefined || jump ? 'M' : 'L'}${across(x).toFixed(1)} ${up(Math.min(Math.max(y, low - (high - low)), high + (high - low))).toFixed(1)}`
      last = y
    }
    return path
  })

  // Each name sits at the right-hand end of its curve, on whichever side has fewer lines running through it.
  const points = curves.flat().flatMap(([x, y]) => (y === undefined ? [] : [[across(x), up(y)]]))
  const names = curves
    .map((curve, i) => {
      const end = curve.findLast((p): p is [number, number] => p[1] !== undefined && p[1] >= low && p[1] <= high)
      if (!end) return undefined
      const [x, y] = [across(end[0]), up(end[1])]
      const wide = wideAs(graph.curves[i].name)
      const crossed = (top: number) => points.filter(([px, py]) => px > x - wide && px <= x && py > top && py < top + 22).length + (top < 0 ? 999 : 0)
      return { i, x, y: crossed(y - 27) <= crossed(y + 6) ? y - 27 : y + 6 }
    })
    .filter((n) => n !== undefined)
    .sort((p, q) => p.y - q.y)
  names.forEach((n, i) => (n.y = Math.min(height - EDGE.bottom - 24, Math.max(n.y, i ? names[i - 1].y + 24 : 0))))

  return (
    <>
      <svg width={width} height={height} role="img" aria-label={`Graph of ${[...graph.curves, ...graph.areas].map((c) => plain(c.name)).join(', ')}`}>
        <defs>
          <clipPath id={`${id}clip`}>
            <rect x={EDGE.left} y={EDGE.top - 6} width={width - EDGE.left - EDGE.right} height={height - EDGE.top - EDGE.bottom + 6} />
          </clipPath>
          <pattern id={`${id}hatch`} width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <line x1="0" y1="0" x2="0" y2="7" className="hatch" />
          </pattern>
        </defs>
        {ticks(graph.xMin, graph.xMax, width / 90).map((x) => (
          <g key={x} className="tick">
            <line x1={across(x)} x2={across(x)} y1={EDGE.top} y2={height - EDGE.bottom} />
            <text x={across(x)} y={height - EDGE.bottom + 31} textAnchor="middle">
              {minus(x)}
            </text>
          </g>
        ))}
        {ticks(low, high, height / 65).map((y) => (
          <g key={y} className="tick">
            <line x1={EDGE.left} x2={width - EDGE.right} y1={up(y)} y2={up(y)} />
            <text x={EDGE.left - 9} y={up(y) + 5} textAnchor="end">
              {minus(y)}
            </text>
          </g>
        ))}
        <g clipPath={`url(#${id}clip)`}>
          {areas.map((strip, i) => (
            <path
              key={i}
              className={`area-${i}`}
              style={i ? { fill: `url(#${id}hatch)` } : undefined}
              d={`M${[...strip.map((p) => `${across(p.x)} ${up(p.top)}`), ...strip.toReversed().map((p) => `${across(p.x)} ${up(p.bottom)}`)].join('L')}Z`}
            />
          ))}
        </g>
        <line className="axis" x1={EDGE.left} x2={width - EDGE.right} y1={up(floor)} y2={up(floor)} />
        <line className="axis" x1={across(middle)} x2={across(middle)} y1={EDGE.top - 6} y2={height - EDGE.bottom} />
        <g clipPath={`url(#${id}clip)`}>
          {lines.map((d, i) => (
            <path key={i} className={`curve-${i}`} d={d} />
          ))}
          {tangent && <path className="tangent" d={[graph.xMin, graph.xMax].map((x, i) => `${i ? 'L' : 'M'}${across(x)} ${up(tangent.y + tangent.slope * (x - tangent.x))}`).join('')} />}
        </g>
        {onAxis && tangent && <line className="plumb" x1={across(tangent.x)} x2={across(tangent.x)} y1={up(floor)} y2={up(tangent.y)} />}
        {tangent && <circle className="touch" cx={across(tangent.x)} cy={up(tangent.y)} r="5.5" />}
      </svg>
      <span className="note" style={{ left: 0, top: 0 }}>
        <Maths>{graph.yName}</Maths>
      </span>
      <span className="note" style={{ right: 0, bottom: -16 }}>
        <Maths>{graph.xName}</Maths>
      </span>
      {names.map((n) => (
        <span key={n.i} className={`note curve-name-${n.i}`} style={{ right: width - n.x, top: n.y }}>
          <Maths>{graph.curves[n.i].name}</Maths>
        </span>
      ))}
      {areas.map((strip, i) => {
        // Only where the whole name fits inside the area, clear of the handle. The list below names it either way.
        const half = wideAs(graph.areas[i].name) / 2 + 4
        const shape = strip.map((p) => ({ x: across(p.x), top: up(p.top), bottom: Math.min(up(p.bottom), onAxis ? up(floor) - 18 : Infinity) }))
        const room = shape.flatMap(({ x }) => {
          if (x - half < shape[0].x || x + half > shape.at(-1)!.x) return []
          const under = shape.filter((p) => Math.abs(p.x - x) <= half)
          const [top, bottom] = [Math.max(...under.map((p) => p.top)), Math.min(...under.map((p) => p.bottom))]
          return [{ x, y: (top + bottom) / 2, tall: bottom - top }]
        })
        const middle = (shape[0].x + shape.at(-1)!.x) / 2
        const score = (r: { x: number; tall: number }) => Math.min(r.tall, 60) - Math.abs(r.x - middle) / 8
        const spot = room.filter((r) => r.tall > 27).sort((p, q) => score(q) - score(p))[0]
        if (!spot) return null
        return (
          <span key={i} className="note inside" style={{ left: spot.x, top: spot.y }}>
            <Maths>{graph.areas[i].name}</Maths>
          </span>
        )
      })}
    </>
  )
}

const minus = (n: number) => String(n).replace('-', '−')
/** Names without their LaTeX, for screen readers and for guessing how wide they are. */
const plain = (name: string) => name.replace(/\\(int|frac|,|;|left|right)/g, (_, word) => (word === 'int' ? '∫' : ' ')).replace(/[$\\{}]/g, '').trim()

/** Close enough to keep names from landing on lines. */
const wideAs = (name: string) => plain(name).length * 8.5 + 6

function ticks(low: number, high: number, about: number): number[] {
  const rough = (high - low) / Math.max(2, about)
  const ten = 10 ** Math.floor(Math.log10(rough))
  const step = ten * ([1, 2, 5, 10].find((n) => n * ten >= rough) ?? 10)
  const first = Math.ceil(low / step - 1e-9)
  return Array.from({ length: Math.floor(high / step + 1e-9) - first + 1 }, (_, i) => Number(((first + i) * step).toPrecision(12)))
}

const GAP = 68
const WORDS: Record<Change, (thing: Causes['things'][number]) => string> = { up: (t) => t.up, down: (t) => t.down, same: () => 'no change', both: () => 'pulled both ways' }

function CausesStage({ causes, live, control, onSeen }: { causes: Causes } & Moving) {
  const [on, setOn] = useState<string[]>([])
  const [tried, setTried] = useState<string[]>([])
  const [ref, width] = useWidth()
  const rows = useMemo(() => layOut(causes), [causes])
  // Long names need taller boxes. All of them grow together, and never shrink back, so a flip can't make the picture jump twice.
  const [tallest, setTallest] = useState(0)
  useLayoutEffect(() => {
    const boxes = ref.current?.querySelectorAll<HTMLElement>('.cause, .effect') ?? []
    setTallest((was) => Math.max(was, ...[...boxes].map((b) => b.offsetHeight)))
  }, [ref, width, on])
  if (typeof rows === 'string') return null
  const now = changes(causes, on)
  const tall = Math.max(width < 480 ? 116 : 92, tallest)
  const wide = Math.min(250, width / Math.max(...rows.map((r) => r.length)) - 14)

  // Keep each thing under what causes it, so links cross as little as possible.
  const spots = new Map<string, { x: number; y: number; row: number }>()
  rows.forEach((row, r) => {
    const pull = (id: string) => {
      const above = causes.links.filter((l) => l.to === id && spots.has(l.from)).map((l) => spots.get(l.from)!.x)
      return above.reduce((sum, x) => sum + x, 0) / (above.length || 1)
    }
    const sorted = r ? row.toSorted((p, q) => pull(p) - pull(q)) : row
    sorted.forEach((id, i) => spots.set(id, { x: ((i + 0.5) / row.length) * width, y: r * (tall + GAP), row: r }))
  })

  const flip = (id: string) => {
    setOn(on.includes(id) ? on.filter((o) => o !== id) : [...on, id])
    const all = [...new Set([...tried, id])]
    setTried(all)
    if (all.length === causes.switches.length) onSeen()
  }
  const box = (id: string): CSSProperties => {
    const { x, y, row } = spots.get(id)!
    return { left: x - wide / 2, top: y, width: wide, minHeight: tall, '--wait': `${row * 320 - 60}ms` } as CSSProperties
  }
  return (
    <figure>
      <div className="stage causes" ref={ref} style={{ height: rows.length * (tall + GAP) - GAP + 8 }}>
        {width > 0 && (
          <>
            <svg width={width} height="100%" aria-hidden="true">
              {causes.links.map((link) => {
                const [start, end] = [spots.get(link.from)!, spots.get(link.to)!]
                const into = causes.links.filter((l) => l.to === link.to)
                const x = end.x + (into.indexOf(link) - (into.length - 1) / 2) * 34
                // Starts under its box and stops short of the next, because boxes rise and sink.
                const [y1, y2] = [start.y + tall - 10, end.y - 15]
                const active = now.get(link.from) === 'up' || now.get(link.from) === 'down'
                // Which way it pushes would give the guess away, so it stays blank until it has been seen.
                const known = active || tried.length === causes.switches.length
                const d = `M${start.x} ${y1}C${start.x} ${(y1 + y2) / 2} ${x} ${(y1 + y2) / 2} ${x} ${y2}`
                return (
                  <g key={`${link.from} ${link.to}`} className={active ? 'active' : ''} style={{ '--wait': `${start.row * 320}ms` } as CSSProperties}>
                    <path d={d} />
                    <path className="flow" d={d} pathLength={1} />
                    {!known ? null : link.effect === 'raises' ? <path className="tip" d={`M${x - 6} ${y2 - 5}L${x} ${y2 + 4}L${x + 6} ${y2 - 5}`} /> : <path className="tip" d={`M${x - 8} ${y2 + 2}H${x + 8}`} />}
                    <text x={(start.x + x) / 2 + 9} y={(y1 + y2) / 2 + 9}>
                      {known ? link.effect : '?'}
                    </text>
                  </g>
                )
              })}
            </svg>
            {causes.switches.map((s, i) => (
              <button
                key={s.id}
                ref={i ? undefined : (control as RefObject<HTMLButtonElement>)}
                type="button"
                role="switch"
                aria-checked={on.includes(s.id)}
                className={`cause ${live && !tried.length ? 'waiting-for-you' : ''}`}
                disabled={!live}
                style={box(s.id)}
                onClick={() => flip(s.id)}
              >
                <span>
                  {s.name} <b>{on.includes(s.id) ? s.on : s.off}</b>
                </span>
                <i />
              </button>
            ))}
            {causes.things.map((t) => (
              <p key={t.id} className={`effect ${now.get(t.id)}`} style={box(t.id)}>
                {t.name} <b>{WORDS[now.get(t.id)!](t)}</b>
              </p>
            ))}
          </>
        )}
      </div>
    </figure>
  )
}
