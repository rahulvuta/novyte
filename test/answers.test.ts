import assert from 'node:assert/strict'
import { test } from 'node:test'
import { sameMaths, toLatex } from '../src/core/answers.ts'

const key = 'x*e^x - e^x + C'

test('accepts the same answer written the way students write it', () => {
  for (const written of ['x e^x − e^x + C', 'xe^x - e^x + c', 'e^x(x - 1) + C', '(x-1)e^x', '= e^x (x-1) + C', '$xe^x-e^x+C$', 'x e^x - e^x + 5']) {
    assert.equal(sameMaths(written, key), 'same', written)
  }
  assert.equal(sameMaths('xlnx - x + C', 'x*ln(x) - x + C'), 'same')
  assert.equal(sameMaths('x sin x + cos x + C', 'x*sin(x) + cos(x) + C'), 'same')
  assert.equal(sameMaths('1/2 x² ln x − x²/4 + C', '(x^2/2)*ln(x) - x^2/4 + C'), 'same')
  assert.equal(sameMaths('u = x', 'x'), 'same')
  assert.equal(sameMaths('-1/2 cos 2x', '-cos(2x)/2'), 'same')
  assert.equal(sameMaths('0.5', '1/2'), 'same')
})

test('catches a wrong answer', () => {
  assert.equal(sameMaths('x e^x + e^x + C', key), 'different')
  assert.equal(sameMaths('x cos x - sin x + C', '-x*cos(x) + sin(x) + C'), 'different')
  assert.equal(sameMaths('e - 1', '1'), 'different')
  assert.equal(sameMaths('x + 2', 'x + 1'), 'different', 'only +C forgives a constant')
})

test('ambiguous typing is accepted when it can be right and never marked wrong', () => {
  assert.equal(sameMaths('1/2x', 'x/2'), 'same')
  assert.equal(sameMaths('1/2x', '1/(2*x)'), 'unknown')
  assert.equal(sameMaths('e^2x', 'e^(2*x)'), 'unknown')
})

test('shows an answer key as maths', () => {
  assert.equal(toLatex('x*e^(2*x)/2 + C')?.replace(/\s/g, ''), '\\frac{x\\,{e}^{2\\,x}}{2}+C')
  assert.equal(toLatex('because it is easy'), undefined)
})

test('words, half-finished maths and unsafe input are never marked wrong', () => {
  for (const typed of ['because x is easy to differentiate', 'i dont know', '', 'x +', 'x = y = 2', 'u = x and dv = e^x', 'import("fs")', 'sin^2(x)', 'x;x', 'log x', 'x'.repeat(500)]) {
    assert.equal(sameMaths(typed, key), 'unknown', typed)
  }
})
