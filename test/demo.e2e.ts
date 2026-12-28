// Follows a student through the built browser demo. Run: npm run test:demo
import assert from 'node:assert/strict'
import test from 'node:test'
import { chromium } from 'playwright'
import { preview } from 'vite'

test('follow Ben to the end, then switch to Ana', async (t) => {
  const site = await preview({ configFile: 'vite.demo.config.ts', logLevel: 'error', preview: { port: 0 } })
  const browser = await chromium.launch({ channel: 'chrome' })
  t.after(async () => (await browser.close(), await site.close()))
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
  page.setDefaultTimeout(10_000)
  const problems: string[] = []
  page.on('pageerror', (error) => problems.push(String(error)))
  page.on('request', (request) => new URL(request.url()).hostname !== 'localhost' && problems.push(request.url()))
  const press = (name: string | RegExp) => page.getByRole('button', { name }).click()

  await page.goto(site.resolvedUrls!.local[0])
  await press(/Follow Ben/)
  await page.locator('mark', { hasText: 'Negative means it’s something bad' }).waitFor()
  await press(/Whether it’s nice or nasty/)
  await press('Reply')
  await page.getByText('Right answer, but this reason won’t always work.').waitFor()
  await press('Try one myself')
  await page.getByRole('heading', { name: /A dog barks/ }).waitFor()
  assert.equal(await page.evaluate(() => scrollY), 0, 'a new step starts at its top')
  await press('I don’t know yet')
  await page.getByText('This demo only has replies for the answers it offers.').waitFor()
  await press('Check my answer')
  await page.getByRole('heading', { name: /greenhouse/ }).waitFor()
  await press('Check my answer')
  await page.getByText('What you showed on your own').waitFor()
  await press('See your evidence')
  await page.getByText('You’ve shown you understand this.').waitFor()
  await press('Follow Ana instead')
  await page.getByRole('heading', { name: /laboratory technician/ }).waitFor()
  await page.getByRole('heading', { name: 'Right, and your reasoning holds up.' }).waitFor()
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  assert.deepEqual(problems, [], 'no errors, and nothing is sent anywhere')
})
