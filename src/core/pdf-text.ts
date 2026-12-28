// Turns the loose pieces of text in a PDF back into lines a student can read. Works from where the pieces sit on the
// page, because a PDF stores x² as "x" and "2", and may store every formula after all the words around it.

/** One piece of text as pdf.js reports it: transform is [a, b, c, d, x, y]. */
export type Run = { str: string; transform: number[]; width: number }
type Piece = { text: string; x: number; end: number; y: number; size: number }
type Line = { y: number; size: number; pieces: Piece[] }

/** The most notes one course can hold. */
export const MAX_NOTES = 30_000
export const MAX_PAGES = 40
/** More pieces than any real page has. Keeps a hostile one from freezing the window. */
const MAX_RUNS = 6_000
/** How far back a formula may look for the line it belongs to. */
const LOOK_BACK = 80
/** The parts of one formula are written within a few lines of each other. */
const CLOSE = 3
/** The widest fraction, in letter heights. Anything wider is two lines of text. */
const WIDEST = 20
const FEWEST_LETTERS = 20
/** Text in the same spot on this many pages, and this share of them, is a header, a footer or a banner. Facing pages can take turns. */
const REPEATS = 3
const REPEAT_SHARE = 0.4
const MIN_REPEAT = 6

// shortcut: roots, matrices and fractions inside fractions still come out loose, and the window says to check formulas. Rebuild those if students keep fixing them by hand.
export function pageText(runs: Run[]): string {
  let lines: Line[] = []
  for (const run of runs.slice(0, MAX_RUNS)) {
    if (!run.str.trim()) continue
    const piece = place(run)
    if (!piece.size) continue
    const recent = lines.slice(-LOOK_BACK).reverse()
    const line = recent.find((l, i) => fits(piece, l, i === 0))
    if (!line) {
      lines.push({ y: piece.y, size: piece.size, pieces: [piece] })
      continue
    }
    line.pieces.push(piece)
    // A small mark can come before the word it belongs to, so the largest text sets the line.
    if (piece.size > line.size * 1.15) Object.assign(line, { y: piece.y, size: piece.size })
  }
  lines = inOrder(stack(lines))
  return lines
    .map((line, i) => {
      const drop = i ? lines[i - 1].y - line.y : 0
      return (i ? (drop > 1.8 * Math.max(line.size, lines[i - 1].size) ? '\n\n' : '\n') : '') + write(line)
    })
    .join('')
}

/** Sideways pages are common in scanned handouts and slides, so everything is turned upright first. */
function place({ str, transform: [a, b, c, d, x, y], width }: Run): Piece {
  const [across, up] = Math.abs(b) <= Math.abs(a) ? [x, y] : b > 0 ? [y, -x] : [-y, x]
  return { text: str, x: across, end: across + width, y: up, size: Math.hypot(c, d) }
}

const isScript = (piece: Piece, line: Line) => piece.size < 0.88 * line.size && Math.abs(piece.y - line.y) > 0.1 * line.size

function fits(piece: Piece, line: Line, latest: boolean): boolean {
  const size = Math.max(piece.size, line.size)
  const shift = Math.abs(piece.y - line.y)
  const small = Math.min(piece.size, line.size) < 0.88 * size
  if (shift > (small ? 0.65 : 0.2) * size) return false
  const near = 0.6 * size
  const touches = line.pieces.some((p) => piece.x > p.x - near && piece.x < p.end + near)
  // Text beside a line, such as the next column, belongs to it only if it was written straight after it.
  const { x: start, end } = extent(line)
  if (shift > 0.2 * size ? !touches : !latest && (piece.end < start - near || piece.x > end + near)) return false
  return line.pieces.every((p) => Math.abs(p.y - piece.y) > 0.2 * size || Math.min(p.end, piece.end) - Math.max(p.x, piece.x) < 0.25 * size)
}

const extent = ({ pieces }: Line) => ({ x: Math.min(...pieces.map((p) => p.x)), end: Math.max(...pieces.map((p) => p.end)) })

/** A page saved from a browser can store its formulas after all its words. Puts each back between the lines around it. */
function inOrder(lines: Line[]): Line[] {
  const placed: Line[] = []
  for (const line of lines) {
    const { x, end } = extent(line)
    // The next column also starts higher up than the last line, but nothing below it reaches across to it.
    const reaches = (near: Line[]) => {
      const all = near.map(extent)
      return Math.min(...all.map((e) => e.x)) <= x && Math.max(...all.map((e) => e.end)) >= (x + end) / 2
    }
    const at = placed.length && line.y > placed.at(-1)!.y
      ? placed.findIndex((below, i) => i > 0 && placed[i - 1].y > line.y && below.y < line.y && reaches(placed.slice(Math.max(0, i - 3), i)) && reaches(placed.slice(i, i + 3)))
      : -1
    placed.splice(at < 0 ? placed.length : at, 0, line)
  }
  return placed
}

/** Finds full-size fractions: one short line centred over the next, both beside or inside a gap in a line between them. */
function stack(lines: Line[]): Line[] {
  const used = new Set<Line>()
  for (const [i, one] of lines.entries()) {
    for (const other of lines.slice(i + 1, i + 1 + CLOSE)) {
      if (used.has(one) || used.has(other)) continue
      const [top, bottom] = one.y > other.y ? [one, other] : [other, one]
      const [t, b, size] = [extent(top), extent(bottom), Math.max(top.size, bottom.size)]
      if (top.y - bottom.y > 2.4 * size || Math.abs(t.x + t.end - b.x - b.end) > size) continue
      const [x, end] = [Math.min(t.x, b.x), Math.max(t.end, b.end)]
      if (end - x > WIDEST * size) continue
      const main = lines.slice(Math.max(0, i - CLOSE), i + 2 * CLOSE).find((l) => {
        const m = extent(l)
        return l !== top && l !== bottom && !used.has(l) && l.y < top.y - 0.3 * size && l.y > bottom.y + 0.3 * size
          && x < m.end + size && end > m.x - size && l.pieces.every((p) => p.end <= x + 0.1 * size || p.x >= end - 0.1 * size)
      })
      if (!main) continue
      main.pieces.push({ text: `${over(write(top))}/${over(write(bottom))}`, x, end, y: main.y, size: main.size })
      used.add(top).add(bottom)
      // What follows the fraction, such as "+ C", can now join the line too.
      for (const rest of lines.slice(i, i + 2 * CLOSE)) {
        if (rest === main || used.has(rest) || Math.abs(rest.y - main.y) > 0.2 * size || !rest.pieces.every((p) => fits(p, main, false))) continue
        main.pieces.push(...rest.pieces)
        used.add(rest)
      }
    }
  }
  return lines.filter((l) => !used.has(l))
}
const over = (text: string) => (/^(\p{L}+|\p{N}+)$/u.test(text) ? text : `(${text})`)

/** pdf.js can report "x dx" as one piece when the power after x was drawn later. Splits it at the space nearest the power. */
function split(line: Line): Piece[] {
  let pieces = line.pieces
  for (const mark of pieces.filter((p) => isScript(p, line))) {
    pieces = pieces.flatMap((p) => {
      if (isScript(p, line) || mark.x <= p.x || mark.end >= p.end || !p.text.includes(' ')) return [p]
      const at = (space: number) => Math.abs(p.x + ((p.end - p.x) * space) / p.text.length - mark.x)
      const space = [...p.text.matchAll(/ /g)].map((m) => m.index).reduce((best, next) => (at(next) < at(best) ? next : best))
      return [{ ...p, text: p.text.slice(0, space), end: mark.x }, { ...p, text: p.text.slice(space + 1), x: mark.end + 0.15 * line.size }]
    })
  }
  return pieces
}

function write(line: Line): string {
  const pieces = split(line).sort((p, q) => p.x - q.x)
  let out = ''
  let end = pieces[0].x
  for (let i = 0; i < pieces.length; ) {
    const gap = pieces[i].x - end
    const space = out && gap > 0.12 * line.size ? ' ' : ''
    if (!isScript(pieces[i], line)) {
      out += space + pieces[i].text
      end = Math.max(end, pieces[i].end)
      i++
      continue
    }
    let last = i
    while (last < pieces.length && isScript(pieces[last], line)) last++
    const group = pieces.slice(i, last)
    const [up, down] = [group.filter((p) => p.y > line.y), group.filter((p) => p.y < line.y)].map((side) => side.map((p) => p.text).join('').trim())
    // One small thing above another, standing clear of the letter before them, is a fraction and not x₁².
    if (up && down && (gap > 0.1 * line.size || !out)) out += `${space}${over(up)}/${over(down)}`
    else out += (down && `_${wrap(down)}`) + (up && raised(up, out))
    if (/\s$/.test(group.at(-1)!.text)) out += ' '
    end = Math.max(end, ...group.map((p) => p.end))
    i = last
  }
  return out.replace(/\s+/g, ' ').trim()
}

const wrap = (text: string) => (/^[\p{L}\p{N}]$|^\p{N}+$/u.test(text) ? text : `(${text})`)
/** Primes, degrees and "2nd" are written small and high too, but aren't powers. */
const raised = (text: string, before: string) => (/^[′″‴'’"°*†‡™®©]+$/u.test(text) || (/\d$/.test(before) && /^(st|nd|rd|th)$/i.test(text)) ? text : `^${wrap(text)}`)

/** Whether a page holds real words. Scans hold none, and some fonts only give meaningless codes. */
export function readable(text: string): boolean {
  const seen = text.replace(/\s/g, '')
  const letters = seen.match(/[\p{L}\p{N}]/gu)?.length ?? 0
  const codes = seen.match(/[\p{Co}\p{Cc}\p{Cn}\uFFFD]/gu)?.length ?? 0
  return letters >= FEWEST_LETTERS && codes < 0.1 * seen.length
}

const PAGE_NUMBER = /^\W*(page\s*)?\d+(\s*(of|\/)\s*\d+)?\W*$/i

/** Splits off what is printed on page after page, so it can't get mixed into the sentences around it. "once" has it for the first page it is on, because it might be a formula or a title. */
export function withoutRepeats(pages: Run[][]): { own: Run[]; once: Run[] }[] {
  const spots = pages.map((runs) => {
    const ys = runs.filter((r) => r.str.trim()).map((r) => r.transform[5])
    const [top, bottom] = [Math.max(...ys), Math.min(...ys)]
    return runs.map(({ str, transform: [, , , , x, y] }) => {
      const text = str.trim()
      const atEdge = y > top - 2 || y < bottom + 2
      const number = atEdge && PAGE_NUMBER.test(text)
      return { text, number, sure: atEdge || text.length >= MIN_REPEAT, key: number ? `# ${Math.round(y)}` : `${text} ${Math.round(x)} ${Math.round(y)}` }
    })
  })
  const seen = new Map<string, number>()
  for (const page of spots) for (const key of new Set(page.map((s) => s.key))) seen.set(key, (seen.get(key) ?? 0) + 1)
  const had = new Set<string>()
  return pages.map((runs, p) => {
    const own: Run[] = []
    const once: Run[] = []
    let after = false
    runs.forEach((run, i) => {
      const { text, number, sure, key } = spots[p][i]
      // A short word can land in the same spot by chance, unless it carries on from something repeated, like a power.
      if (text) after = seen.get(key)! >= Math.max(REPEATS, REPEAT_SHARE * pages.length) && (sure || after)
      if (!after) own.push(run)
      else if (!number && !had.has(key)) once.push(run)
    })
    for (const { key } of spots[p]) had.add(key)
    return { own, once }
  })
}

export type Pages = { text: string; /** The last page that fitted. */ to: number; unreadable: number[] }

/** Reads pages in order until the notes are full. */
export async function readPages(read: (page: number) => Promise<Run[]>, from: number, to: number, room: number): Promise<Pages> {
  const pages: string[] = []
  const unreadable: number[] = []
  let used = 0
  const runs: Run[][] = []
  for (let page = from; page <= to; page++) runs.push(await read(page))
  const clean = withoutRepeats(runs)
  for (let page = from; page <= to; page++) {
    const { own, once } = clean[page - from]
    const text = [pageText(own), pageText(once)].filter(Boolean).join('\n\n')
    if (!readable(text)) {
      unreadable.push(page)
      continue
    }
    if (pages.length && used + text.length + 2 > room) return { text: pages.join('\n\n'), to: page - 1, unreadable }
    pages.push(text)
    used += text.length + 2
  }
  return { text: pages.join('\n\n'), to, unreadable }
}

/** Puts new PDF text where the last PDF text was, and never throws away anything the student wrote or changed. */
export function swapText(notes: string, old: string, text: string): string {
  if (old && notes.includes(old)) return notes.replace(old, () => text).trim()
  return [notes.trim(), text].filter(Boolean).join('\n\n')
}
