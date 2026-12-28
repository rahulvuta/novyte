import assert from 'node:assert/strict'
import { test } from 'node:test'
import { quoteIsReal, rule, type Verdict } from '../src/core/facts.ts'

const notes = 'Negative reinforcement removes something un-\npleasant, so the behavior “happens more”.\nPunishment makes a behavior happen less.'
const real = 'Punishment makes a behavior happen less.'
const claim = (quote: string | null) => [{ id: 'a', text: 'x', quote }]
const verdict = (v: Partial<Verdict> = {}): Verdict => ({ id: 'a', verdict: 'supported', quoteSaysThis: null, correction: null, ...v })
const outcome = (quote: string | null, verdicts: Verdict[]) => {
  const [r] = rule(claim(quote), verdicts, notes)
  return [r.show, r.reason]
}

test('only a claim that was checked and supported is shown', () => {
  assert.deepEqual(outcome(null, [verdict()]), [true, 'checked'])
  assert.deepEqual(outcome(real, [verdict({ quoteSaysThis: true })]), [true, 'checked'])
  assert.deepEqual(outcome(null, [verdict({ verdict: 'unsure' })]), [false, 'unsure'])
  assert.deepEqual(outcome(null, []), [false, 'not_checked'])
  assert.deepEqual(outcome(null, [verdict({ id: 'other' })]), [false, 'not_checked'])
})

test('an invented quote is blocked even when ChatGPT supports the claim', () => {
  assert.deepEqual(outcome('Skinner proved this in 1938', [verdict({ quoteSaysThis: true })]), [false, 'invented_quote'])
  assert.deepEqual(outcome('behavior', [verdict({ quoteSaysThis: true })]), [false, 'invented_quote'])
})

test('one contradiction outweighs any number of supporting verdicts', () => {
  assert.deepEqual(outcome(null, [verdict(), verdict({ verdict: 'contradicted' })]), [false, 'contradicted'])
})

test('the notes are blamed only when they really say the wrong thing', () => {
  assert.deepEqual(outcome(real, [verdict({ verdict: 'contradicted', quoteSaysThis: true })]), [false, 'notes_look_wrong'])
  assert.deepEqual(outcome(real, [verdict({ verdict: 'contradicted', quoteSaysThis: false })]), [false, 'contradicted'])
  assert.deepEqual(outcome(real, [verdict({ quoteSaysThis: false })]), [false, 'quote_mismatch'])
  assert.deepEqual(outcome('Skinner proved this in 1938', [verdict({ verdict: 'contradicted', quoteSaysThis: true })]), [false, 'contradicted'], 'a wrong claim is wrong first, whatever it quotes')
})

test('quotes match across PDF line breaks and curly quotes', () => {
  assert.equal(quoteIsReal('removes something unpleasant, so the behavior "happens more"', notes), true)
})

test('a quote may join sentences from different places, but every one must be there', () => {
  assert.equal(quoteIsReal('Punishment makes a behavior happen less.\nNegative reinforcement removes something unpleasant, so the behavior "happens more".', notes), true)
  assert.equal(quoteIsReal('Punishment makes a behavior happen less. Skinner proved this in 1938.', notes), false)
  assert.equal(quoteIsReal('Punishment removes something unpleasant.', notes), false, 'words from two sentences are not a sentence')
})
