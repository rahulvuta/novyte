import assert from 'node:assert/strict'
import { test } from 'node:test'
import { decide, type Course } from '../src/core/decide.ts'
import { readConcept, type Answered, type Event, type FollowedUp, type Taught } from '../src/core/evidence.ts'
import { methodClaim, outcomes, tally, type Concept } from '../src/core/methods.ts'

const MIN = 60_000
const DAY = 86_400_000
const concept = (id: string, more: Partial<Concept> = {}): Concept => ({ id, subject: 'calculus', importance: 1, needs: [], visual: true, ...more })
const course: Course = { concepts: [concept('a')] }

type Part = Partial<Answered> | Partial<FollowedUp> | Partial<Taught> | Event
/** Builds a history one minute apart, starting with a 35-minute session. */
function history(...parts: Part[]): Event[] {
  let at = 0
  let item = 0
  return [{ type: 'sessionStarted', at, minutes: 35 }, ...parts.map((part): Event => {
    at = part.at ?? at + MIN
    const type = part.type ?? 'answered'
    if (type === 'answered') item++
    const defaults = {
      answered: { itemId: `q${item}`, question: 'check', format: 'typed', answer: 'right', reasoning: 'sound', sure: true, hints: 0 },
      followedUp: { itemId: `q${item}`, reasoning: 'sound', sure: true },
      taught: { method: 'workedExample', situation: 'newIdea' },
      chose: {},
      withdrawn: {},
      sessionStarted: {},
      resumed: {},
    }[type]
    return { conceptId: 'a', ...defaults, ...part, type, at } as Event
  })]
}
const next = (events: Event[], c = course, now = events.at(-1)!.at + 1) => decide(c, events, now)
const status = (events: Event[]) => readConcept(events, 'a').status
const percent = (events: Event[]) => Math.round(readConcept(events, 'a').chance * 100)

const probe = { question: 'probe' } as const
const wrong = { answer: 'wrong', reasoning: 'unclear' } as const
const transfer = { question: 'transfer' } as const
const taught = (method: Taught['method'] = 'workedExample', situation: Taught['situation'] = 'newIdea') => ({ type: 'taught', method, situation }) as const

test('the worked trace in the plan: 40, 27, 33, 43, 77, then 96% and verified', () => {
  const parts: Part[] = [{ ...probe, reasoning: 'flawed' }, { type: 'followedUp', reasoning: 'flawed' }, taught('repair', 'misconception'), { hints: 1 }, {}, transfer]
  assert.deepEqual([0, 2, 3, 4, 5, 6].map((n) => percent(history(...parts.slice(0, n)))), [40, 27, 33, 43, 77, 96])
  assert.equal(status(history(...parts.slice(0, 5))), 'learning')
  assert.equal(status(history(...parts)), 'verified')
})

test('the same right answer leads to different steps depending on the reasoning', () => {
  const sound = next(history(probe))
  const doubtful = next(history({ ...probe, reasoning: 'flawed' }))
  const flawed = next(history({ ...probe, reasoning: 'flawed' }, { type: 'followedUp', reasoning: 'flawed' }))
  assert.deepEqual([sound.move, sound.reason], ['ask', 'tryNewSetting'])
  assert.deepEqual([doubtful.move, doubtful.reason], ['followUp', 'unclearAnswer'])
  assert.deepEqual([flawed.move, flawed.reason], ['teach', 'misconception'])
})

test('a false alarm cleared by the follow-up costs the student nothing', () => {
  const cleared = history({ ...probe, reasoning: 'flawed' }, { type: 'followedUp', reasoning: 'sound' })
  assert.equal(percent(cleared), percent(history(probe)))
  assert.equal(percent(history({ ...probe, reasoning: 'flawed' })), 40)
  const rephrased = history({ ...probe, reasoning: 'flawed' }, { type: 'followedUp', reasoning: 'flawed' }, { type: 'followedUp', reasoning: 'sound', rephrased: true })
  assert.equal(next(rephrased).reason, 'moreProof', 'no lesson on a mistake they never made')
})

test('rewording after seeing the answer lifts a mistake, but is never proof', () => {
  const reworded: Part = { type: 'followedUp', reasoning: 'sound', rephrased: true }
  assert.deepEqual([percent(history({ ...transfer, reasoning: 'flawed' }, reworded)), percent(history(transfer))], [50, 82])
  const often = history(...Array.from({ length: 12 }, () => [{ ...transfer, reasoning: 'flawed' } as Part, reworded]).flat())
  const { oneAlone, soundReasoning, newSetting } = readConcept(often, 'a').proof
  assert.deepEqual([status(often), oneAlone, soundReasoning, newSetting], ['learning', false, false, false])
  const slip = history({ ...wrong, reasoning: 'flawed' }, reworded)
  assert.deepEqual([next(slip).move, next(slip).reason], ['ask', 'slip'])
  const misread = history({ ...wrong, reasoning: 'flawed' }, { ...reworded, answer: 'right' } as Part)
  assert.deepEqual([readConcept(misread, 'a').attempts[0].answer, next(misread).reason], ['right', 'moreProof'])
})

test('a low-confidence reading asks again, once, instead of correcting', () => {
  assert.equal(next(history({ ...wrong, reasoning: 'flawed', sure: false })).move, 'followUp')
  assert.equal(next(history({ reasoning: 'unclear' }, { type: 'followedUp', reasoning: 'unclear', sure: false })).move, 'ask')
})

test('one right answer, hinted answers, or repeating one question never verify', () => {
  assert.equal(status(history(transfer)), 'learning')
  assert.equal(status(history(...Array(12).fill({ ...transfer, hints: 1 }))), 'learning')
  assert.equal(status(history(...Array(5).fill({ ...transfer, itemId: 'same' }))), 'learning')
  assert.equal(status(history({}, {}, {}, {})), 'learning', 'no transfer question')
  assert.equal(status(history({ reasoning: 'notAsked' }, {}, { ...transfer, reasoning: 'notAsked' })), 'verified')
  assert.equal(status(history(...Array(4).fill({ ...transfer, reasoning: 'notAsked' }))), 'learning', 'reasoning never seen')
})

test('teaching never lifts an estimate above where everyone starts', () => {
  for (const before of [[], [probe], [wrong], [wrong, wrong, wrong], [{}, transfer]] as Part[][]) {
    const [was, now] = [percent(history(...before)), percent(history(...before, taught(), taught()))]
    assert.ok(now <= Math.max(was, 40), `${was}% became ${now}%`)
  }
})

test('two failures after one method switch to another', () => {
  const first = next(history({ ...probe, ...wrong }))
  assert.deepEqual([first.move, first.move === 'teach' && first.method], ['teach', 'workedExample'])
  const second = next(history({ ...probe, ...wrong }, taught('visual'), wrong, taught('visual'), wrong))
  assert.equal(second.reason, 'switchMethod')
  assert.ok(second.move === 'teach' && second.method !== 'visual')
})

test('"teach me another way" never repeats the last method, and visuals need a concept that suits them', () => {
  const again = next(history(probe, taught('workedExample'), { type: 'chose', choice: 'anotherWay' } as Part))
  assert.ok(again.move === 'teach' && again.method === 'visual')
  const plain = next(history(probe, taught('workedExample'), { type: 'chose', choice: 'anotherWay' } as Part), { concepts: [concept('a', { visual: false })] })
  assert.ok(plain.move === 'teach' && plain.method === 'explanation')
})

test('after three failures: go back to a prerequisite, or offer to stop', () => {
  const stuck = [{ ...probe, ...wrong }, taught(), wrong, taught(), wrong, taught('visual'), wrong]
  assert.equal(next(history(...stuck)).move, 'offerSetAside')
  const chain: Course = { concepts: [concept('a', { needs: ['basics'] }), concept('basics')] }
  const back = next(history(...stuck), chain)
  assert.deepEqual([back.conceptId, back.reason], ['basics', 'prerequisite'])
  assert.equal(next(history(...stuck, { type: 'chose', choice: 'keepGoing' } as Part)).move, 'teach')
  assert.equal(next(history(...stuck, { type: 'chose', choice: 'setAside' } as Part)).move, 'finish')
})

test('a slip gets another try; repeated slips get the steps', () => {
  const slip = { answer: 'wrong', reasoning: 'sound' } as const
  assert.equal(next(history(probe, slip)).reason, 'slip')
  const twice = next(history(probe, slip, slip))
  assert.deepEqual([twice.reason, twice.move === 'teach' && twice.situation], ['repeatedSlip', 'slip'])
})

test('a slip on a review reopens the idea instead of asking the same review forever', () => {
  const learned = history({}, transfer)
  const at = learned.at(-1)!.at + DAY
  const slip: Answered = { ...(learned[1] as Answered), itemId: 'later', question: 'recall', answer: 'wrong', at: at + 1 }
  const once: Event[] = [...learned, { type: 'sessionStarted', at, minutes: 35 }, slip]
  assert.deepEqual([status(once), next(once).reason], ['learning', 'slip'])
  assert.equal(status([...once, { ...slip, itemId: 'fixed', question: 'check', answer: 'right', at: at + 2 }]), 'verified')
  const twice: Event[] = [...once, { ...slip, itemId: 'again', question: 'check', at: at + 2 }]
  assert.equal(next(twice).reason, 'repeatedSlip')
  assert.equal(status([...twice, { ...slip, itemId: 'fixed', question: 'check', answer: 'right', at: at + 3 }]), 'learning')
})

test('a mistaken idea that survives its repair lesson gets different teaching, not the same lesson again', () => {
  const miss = { answer: 'wrong', reasoning: 'flawed' } as const
  const first = history({ ...probe, ...miss }, taught('repair', 'misconception'), miss)
  const second = next(first)
  assert.ok(second.move === 'teach' && second.method !== 'repair')
  const third = next(history({ ...probe, ...miss }, taught('repair', 'misconception'), miss, taught(second.method, 'misconception'), miss))
  assert.ok(third.move === 'teach' && !['repair', second.method].includes(third.method))
  assert.equal(third.reason, 'switchMethod')
})

test('asking for another way always works, even mid follow-up or once verified', () => {
  const another = { type: 'chose', choice: 'anotherWay' } as Part
  for (const before of [[{ ...probe, reasoning: 'flawed' }], [{}, transfer]] as Part[][]) {
    assert.equal(next(history(...before, another)).reason, 'askedForAnotherWay')
  }
})

test('slipping again and again ends in an offer to stop, not an endless loop', () => {
  const slip = { answer: 'wrong', reasoning: 'sound' } as const
  const events = history(probe, slip, slip, taught('workedExample', 'slip'), slip, taught('workedExample', 'slip'), slip)
  assert.equal(next(events).move, 'offerSetAside')
})

test('earlier reviews do not use up the closing recall', () => {
  const reviews = ['r1', 'r2', 'r3'].map((conceptId) => ({ conceptId, question: 'recall' }) as const)
  const events = history(...reviews, { ...probe, ...wrong }, taught(), {})
  const c: Course = { concepts: [concept('a'), ...reviews.map((r) => concept(r.conceptId))] }
  const closing = decide(c, events, 31 * MIN)
  assert.deepEqual([closing.reason, closing.conceptId], ['closing', 'a'])
})

test('prerequisites come first, then importance', () => {
  const c: Course = { concepts: [concept('hard', { needs: ['base'], importance: 9 }), concept('base'), concept('big', { importance: 5 })] }
  assert.equal(next(history(), c).conceptId, 'big')
  const cycle: Course = { concepts: [concept('x', { needs: ['y'] }), concept('y', { needs: ['x'] })] }
  assert.equal(next(history(), cycle).move, 'ask')
})

test('a review comes back a day later, a pass keeps it, and a miss reopens it', () => {
  const learned = history({}, transfer)
  const due = readConcept(learned, 'a').dueAt!
  assert.equal(due - learned.at(-1)!.at, DAY)
  const tomorrow: Event[] = [...learned, { type: 'sessionStarted', at: due, minutes: 35 }]
  assert.equal(next(tomorrow).reason, 'reviewDue')
  const recall = (answer: 'right' | 'wrong') => [...tomorrow, { ...(learned[1] as Answered), itemId: 'later', question: 'recall', answer, reasoning: answer === 'right' ? 'sound' : 'unclear', at: due + 1 } as Answered]
  assert.equal(status(recall('right')), 'retained')
  assert.equal(readConcept(recall('right'), 'a').dueAt! - due - 1, 3 * DAY)
  assert.equal(status(recall('wrong')), 'learning')
  assert.equal(next(recall('wrong')).move, 'teach')
})

test('reviews are pulled in before a test', () => {
  const learned = history({}, transfer)
  const last = learned.at(-1)!.at
  assert.equal(readConcept(learned, 'a', last + 1.9 * DAY).dueAt, last + 0.9 * DAY)
  assert.equal(readConcept(learned, 'a', last + 0.5 * DAY).dueAt, last + (20 / 24) * DAY)
})

test('reviews take at most a fifth of a session while there is new material', () => {
  const old = ['r1', 'r2', 'r3', 'r4', 'r5'].map((id) => concept(id))
  const events: Event[] = old.flatMap(({ id }) => history({ conceptId: id }, { ...transfer, conceptId: id }))
  const at = 5 * DAY
  events.push({ type: 'sessionStarted', at, minutes: 35 })
  const reviewed = (c: Course) => {
    const log = [...events]
    for (let i = 1; ; i++) {
      const d = decide(c, log, at + i)
      if (d.move !== 'ask' || d.question !== 'recall') return i - 1
      log.push({ ...(events[1] as Answered), conceptId: d.conceptId!, itemId: `later${i}`, question: 'recall', at: at + i })
    }
  }
  assert.equal(reviewed({ concepts: [...old, concept('new')] }), 3)
  assert.equal(reviewed({ concepts: old }), 5, 'nothing else to do')
})

test('the last five minutes are for recall, then it stops', () => {
  const events = history({ ...probe, ...wrong }, taught(), {})
  const closing = decide(course, events, 31 * MIN)
  assert.deepEqual([closing.move === 'ask' && closing.question, closing.reason], ['recall', 'closing'])
  assert.equal(decide(course, [...events, { ...(events[3] as Answered), itemId: 'z', question: 'recall', at: 32 * MIN }], 33 * MIN).move, 'finish')
  assert.equal(decide(course, events, 35 * MIN).move, 'finish')
})

test('a failing method loses its place, and results in another subject count for less', () => {
  const concepts = [concept('a'), concept('b'), concept('psych', { subject: 'psychology' })]
  const failed = (id: string) => [{ ...taught(), conceptId: id }, { ...wrong, conceptId: id }]
  const method = (id: string) => {
    const d = next(history(...failed('b'), { ...probe, ...wrong, conceptId: id }), { concepts })
    return d.move === 'teach' ? d.considered.find((e) => e.method === 'workedExample')!.chance.toFixed(3) : ''
  }
  assert.equal(method('a'), '0.480')
  assert.equal(method('psych'), '0.533')

  const elsewhere = outcomes(history(...failed('b')), concepts)
  const fresh = (subject: string) => {
    const d = next(history({ ...probe, ...wrong }), { concepts: [concept('a', { subject })], elsewhere })
    return d.move === 'teach' ? d.considered.find((e) => e.method === 'workedExample')!.chance.toFixed(3) : ''
  }
  assert.deepEqual([fresh('calculus'), fresh('psychology')], ['0.480', '0.533'], 'the same from another course')
})

test('nothing is claimed about how a student learns until the evidence is there', () => {
  const results = (method: Taught['method'], passes: number, fails: number) =>
    [...Array(passes).fill({}), ...Array(fails).fill(wrong)].flatMap((answer) => [taught(method), answer])
  const claim = (...parts: Part[]) => methodClaim(outcomes(history(...parts), course.concepts), 'calculus', 'newIdea')
  assert.equal(claim(...results('visual', 9, 0)), null, 'nothing to compare with')
  assert.equal(claim(...results('visual', 4, 0), ...results('explanation', 0, 9)), null, 'four tries')
  assert.equal(claim(...results('visual', 3, 2), ...results('explanation', 2, 3)), null, 'too close')
  assert.deepEqual(claim(...results('visual', 5, 0), ...results('explanation', 1, 4))?.better, 'visual')
})

test('the evidence says which proof is missing, and how sure each answer left us', () => {
  const read = (...parts: Part[]) => readConcept(history(...parts), 'a')
  const none = { oneAlone: false, twoAlone: false, soundReasoning: false, newSetting: false, steady: false }
  assert.deepEqual(read().proof, none)
  assert.deepEqual(read({ hints: 1 }, { hints: 1 }).proof, none, 'help is not proof')
  assert.deepEqual(read(probe).proof, { ...none, oneAlone: true, soundReasoning: true })
  assert.deepEqual(read(probe, {}).proof, { ...none, oneAlone: true, twoAlone: true, soundReasoning: true, steady: true })
  assert.deepEqual(read(probe, transfer).proof, { oneAlone: true, twoAlone: true, soundReasoning: true, newSetting: true, steady: true })
  assert.deepEqual(read(probe, transfer, wrong).proof, { ...none, steady: true }, 'a mistake starts the count again')
  const told = read({ ...probe, reasoning: 'flawed' }, { type: 'followedUp', reasoning: 'flawed' }, taught('repair', 'misconception'), { hints: 1 }, {}, transfer)
  assert.deepEqual(told.attempts.map((a) => Math.round(a.chance * 100)), [27, 43, 77, 96])
})

test('results of teaching count only the first answer that settles it', () => {
  const events = history(wrong, taught('workedExample'), { hints: 1 }, {}, wrong, taught('visual'), wrong, taught('explanation'))
  assert.deepEqual(tally(outcomes(events, course.concepts)), [
    { method: 'workedExample', tries: 1, passed: 1 },
    { method: 'visual', tries: 1, passed: 0 },
    { method: 'explanation', tries: 0, passed: 0 },
  ])
})

test('a review asks only what is due, repairs what was forgotten, and starts nothing new', () => {
  const c: Course = { concepts: [concept('a'), concept('b'), concept('new', { importance: 5 })] }
  const learned = [...history({}, transfer), ...history({ conceptId: 'b' }, { ...transfer, conceptId: 'b' }).slice(1)]
  const at = 5 * DAY
  const log: Event[] = [...learned, { type: 'sessionStarted', at, minutes: 15, review: true }]
  const answered = (conceptId: string, itemId: string, more: Partial<Answered> = {}): Event => ({ ...(learned[1] as Answered), conceptId, itemId, question: 'recall', at: at + log.length, ...more })
  const step = () => {
    const d = next(log, c)
    return [d.reason, d.conceptId]
  }
  assert.deepEqual(step(), ['reviewDue', 'a'])
  log.push(answered('a', 'r1', wrong))
  assert.deepEqual(step(), ['notYet', 'a'])
  log.push({ type: 'taught', at: at + 5, conceptId: 'a', method: 'workedExample', situation: 'newIdea' }, answered('a', 'r2'))
  assert.deepEqual(step(), ['tryNewSetting', 'a'])
  log.push(answered('a', 'r3', { question: 'transfer' }))
  assert.deepEqual(step(), ['reviewDue', 'b'])
  log.push(answered('b', 'r4'))
  assert.deepEqual(step(), ['reviewed', undefined], '"new" is left for a normal session')
  assert.equal(next([...log, { type: 'sessionStarted', at: at + 100, minutes: 35 }], c).conceptId, 'new')
})

test('a review returns to a forgotten idea after a detour through an earlier one', () => {
  const c: Course = { concepts: [concept('basics'), concept('a', { needs: ['basics'] })] }
  const at = 5 * DAY
  const old = history({}, transfer)
  const miss = (i: number): Event => ({ ...(old[1] as Answered), ...wrong, itemId: `m${i}`, question: 'recall', at: at + i })
  const basics = (i: number, question: Answered['question']): Event => ({ ...(old[1] as Answered), conceptId: 'basics', itemId: `b${i}`, question, at: at + 10 + i })
  const log: Event[] = [...old, { type: 'sessionStarted', at, minutes: 15, review: true }, miss(1), miss(2), miss(3)]
  assert.deepEqual([next(log, c).reason, next(log, c).conceptId], ['prerequisite', 'basics'])
  log.push(basics(1, 'probe'), basics(2, 'transfer'))
  assert.equal(next(log, c).conceptId, 'a')
})

test('an answer to a question we took back counts for nothing, anywhere', () => {
  const missed = history({}, taught(), { ...wrong, itemId: 'bad' })
  const back: Event[] = [...missed, { type: 'withdrawn', at: 4 * MIN, conceptId: 'a', itemId: 'bad' }]
  assert.deepEqual([next(missed).move, next(back).reason], ['teach', 'justTaught'])
  assert.deepEqual([outcomes(missed, course.concepts).length, outcomes(back, course.concepts).length], [1, 0])
  assert.equal(percent(back), percent(missed.slice(0, -1)))

  const learned = history({}, transfer)
  const due = readConcept(learned, 'a').dueAt!
  const forgot: Event[] = [...learned, { type: 'sessionStarted', at: due, minutes: 15, review: true }, { ...(learned[1] as Answered), ...wrong, itemId: 'bad', question: 'recall', at: due + 1 }]
  const restored: Event[] = [...forgot, { type: 'withdrawn', at: due + 2, conceptId: 'a', itemId: 'bad' }]
  assert.deepEqual([status(forgot), status(restored), next(restored).reason], ['learning', 'verified', 'reviewDue'])
  const again: Event = { ...(learned[1] as Answered), itemId: 'good', question: 'recall', at: due + 3 }
  assert.equal(status([...restored, again]), 'retained', 'the new question still counts as a later day')
})

test('taking back a lesson changes nothing about what the student showed or asked for', () => {
  const asked = history({ ...probe, ...wrong }, taught(), { type: 'chose', at: 3 * MIN, conceptId: 'a', choice: 'anotherWay' })
  const back: Event[] = [...asked, { type: 'withdrawn', at: 5 * MIN, conceptId: 'a', wrong: [{ text: 'x', problem: 'y' }] }]
  assert.deepEqual(next(back, course, 6 * MIN), next(asked, course, 6 * MIN))
})
