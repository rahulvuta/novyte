// The real app against a pretend ChatGPT, including being killed halfway through a question. Run: npm run test:app
// Set SHOTS=<folder> to save a picture of every screen, wide and narrow.
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { after, before, test } from 'node:test'
import { exportJWK, generateKeyPair, SignJWT } from 'jose'
import { _electron, type ElectronApplication, type Page } from 'playwright'
import { makePdf, type Placed } from './make-pdf.ts'

const NOTES = 'Always choose u to be the first factor. The aim is to choose u to be the factor that becomes simpler when you differentiate it. For the integral of x e^x, choose u = x, because its derivative is 1.'
const { publicKey, privateKey } = await generateKeyPair('RS256')
const data = mkdtempSync(join(tmpdir(), 'novyte-app-'))
const WRONG = 'Always choose u to be the first factor'
let base = ''
let nonce = ''
let flawed = true
let slow = false
let down = false
/** Set to a phrase, and the fact checker finds it wrong once. */
let doubted = '\0'

const TEXT: Record<string, string> = {
  probe: 'Find $\\int x\\cos x\\,dx$.',
  check: 'Find $\\int \\cos(x)\\,x\\,dx$. Notice the order the factors are written in.',
  transfer: 'A pump moves $t\\cos t$ litres per minute. Write a formula for the total it has moved after $t$ minutes, up to a constant.',
  recall: 'Find $\\int x\\cos x\\,dx$ from memory.',
}
const replies: Record<string, (input: any) => object> = {
  map_notes: () => ({
    title: 'Integration by parts',
    subject: 'calculus',
    concepts: [
      { id: 'c1', name: 'Choosing u and dv', goal: 'Choose u and dv so the new integral is simpler.', importance: 5, needs: [], picture: 'graph', quote: 'Always choose u to be the first factor. The aim is to choose u to be the factor that becomes simpler when you differentiate it.' },
    ],
  }),
  questions: ({ write }) => ({
    questions: write.map((question: string) => ({
      question, text: TEXT[question], kind: 'maths', choices: [], answer: 'x*sin(x) + cos(x) + C',
      why: 'Taking $u=x$ and $dv=\\cos x\\,dx$ leaves $\\int \\sin x\\,dx$, which has no product in it.',
      wrongIdeas: [], hints: ['Which factor gets simpler when you differentiate it?', 'Try $u = x$.'],
    })),
  }),
  solve: (questions) => ({ answers: questions.map(({ id }: any) => ({ id, working: '', answer: id === 'guess' ? 'The rectangle, $uv$' : 'x sin x + cos x + C' })) }),
  fact_check: ({ statements }) => ({ verdicts: statements.map(({ id, quote, text }: any) => ({ id, working: '', verdict: text.startsWith(WRONG) || (text.includes(doubted) && (doubted = '\0')) ? 'contradicted' : 'supported', quoteSaysThis: quote ? true : null, correction: 'Choose $u$ to be the factor that becomes simpler when you differentiate it.' })) }),
  confirm_mistakes: (doubted) => ({ results: doubted.map(({ id }: any) => ({ id, working: '', realMistake: true })) }),
  reading: () => ({ thinking: '', answerIsRight: true, reasoning: flawed ? 'flawed' : 'sound', studentWords: flawed ? 'it’s written first' : 'x gets simpler', confident: true, followUp: 'What would you pick for $u$ if it were written $\\int \\cos(x)\\,x\\,dx$ instead?' }),
  picture_lesson: () => ({
    title: 'Where the minus sign comes from',
    picture: {
      xName: '$u$', yName: '$v$', xMin: 0, xMax: 1.6, tangentAt: null, slider: { name: 'Edge of the rectangle, $a$', from: 0.5, to: 1.5 },
      curves: [{ name: '$v=\\sin u$', formula: 'sin(x)' }],
      areas: [{ name: '$\\int v\\,du$', top: 'sin(x)', bottom: '0', from: '0', to: 'a' }, { name: '$\\int u\\,dv$', top: 'sin(a)', bottom: 'sin(x)', from: '0', to: 'a' }],
    },
    guess: { question: 'As you drag $a$ to the right, what do the two areas always add up to?', choices: ['The rectangle, $uv$', 'The length of the curve', 'Nothing in particular'], answer: 'The rectangle, $uv$', why: 'Together they fill the rectangle exactly.' },
    parts: [
      { text: 'The curve $v=\\sin u$ cuts a rectangle into two areas. Its corner sits where you drag $a$.', quote: null },
      { text: 'Take one area away from the rectangle and the other is left: $\\int u\\,dv = uv - \\int v\\,du$.', quote: null },
    ],
  }),
  lesson: () => ({
    title: 'What makes a good $u$',
    parts: [
      { text: 'Picking whatever is written first feels natural, and here it happened to work. But $x\\cos x$ and $\\cos(x)\\,x$ are the same thing, so the order can’t be what matters.', quote: null },
      { text: 'Take $u=\\cos x$ and $dv=x\\,dx$. The new integral contains $\\frac{x^2}{2}\\sin x$, which is harder than where you started.', quote: null },
      { text: 'Choose $u$ to be the factor that becomes simpler when you differentiate it.', quote: 'choose u to be the factor that becomes simpler when you differentiate it' },
    ],
  }),
}

const server = createServer(async (req, res) => {
  let raw = ''
  for await (const chunk of req) raw += chunk
  const json = (body: object, status = 200) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
  if (req.url === '/.well-known/jwks.json') return json({ keys: [{ ...(await exportJWK(publicKey)), alg: 'RS256', kid: 'k' }] })
  if (req.url === '/api/accounts/oauth/token') {
    const id_token = await new SignJWT({ nonce, email: 'student@example.com' })
      .setProtectedHeader({ alg: 'RS256', kid: 'k' }).setIssuer(base).setAudience(new URLSearchParams(raw).get('client_id')!).setSubject('user-1').setExpirationTime('1h').sign(privateKey)
    return json({ access_token: 'a', refresh_token: 'r', id_token, expires_in: 3600, scope: 'openid resource.invoke chatgpt.tokens.use.direct' })
  }
  if (req.url === '/models') return json({ models: [{ slug: 'pretend', visibility: 'list' }] })
  if (req.url !== '/responses') return res.writeHead(404).end()
  if (down) return json({ error: { message: 'down' } }, 503)
  const body = JSON.parse(raw)
  const { name } = body.text.format
  const input = body.input[0].content
  const reply = replies[name](name === 'map_notes' ? input : JSON.parse(input))
  if (name === 'lesson' || slow) await new Promise((r) => setTimeout(r, 1500))
  res.writeHead(200, { 'content-type': 'text/event-stream' })
  for (const event of [{ type: 'response.output_text.delta', delta: JSON.stringify(reply) }, { type: 'response.completed', response: { usage: { input_tokens: 1, output_tokens: 1 } } }]) {
    res.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`)
  }
  res.end()
})

let app: ElectronApplication
let page: Page
const problems: string[] = []

async function launch() {
  app = await _electron.launch({ args: ['.'], env: { ...process.env, NOVYTE_TEST_SERVER: base, NOVYTE_TEST_DATA: data } as Record<string, string> })
  page = await app.firstWindow()
  page.setDefaultTimeout(10_000)
  page.on('pageerror', (error) => problems.push(String(error)))
  page.on('console', (message) => message.type() === 'error' && problems.push(message.text()))
}
/** The top edge moves the window, and nothing to press may sit under it. */
async function canDrag(screen: string) {
  const [region, covered] = await page.evaluate((selector) => {
    const top = getComputedStyle(document.querySelector(selector)!, '::before')
    const bottom = parseFloat(top.height)
    const under = [...document.querySelectorAll('button, input, textarea, a')].filter((e) => e.checkVisibility() && e.getBoundingClientRect().top < bottom)
    return [top.getPropertyValue('-webkit-app-region'), under.length] as const
  }, screen)
  assert.deepEqual([region, covered], ['drag', 0])
}
const button = (name: string) => page.getByRole('button', { name })
let shots = 0
async function shot(name: string, settle = 900) {
  if (!process.env.SHOTS) return
  shots++
  for (const [size, width, height] of [['wide', 1180, 800], ['narrow', 420, 800]] as const) {
    await app.evaluate(({ BrowserWindow }, [w, h]) => BrowserWindow.getAllWindows()[0].setSize(w, h), [width, height])
    await page.waitForTimeout(settle)
    await page.screenshot({ path: join(process.env.SHOTS, `${String(shots).padStart(2, '0')}-${name}-${size}.png`), fullPage: size === 'narrow' })
    const sideways = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
    assert.ok(sideways <= 0, `${name} scrolls sideways by ${sideways}px when ${size}`)
  }
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1180, 800))
}

before(async () => {
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})
after(async () => {
  await app?.close().catch(() => {})
  server.close()
  rmSync(data, { recursive: true, force: true })
})

test('sign in, start, get killed mid-question, come back, and finish', { timeout: 120_000 }, async () => {
  await launch()
  await button('Continue with ChatGPT').waitFor()
  await canDrag('.welcome')
  await shot('welcome')

  // Stands in for the browser: approves straight away.
  await app.evaluate(({ shell }) => {
    shell.openExternal = async (href: string) => {
      const asked = new URL(href).searchParams
      const back = new URL(asked.get('redirect_uri')!)
      back.search = new URLSearchParams({ code: 'c', state: asked.get('state')!, client_id: 'oaiapp_1' }).toString()
      ;(globalThis as any).nonce = asked.get('nonce')
      setTimeout(() => void fetch(back), 300)
    }
  })
  await button('Continue with ChatGPT').click()
  nonce = await app.evaluate(async () => {
    while (!(globalThis as any).nonce) await new Promise((r) => setTimeout(r, 20))
    return (globalThis as any).nonce as string
  })
  const box = page.getByLabel('What are you studying?')
  const add = (name: string, buffer: Buffer) => page.locator('input[type=file]').setInputFiles({ name, mimeType: 'application/pdf', buffer })
  const line = (n: number): Placed[] => [[`Page ${n} explains one idea in ordinary words.`, 50, 700], ['Then y = x', 50, 680], ['2', 107, 685, 8]]
  const long = (n: number): Placed[] => Array.from({ length: 45 }, (_, i) => [`Page ${n}, line ${i}. ${'These are ordinary words. '.repeat(4)}`, 20, 770 - i * 16, 9])

  await add('locked.pdf', makePdf([line(1)], { locked: true }))
  await page.getByText('locked with a password').waitFor()
  await add('broken.pdf', Buffer.from('not a pdf'))
  await page.getByText('couldn’t read this file as a PDF').waitFor()
  await shot('pdf-broken')
  await page.locator('form').evaluate((form) => {
    const folder = new File([], 'folder')
    folder.arrayBuffer = () => Promise.reject(new Error('Is a directory'))
    const drop = new DragEvent('drop', { bubbles: true, cancelable: true })
    Object.defineProperty(drop, 'dataTransfer', { value: { types: ['Files'], files: [folder] } })
    form.dispatchEvent(drop)
  })
  await page.getByText('couldn’t read this file as a PDF').waitFor()
  await button('Add a PDF').waitFor()
  await add('scan.pdf', makePdf([[], []]))
  await page.getByText('These pages are pictures').waitFor()
  assert.ok(await button('Start studying').isDisabled(), 'nothing to study yet')
  await button('Remove').click()

  await box.fill('My own words.')
  await add('Calculus chapter 4 – techniques of integration, revised.pdf', makePdf([line(1), [], line(3), line(4)]))
  await page.getByText('Left out page 2').waitFor()
  assert.match(await box.inputValue(), /^My own words\.\n\nPage 1 explains one idea in ordinary words\.\s+Then y = x\^2\n\nPage 3[^]*Page 4/)
  await shot('pdf')
  await page.getByLabel('First page').fill('3')
  await page.getByLabel('Last page').fill('3')
  await page.getByLabel('Last page').press('Enter')
  await page.getByText('Left out page 2').waitFor({ state: 'hidden' })
  assert.equal(await box.inputValue(), 'My own words.\n\nPage 3 explains one idea in ordinary words.\nThen y = x^2')
  await button('Remove').click()
  assert.equal(await box.inputValue(), 'My own words.')

  // Dropped on the page, and too long to use whole.
  await box.fill('')
  const book = await page.evaluateHandle((base64) => {
    const data = new DataTransfer()
    data.items.add(new File([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))], 'textbook.pdf', { type: 'application/pdf' }))
    return data
  }, makePdf(Array.from({ length: 60 }, (_, i) => long(i + 1))).toString('base64'))
  await page.locator('form').dispatchEvent('dragover', { dataTransfer: book })
  await page.locator('form').dispatchEvent('drop', { dataTransfer: book })
  await page.getByText('are as much as fits').waitFor()
  const last = Number(await page.getByLabel('Last page').inputValue())
  assert.ok(last > 1 && last < 40 && (await box.inputValue()).length <= 30_000, `stopped at page ${last}`)
  assert.ok(page.workers().length > 0, 'the PDF is read outside the window’s own thread')
  await shot('pdf-long')
  await button('Remove').click()

  await box.fill(NOTES)
  assert.ok(!readFileSync(join(data, 'account'), 'latin1').includes('student@example.com'), 'the saved login is encrypted')
  await shot('home')
  await button('Start studying').click()

  const answer = () => page.getByLabel(/Your answer/)
  const why = () => page.getByLabel('How did you get there?')
  await answer().fill('x sin x + cos x + C')
  await why().fill("u = x, because it's written first")
  await page.waitForTimeout(600)
  await shot('question')
  app.process().kill('SIGKILL')
  await app.waitForEvent('close')

  await launch()
  await button('Integration by parts').click()
  await answer().waitFor()
  assert.equal(await answer().inputValue(), 'x sin x + cos x + C')
  assert.equal(await why().inputValue(), "u = x, because it's written first")

  down = true
  await button('Check my answer').click()
  await page.getByRole('alert').waitFor()
  await shot('chatgpt-down')
  down = false
  await button('Try again').click()

  await page.getByLabel('Your reply').fill('Still x, it was the first letter')
  assert.equal(await page.locator('mark').innerText(), "it's written first")
  await shot('follow-up')
  await button('Reply').click()
  await page.getByText('Right answer, but this reason won’t always work.').waitFor()
  await page.getByRole('status').waitFor()
  if (process.env.SHOTS) await page.waitForTimeout(600)
  if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, 'between.png') })

  await button('Try one myself').waitFor()
  await page.getByText('Your notes look wrong here.').waitFor()
  await shot('lesson')

  slow = true
  const lessonDoubt = page.locator('article .doubt')
  await lessonDoubt.getByRole('button', { name: 'This looks wrong' }).click()
  await button('Checking this again…').waitFor()
  assert.equal(await button('This looks wrong').count(), 1, 'only the one pressed says it is checking')
  slow = false
  await lessonDoubt.getByText('found nothing wrong').waitFor()
  await shot('held-up')
  down = true
  await page.locator('.feedback .doubt').getByRole('button', { name: 'This looks wrong' }).click()
  await page.getByRole('alert').waitFor()
  down = false
  await button('Try again').click()
  await page.locator('.feedback .doubt').getByText('found nothing wrong').waitFor()

  await button('Teach it another way').click()
  await page.getByText('Guess first.').waitFor()
  assert.ok(await page.getByRole('slider').isDisabled(), 'nothing moves before the guess')
  assert.equal(await page.getByText('Take one area away').count(), 0, 'the explanation waits')
  await shot('picture')
  await page.getByText('The length of the curve').click()
  await button('That’s my guess').click()
  await page.getByText('Now drag the handle and find out.').waitFor()
  for (let i = 0; i < 160; i++) await page.keyboard.press('ArrowRight')
  await page.getByText('That’s not what happens.').waitFor()
  await page.getByText('Take one area away').waitFor()
  assert.match(await page.locator('.measured').innerText(), /1\.3\s[^]*0\.733[^]*0\.52/, 'measured at a = 1.3')
  await shot('picture-moved')
  slow = true
  doubted = 'Take one area away'
  await button('This looks wrong').click()
  await page.getByText('We took the last lesson back.').waitFor()
  await page.getByRole('status').last().waitFor()
  if (process.env.SHOTS) await page.waitForTimeout(600)
  if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, 'taken-back-between.png') })
  slow = false
  await button('Try one myself').waitFor()
  assert.match(await page.locator('.caution').first().innerText(), /We said\s+Take one area away/)
  await shot('lesson-taken-back')
  flawed = false
  await button('Try one myself').click()
  await button('Give me a hint').waitFor()
  await answer().fill('x cos x')
  await why().fill('x gets simpler')
  await button('Give me a hint').click()
  await page.getByText('Which factor gets simpler').waitFor()
  await shot('hint')
  assert.equal(await page.locator('.feedback').count(), 0, 'a lesson came between, so there is no answer to doubt')
  await answer().fill('x sin x + cos x')
  for (let i = 0; i < 4 && !(await button('Done').isVisible()); i++) {
    await button('Check my answer').click()
    // The old question stays up for a moment, but only a new one is empty.
    await page.waitForFunction(() => document.querySelector('.shown') ?? document.querySelector<HTMLInputElement>('input.sheet')?.value === '')
    await page.locator('.feedback').waitFor()
    if (await button('Done').isVisible()) break
    if (i === 0) await shot('next-question')
    await answer().fill('x sin x + cos x + C')
    await why().fill('x gets simpler')
  }
  await button('Done').waitFor()
  assert.match(await page.locator('.shown').innerText(), /Choosing u and dv/)
  await shot('finish')

  await button('See your evidence').click()
  await page.getByRole('heading', { name: 'Choosing u and dv' }).waitFor()
  await page.getByText('You’ve shown you understand this.').waitFor()
  assert.equal(await page.locator('.missing').count(), 0)
  const moments = await page.locator('.moment').allInnerTexts()
  assert.match(moments[0], /it's written first[^]*Still x[^]*this reason won’t always work[^]*before any teaching/)
  assert.match(moments[1], /Right, with a hint|Not quite/)
  assert.match(moments.at(-1)!, /your reasoning holds up/)
  const place = (n: number) => page.locator('.moment').nth(n).evaluate((e) => parseFloat(getComputedStyle(e, '::after').left))
  assert.ok((await place(moments.length - 1)) > (await place(0)) + 100, 'the line moves right as Novyte gets surer')
  await shot('evidence', 1500)
  await button('What helps you learn').click()
  await page.getByText('It’s too early to say.').waitFor()
  await page.getByText('Counts every calculus course').waitFor()
  await shot('methods')
  await button('Home').click()

  await button('1 of 1 idea shown').waitFor()
  await canDrag('.home')
  await shot('home-again')
  // A student can move on before a transition ends. Skipping it must not be an error.
  await page.evaluate(() => {
    const start = document.startViewTransition.bind(document)
    document.startViewTransition = (update) => {
      const skipped = start(update)
      start(() => {}).ready.catch(() => {})
      document.startViewTransition = start
      return skipped
    }
  })
  await button('1 of 1 idea shown').click()
  await button('Home').click()
  await button('1 of 1 idea shown').waitFor()
  // The next day, as far as the saved history can tell.
  assert.equal(await page.locator('.due').count(), 0)
  await app.close()
  const db = new DatabaseSync(join(data, 'novyte.db'))
  db.exec("UPDATE events SET data = json_set(data, '$.at', json_extract(data, '$.at') - 90000000); UPDATE courses SET seen_at = seen_at - 90000000")
  db.close()
  await launch()
  await page.getByRole('heading', { name: 'Do you still know this?' }).waitFor()
  await canDrag('.home')
  assert.ok(await button('Start studying').evaluate((e) => e.getBoundingClientRect().bottom <= innerHeight), 'the main button stays in sight')
  await shot('due')
  await button('Quick check').click()
  await page.getByText('Do you still remember this?').waitFor()

  // Misread, twice, until the student says so.
  flawed = true
  await answer().fill('x sin x + cos x + C')
  await why().fill("u = x, it's written first but really because it shrinks")
  await button('Check my answer').click()
  await page.getByLabel('Your reply').fill('Still x, it shrinks to 1')
  await button('Reply').click()
  await button('Try one myself').waitFor()
  await shot('misread')
  await button('That’s not what I meant').click()
  const meant = page.getByLabel('What you meant')
  assert.ok(await meant.evaluate((e) => e === document.activeElement))
  await button('Never mind').click()
  assert.ok(await button('That’s not what I meant').evaluate((e) => e === document.activeElement), 'the keyboard stays where it was')
  await button('That’s not what I meant').click()
  await meant.fill('The order doesn’t matter. I pick x because x gets simpler when you differentiate it, whatever comes first.')
  await shot('rephrase')
  down = true
  await button('Read it again').click()
  await page.getByRole('alert').waitFor()
  assert.equal(await button('Try again').count(), 0, 'one button to send it, not two')
  assert.ok(await page.getByRole('alert').evaluate((e) => !!e.closest('.feedback')), 'beside the box, not under the lesson')
  assert.match(await meant.inputValue(), /whatever comes first/)
  await shot('rephrase-down')
  down = false
  flawed = false
  slow = true
  await button('Read it again').click()
  await button('Reading it again…').waitFor()
  await page.getByText('now it’s clear what you meant').waitFor()
  slow = false
  await answer().waitFor()
  assert.equal(await button('That’s not what I meant').count(), 0, 'once per answer')
  await page.getByText('doesn’t count as proof').waitFor()
  await shot('rephrased')

  await answer().fill('x sin x + cos x + C')
  await why().fill('x gets simpler')
  await button('Check my answer').click()
  await page.getByText('That’s everything that was due.').waitFor()
  await shot('reviewed')
  doubted = 'from memory'
  await button('This looks wrong').click()
  await page.getByText('We took that question back.').waitFor()
  await answer().waitFor()
  await shot('answer-taken-back')
  await answer().fill('x sin x + cos x + C')
  await why().fill('x gets simpler')
  await button('Check my answer').click()
  await page.getByText('That’s everything that was due.').waitFor()
  await button('Done').click()
  await button('1 of 1 idea shown').waitFor()
  assert.equal(await page.locator('.due').count(), 0, 'nothing left to check')

  await button('Settings').click()
  await page.getByLabel('Larger').check()
  await page.waitForFunction(() => Math.abs(outerWidth / innerWidth - 1.3) < 0.02)
  await shot('settings-larger')
  await page.getByLabel('Normal').check()
  await page.getByLabel('Less motion').check()
  assert.equal(await page.locator('html').getAttribute('data-still'), '')
  await shot('settings')

  await app.evaluate(({ dialog, shell }, filePath) => {
    dialog.showSaveDialog = (async () => ({ canceled: false, filePath })) as unknown as typeof dialog.showSaveDialog
    shell.openExternal = async (href: string) => void ((globalThis as any).opened = href)
  }, join(data, 'copy.json'))
  await button('Manage usage').click()
  await button('Save a copy').click()
  await page.getByText('Saved.').waitFor()
  assert.equal(await app.evaluate(() => (globalThis as any).opened), 'https://chatgpt.com/settings/usage')
  const copy = readFileSync(join(data, 'copy.json'), 'utf8')
  assert.equal(JSON.parse(copy).courses[0].notes, NOTES)
  assert.doesNotMatch(copy, /student@example\.com|access_token|accessToken/)

  await button('Delete everything…').click()
  await button('Keep it').click()
  await button('Delete everything…').click()
  await shot('delete')
  await button('Delete everything').click()
  await button('Continue with ChatGPT').waitFor()
  await page.getByText('OpenAI couldn’t be reached to confirm it').waitFor()
  assert.equal(await button('Settings').count(), 0, 'nothing left to manage')
  assert.ok(!existsSync(join(data, 'account')), 'the login is gone')
  assert.deepEqual(problems, [])
})
