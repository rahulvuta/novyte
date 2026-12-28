import assert from 'node:assert/strict'
import { test } from 'node:test'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { pageText, readable, readPages, swapText, type Run } from '../src/core/pdf-text.ts'
import { makePdf, type Placed } from './make-pdf.ts'

const open = (file: Buffer) => getDocument({ data: new Uint8Array(file), verbosity: 0 }).promise
async function reader(pages: Placed[][]) {
  const document = await open(makePdf(pages))
  return async (n: number) => (await (await document.getPage(n)).getTextContent()).items as Run[]
}
const read = async (page: Placed[]) => pageText(await (await reader([page]))(1))
const words = (n: number, page: number): Placed[] => Array.from({ length: n }, (_, i) => [`Page ${page} line ${i} has ordinary words on it.`, 50, 740 - i * 15])

test('powers, small letters below the line and fractions keep their meaning', async () => {
  assert.equal(await read([['If f(x) = x', 50, 700], ['2', 97.5, 705, 8], ['then it curves.', 105, 700]]), 'If f(x) = x^2 then it curves.')
  assert.equal(await read([['x', 50, 700], ['n+1', 56, 705, 8], ['and H', 74, 700], ['2', 105.4, 697, 8], ['O', 110, 700]]), 'x^(n+1) and H_2O')
  assert.equal(await read([['The 2', 50, 700], ['nd', 80.1, 705, 8], ['law', 93, 700]]), 'The 2nd law', 'not a power')
  assert.equal(await read([['y =', 50, 700], ['x + 1', 73, 708], ['2a', 80, 692], ['+ C', 106, 700]]), 'y = (x + 1)/(2a) + C')
  assert.equal(await read([['Find x dx now', 50, 700], ['2', 83.5, 705, 8]]), 'Find x^2 dx now', 'a power drawn after the words around it')
})

test('lines come out in reading order', async () => {
  const left: Placed[] = [['Left one is a line', 50, 700], ['Left two is a line', 50, 685], ['Left three is a line', 50, 670]]
  const right: Placed[] = [['Right one', 300, 700], ['Right two', 300, 685]]
  assert.equal(await read([...left, ...right]), 'Left one is a line\nLeft two is a line\nLeft three is a line\nRight one\nRight two')
  assert.equal(await read([['Words above the formula go here.', 50, 700], ['Words below the formula go here.', 50, 660], ['y = 2x', 100, 680]]), 'Words above the formula go here.\ny = 2x\nWords below the formula go here.', 'a formula stored last goes back to its place')
  const wide = 'A full line in the right column of a tightly set page of text'
  assert.ok(!(await read([['Left column', 50, 693], [wide, 121, 700], [wide, 121, 686]])).includes('/'), 'two full lines are not a fraction')
  assert.equal(await read([['One paragraph.', 50, 700], ['Another.', 50, 660]]), 'One paragraph.\n\nAnother.')
})

test('a sideways page is read like an upright one', () => {
  const run = (str: string, x: number, y: number): Run => ({ str, transform: [0, 12, -12, 0, x, y], width: 40 })
  assert.equal(pageText([run('First', 100, 50), run('line', 100, 95), run('Second', 115, 50)]), 'First line\nSecond')
})

test('pages are read until the notes are full, and pages without words are named', async () => {
  const pages = await reader([words(4, 1), [], words(4, 3), words(4, 4)])
  const all = await readPages(pages, 1, 4, 30_000)
  assert.deepEqual([all.to, all.unreadable], [4, [2]])
  assert.match(all.text, /^Page 1 line 0[^]*line 3 has ordinary words on it\.\n\nPage 3 line 0/)

  const some = await readPages(pages, 1, 4, 200)
  assert.deepEqual([some.to, some.unreadable, some.text.includes('Page 3')], [2, [2], false])
  assert.equal((await readPages(pages, 3, 4, 10)).to, 3, 'one page always goes in, so there is something to trim')
  assert.deepEqual(await readPages(pages, 2, 2, 30_000), { text: '', to: 2, unreadable: [2] })
})

test('what is printed on every page stays out of the sentences, and is kept only once', async () => {
  const page = (n: number): Placed[] => [
    [n % 2 ? 'Biology 2e' : 'Chapter 5', 50, 780], [`Idea ${n} fills the first line,`, 50, 700], ['Cookie', 60, 684, 8], ['Settings', 90, 684, 8], [`and idea ${n} carries on below the banner.`, 50, 680], ['True', 50, 640], [`${n}`, n > 9 ? 290 : 296, 30],
  ]
  const text = (n: number) => `Idea ${n} fills the first line,\nand idea ${n} carries on below the banner.\n\nTrue`
  const clean = await readPages(await reader(Array.from({ length: 10 }, (_, i) => page(i + 1))), 1, 10, 30_000)
  assert.equal(clean.text, Array.from({ length: 10 }, (_, i) => text(i + 1) + (['\n\nBiology 2e\n\nCookie Settings', '\n\nChapter 5'][i] ?? '')).join('\n\n'))
  const two = await readPages(await reader([page(1), page(2)]), 1, 2, 30_000)
  assert.match(two.text, /Biology 2e[^]*Cookie/, 'two pages are too few to tell')
})

test('meaningless codes are not words', () => {
  assert.ok(readable('Reinforcement makes a behavior more likely.'))
  assert.ok(readable('强化使行为更有可能发生，惩罚使行为更不可能发生，这就是操作性条件反射。'))
  assert.ok(!readable('\uE012\uE013\uE014 \uE015\uE016\uE017 abcdefghijklmnopqrstuvwx'))
  assert.ok(!readable('Page 12'))
})

test('changing pages never throws away what the student wrote', () => {
  assert.equal(swapText('', '', 'pdf'), 'pdf')
  assert.equal(swapText('Mine.', '', 'pdf'), 'Mine.\n\npdf')
  assert.equal(swapText('Mine.\n\nold pages\n\nMore.', 'old pages', 'costs $& $1'), 'Mine.\n\ncosts $& $1\n\nMore.')
  assert.equal(swapText('Mine.\n\nold pages, fixed by hand', 'old pages with a slip', 'new'), 'Mine.\n\nold pages, fixed by hand\n\nnew')
  assert.equal(swapText('old', 'old', ''), '')
})

test('locked and broken files are told apart', async () => {
  await assert.rejects(open(makePdf([words(3, 1)], { locked: true })), { name: 'PasswordException' })
  await assert.rejects(open(Buffer.from('not a pdf at all')), { name: 'InvalidPDFException' })
})
