import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { isSolid, START_CHANCE, VERIFIED_CHANCE, type Situation, type Taught } from '../core/evidence.ts'
import { CLAIM_TRIES } from '../core/methods.ts'
import type { Evidence as EvidenceData, Shown } from '../main/evidence.ts'
import type { Problem } from './main.tsx'
import { Maths } from './maths.tsx'
import { Notice } from './notice.tsx'
import { STATUS, verdict, Yours } from './workspace.tsx'

type Idea = EvidenceData['ideas'][number]
const METHODS = 'methods'

export function Evidence({ evidence, busy, problem, study, leave }: { evidence: EvidenceData; busy: boolean; problem?: Problem; study: () => void; leave: () => void }) {
  const [open, setOpen] = useState(evidence.ideas[0].id)
  const idea = evidence.ideas.find((i) => i.id === open)
  const tab = (id: string, name: string, small?: string) => (
    <li key={id}>
      <button type="button" aria-current={open === id || undefined} onClick={() => setOpen(id)}>
        <span>{name}</span>
        {small && <small>{small}</small>}
      </button>
    </li>
  )
  return (
    <>
      <header>
        <button type="button" className="link" onClick={leave} disabled={busy}>
          Home
        </button>
        <p className="course">{evidence.title}</p>
      </header>
      <main className="evidence">
        <nav aria-label="Your evidence">
          <ul>
            {evidence.ideas.map((i) => tab(i.id, i.name, STATUS[i.status]))}
            {tab(METHODS, 'What helps you learn')}
          </ul>
          <button type="button" className="primary" onClick={study} disabled={busy}>
            Keep studying
          </button>
          <Notice problem={problem} />
        </nav>
        <section key={open}>{idea ? <Proof idea={idea} /> : <Methods evidence={evidence} />}</section>
      </main>
    </>
  )
}

function Heading({ children }: { children: string }) {
  const ref = useRef<HTMLHeadingElement>(null)
  useEffect(() => ref.current?.focus(), [])
  return (
    <h1 ref={ref} tabIndex={-1}>
      {children}
    </h1>
  )
}

const day = new Intl.DateTimeFormat(undefined, { month: 'long', day: 'numeric' })

function standing({ status, dueAt, answers }: Idea): string {
  if (status === 'new') return 'You haven’t started this one.'
  if (status === 'learning') return answers.length ? 'Not certain yet.' : 'You’ve been taught this, but haven’t tried it yet.'
  const next = dueAt! <= Date.now() ? 'It’s time to check again.' : `Novyte will check again on ${day.format(dueAt)}.`
  return `${status === 'retained' ? 'You still knew this on a later day.' : 'You’ve shown you understand this.'} ${next}`
}

const NEEDED = {
  oneAlone: 'A right answer without help',
  twoAlone: 'A second right answer without help',
  soundReasoning: 'A reason that holds up',
  newSetting: 'A right answer in a new setting',
}

/** The student's answers in order. The line beside each runs further right the stronger the evidence was after it. */
function Proof({ idea }: { idea: Idea }) {
  const { answers, proof } = idea
  const missing = (Object.keys(NEEDED) as (keyof typeof NEEDED)[]).filter((need) => !proof[need])
  const last = answers.at(-1)?.chance ?? START_CHANCE
  return (
    <>
      <Heading>{idea.name}</Heading>
      <p className="standing">{standing(idea)}</p>
      <ol className="trail" style={{ '--strong': VERIFIED_CHANCE } as CSSProperties}>
        <li className="ends" aria-hidden="true">
          <span>Weak</span>
          <span>Strong</span>
        </li>
        {answers.map((answer, i) => (
          <li key={answer.id} style={{ '--at': answer.chance } as CSSProperties}>
            <Bend from={answers[i - 1]?.chance ?? START_CHANCE} to={answer.chance} start={i === 0} />
            <Answer answer={answer} />
          </li>
        ))}
        {!Object.values(proof).every(Boolean) && (
          <li style={{ '--at': Math.max(last, VERIFIED_CHANCE) } as CSSProperties} className="missing">
            <Bend from={last} to={Math.max(last, VERIFIED_CHANCE)} start={!answers.length} />
            <div className="moment">
              <div className="needed">
                <h2>Still needed</h2>
                <ul>{missing.length ? missing.map((need) => <li key={need}>{NEEDED[need]}</li>) : <li>Another right answer, to settle the doubt</li>}</ul>
              </div>
            </div>
          </li>
        )}
      </ol>
      <details>
        <summary>How Novyte decides</summary>
        <p>
          The line shows how strong the evidence is. A right answer without help moves it most, and one in a new setting or on a later day counts extra. An answer with hints counts for little. Being taught never counts as knowing, and a mistake starts the “still needed” list again. How far each answer moves the line is our own judgment, not a
          measurement of you.
        </p>
      </details>
    </>
  )
}

/** Stretched to the space the line can move in, so both ends always meet their answers. */
const Bend = ({ from, to, start }: { from: number; to: number; start: boolean }) => (
  <div className={`bend ${start ? 'start' : ''}`} style={{ '--from': from } as CSSProperties} aria-hidden="true">
    <svg viewBox="0 0 100 100" preserveAspectRatio="none">
      <path d={`M${from * 100} 0C${from * 100} 60 ${to * 100} 40 ${to * 100} 100`} />
    </svg>
    {start && <span>Everyone starts here</span>}
  </div>
)

function counted(a: Shown): string {
  if (a.waiting) return 'Not counted yet. Novyte wants to ask you more about it.'
  if (a.answer === 'blank') return 'You said you didn’t know yet.'
  if (!a.sure) return 'It’s hard to tell what you meant, so this counts for little.'
  if (a.rephrased && a.answer === 'right' && a.reasoning === 'sound') return 'Right, once you put your reasoning another way. That counts for less.'
  if (a.answer === 'right' && a.hints && a.reasoning !== 'flawed') return `Right, with ${a.hints === 1 ? 'a hint' : `${a.hints} hints`}. That counts for less.`
  return verdict(a)
}

const AFTER: Record<Taught['method'], string> = {
  workedExample: 'after a worked example',
  visual: 'after a picture you could move',
  explanation: 'after an explanation',
  repair: 'after looking at the idea in the way',
}

function Answer({ answer: a }: { answer: Shown }) {
  const flawed = a.reasoning === 'flawed' && !a.waiting
  const when = [day.format(a.at), a.later && 'on a later day', a.question === 'probe' && 'before any teaching', a.question === 'transfer' && 'in a new setting', a.taught && AFTER[a.taught]]
  return (
    <div className={`moment ${flawed ? 'off' : isSolid(a) ? 'solid' : ''}`}>
      <p className="asked">
        <Maths>{a.text}</Maths>
      </p>
      {a.yours.answer.trim() && (
        <blockquote className="sheet yours">
          <p>
            <Yours text={a.yours.answer} words={a.words} flawed={flawed} />
          </p>
          {a.yours.why && (
            <p>
              <Yours text={a.yours.why} words={a.words} flawed={flawed} />
            </p>
          )}
        </blockquote>
      )}
      <p>
        <strong>{counted(a)}</strong>
        <small>{when.filter(Boolean).join(', ')}</small>
      </p>
    </div>
  )
}

const WAYS = { workedExample: 'Worked examples', visual: 'Pictures you can move', explanation: 'Explanations' }
const WHEN: Record<Situation, string> = { newIdea: 'When an idea is new', misconception: 'When a wrong idea is in the way', slip: 'When you slip on the steps' }

function Methods({ evidence: { methods, claims, subject } }: { evidence: EvidenceData }) {
  return (
    <>
      <Heading>What helps you learn</Heading>
      {claims.length ? (
        claims.map(({ situation, better, than }) => (
          <p key={situation} className="standing">
            {WHEN[situation]}, {WAYS[better].toLowerCase()} have helped you more than {than.map((m) => WAYS[m].toLowerCase()).join(' or ')}.
          </p>
        ))
      ) : (
        <p className="standing">It’s too early to say. Novyte won’t compare two ways of teaching until you’ve had each at least {CLAIM_TRIES} times in the same kind of situation.</p>
      )}
      <ul className="ways">
        {methods.map(({ method, tries, passed }) => (
          <li key={method}>
            <h2>{WAYS[method]}</h2>
            {tries > 0 && (
              <p className="tries" aria-hidden="true">
                {Array.from({ length: tries }, (_, i) => (
                  <i key={i} className={i < passed ? 'passed' : ''} />
                ))}
              </p>
            )}
            <p>{tries ? `Right on your own afterwards: ${passed} of ${tries}` : 'No results yet'}</p>
          </li>
        ))}
      </ul>
      <p className="fine">Counts every {subject} course you’ve studied. Results from other subjects count half when Novyte picks how to teach you.</p>
    </>
  )
}
