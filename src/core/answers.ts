// Checks maths answers by calculating, so a right answer in an unusual form is never marked wrong by a guess.
import { parse, type MathNode } from 'mathjs/number'

export type Match = 'same' | 'different' | 'unknown'

const FUNCTIONS = ['arcsin', 'arccos', 'arctan', 'sqrt', 'sin', 'cos', 'tan', 'sec', 'csc', 'cot', 'exp', 'abs', 'ln']
const NAMES = [...FUNCTIONS, 'pi']
const IN_MATHJS: Record<string, string> = { ln: 'log', arcsin: 'asin', arccos: 'acos', arctan: 'atan' }
const ALLOWED_NODES = new Set(['ConstantNode', 'SymbolNode', 'OperatorNode', 'ParenthesisNode', 'FunctionNode'])
const POINTS = [0.37, 0.61, 0.83, 1.19, 1.47, 1.93, 2.31, 2.77]
const MAX_LENGTH = 200

/** "unknown" means this could not be settled by calculating. It never means wrong. */
export function sameMaths(student: string, key: string): Match {
  const [mine, right] = [read(student), read(key)]
  if (!mine || !right) return 'unknown'
  // A letter that isn't in the answer key usually means words were typed, not maths.
  if (mine.letters.some((letter) => !right.letters.includes(letter))) return 'unknown'

  const gaps: number[] = []
  for (const [i] of POINTS.entries()) {
    const at = Object.fromEntries(right.letters.map((letter, n) => [letter, POINTS[(i + n * 3) % POINTS.length]]))
    const [a, b] = [value(mine.node, at), value(right.node, at)]
    if (b === undefined) continue
    if (a === undefined) return 'unknown'
    gaps.push((a - b) / Math.max(1, Math.abs(b)))
    if (right.plusC) gaps[gaps.length - 1] = a - b
  }
  if (gaps.length < 4) return 'unknown'
  const target = right.plusC ? gaps[0] : 0
  if (gaps.every((gap) => Math.abs(gap - target) < 1e-6)) return 'same'
  return mine.ambiguous ? 'unknown' : 'different'
}

/** A formula as a function of the letters it may use, or undefined when it can't be read one certain way. */
export function formula(text: string, letters: string[]): ((at: Record<string, number>) => number | undefined) | undefined {
  const maths = read(text)
  if (!maths || maths.ambiguous || maths.plusC || maths.letters.some((letter) => !letters.includes(letter))) return undefined
  const ready = maths.node.compile()
  return (at) => {
    const result: unknown = ready.evaluate({ ...at })
    return typeof result === 'number' && Number.isFinite(result) ? result : undefined
  }
}

/** An answer key such as x*e^x/2 + C as LaTeX, or undefined when it is not maths we can read. */
export function toLatex(answer: string): string | undefined {
  const maths = read(answer)
  if (!maths) return undefined
  return maths.node.toTex({ parenthesis: 'auto' }).replace(/\\cdot(?!\s*\d)/g, '\\,') + (maths.plusC ? ' + C' : '')
}

function value(node: MathNode, scope: Record<string, number>): number | undefined {
  try {
    const result = node.evaluate({ ...scope })
    return typeof result === 'number' && Number.isFinite(result) ? result : undefined
  } catch {
    return undefined
  }
}

function read(text: string): { node: MathNode; letters: string[]; plusC: boolean; ambiguous: boolean } | undefined {
  if (text.length > MAX_LENGTH) return undefined
  let source = text
    .toLowerCase()
    .replace(/[$\\]|\bdx\b/g, ' ')
    .replace(/[−–]/g, '-')
    .replace(/[·×∙]/g, '*')
    .replace(/÷/g, '/')
    .replace(/π/g, 'pi')
    .replace(/√/g, 'sqrt')
    .replace(/[⁰¹²³⁴-⁹]+/g, (digits) => `^${[...digits].map((d) => '⁰¹²³⁴⁵⁶⁷⁸⁹'.indexOf(d)).join('')}`)
    .replace(/\*\*/g, '^')
    .replace(/\|([^|]+)\|/g, 'abs($1)')
    .replace(/[{[]/g, '(')
    .replace(/[}\]]/g, ')')
    .trim()
    .replace(/\.$/, '')
  if (source.split('=').length > 2) return undefined
  source = source.slice(source.indexOf('=') + 1)
  const plusC = /\+\s*c\s*$/.test(source)
  if (plusC) source = source.replace(/\+\s*c\s*$/, '')

  const spaced = spellOut(source)
  if (spaced === undefined) return undefined
  try {
    const node = parse(spaced)
    const letters = new Set<string>()
    let safe = true
    node.traverse((n, path) => {
      if (!ALLOWED_NODES.has(n.type)) safe = false
      if (n.type === 'SymbolNode' && path !== 'fn') {
        const { name } = n as unknown as { name: string }
        if (name !== 'e' && name !== 'pi') letters.add(name)
      }
    })
    // Typed without brackets, e^2x and 1/2x can each mean two things.
    const ambiguous = /[\^/]\s*[\d.]+\s*[a-z]/.test(source)
    return safe ? { node, letters: [...letters], plusC, ambiguous } : undefined
  } catch {
    return undefined
  }
}

/** Turns "xlnx" and "x sin 2x" into something a parser understands. */
function spellOut(source: string): string | undefined {
  const tokens = source.match(/[a-z]+|\d*\.?\d+|\s+|[-+*/^()]|./g)?.filter((t) => t.trim()) ?? []
  const words = tokens.flatMap((token) => (/^[a-z]/.test(token) ? split(token) : [token]))
  // Four letters in a row that aren't a function are a word, not a product.
  if (tokens.some((token) => /^[a-z]/.test(token) && /(?:^| )(?:[a-z] ){3}[a-z](?: |$)/.test(split(token).join(' ')))) return undefined
  if (!words.length || words.some((w) => !/^([a-z]+|[\d.]+|[-+*/^()])$/.test(w))) return undefined
  const out: string[] = []
  for (let i = 0; i < words.length; i++) {
    const word = words[i]
    if (!FUNCTIONS.includes(word)) {
      out.push(word)
      continue
    }
    out.push(IN_MATHJS[word] ?? word)
    if (words[i + 1] === '(') {
      out[out.length - 1] += '('
      i++
      continue
    }
    // "sin 2x": the function applies to a number, a letter, or a number times a letter.
    const inside: string[] = []
    if (/^[\d.]+$/.test(words[i + 1] ?? '')) inside.push(words[++i])
    if (/^([a-z]|pi)$/.test(words[i + 1] ?? '')) inside.push(words[++i])
    if (!inside.length || words[i + 1] === '^') return undefined
    out[out.length - 1] += `(${inside.join(' * ')})`
  }
  // Written out, because a parser reads "x(x-1)" as calling a function named x.
  return out.reduce((text, next) => text + (/[a-z\d.)]$/.test(text) && /^[a-z\d.(]/.test(next) ? ' * ' : ' ') + next)
}

function split(letters: string): string[] {
  const parts: string[] = []
  while (letters) {
    const name = NAMES.find((n) => letters.startsWith(n)) ?? letters[0]
    parts.push(name)
    letters = letters.slice(name.length)
  }
  return parts
}
