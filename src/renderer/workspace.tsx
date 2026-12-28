import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import type { Name } from '../main/bridge.ts'
import type { Action, Screen } from '../main/lesson.ts'
import type { Problem } from './app.tsx'
import { Marked, Maths } from './maths.tsx'
import { Notice } from './notice.tsx'
import { Picture } from './picture.tsx'

type Step = NonNullable<Screen['step']>
type Of<K extends Step['kind']> = Extract<Step, { kind: K }>
type Draft = Step['draft']
type About = Extract<Action, { type: 'looksWrong' }>['about']
type Again = About | 'meaning'
type Does = { act: (action: Action) => void; draft: (draft: Draft) => void; busy: boolean; /** What is being looked at again, if that is why we are busy. */ rechecking?: Again }

export function Workspace(props: {
  screen: Screen
  busy?: Name
  problem?: Problem
  act: (action: Action) => void
  draft: (draft: Draft) => void
  retry: () => void
  reconnect: () => void
  again: () => void
  evidence: () => void
  leave: () => void
}) {
  const { screen, problem } = props
  const { step, feedback, withdrawn } = screen
  const [doubted, setDoubted] = useState<Again>()
  const busy = props.busy !== undefined
  const act = (action: Action) => {
    setDoubted(action.type === 'looksWrong' ? action.about : action.type === 'rephrase' ? 'meaning' : undefined)
    props.act(action)
  }
  // A failed rewording is still in its box, with its own button to send it again.
  const retry = step && doubted === 'meaning' ? undefined : () => (step && doubted && doubted !== 'meaning' ? act({ type: 'looksWrong', about: doubted }) : props.retry())
  const notice = <Notice problem={problem} retry={retry} reconnect={props.reconnect} />
  // Next to what the student pressed, so it isn't out of sight below a long lesson.
  const beside = step && feedback && (doubted === 'answer' || doubted === 'meaning')
  const does = { act, draft: props.draft, busy, rechecking: props.busy === 'act' ? doubted : undefined }
  return (
    <>
      <header>
        <button type="button" className="link" onClick={props.leave} disabled={busy}>
          Home
        </button>
        <ol className="path" aria-label="Ideas in this lesson">
          {screen.path.map((idea) => (
            <li key={idea.id} className={`${idea.status} ${idea.current ? 'current' : ''}`} aria-current={idea.current ? 'step' : undefined}>
              <span>{idea.name}</span>
              <small>{idea.current && idea.status === 'new' ? 'First look' : STATUS[idea.status]}</small>
            </li>
          ))}
        </ol>
        {step?.kind !== 'finish' && <p className="time">{screen.minutesLeft} min left</p>}
      </header>
      <main className={`work ${step ? '' : 'between'}`}>
        <section className="step" key={step?.id ?? 'between'}>
          {!step && withdrawn?.about === 'lesson' && <TakenBack said={withdrawn.said} />}
          {step && (
            <>
              <p className="reason">{step.reason}</p>
              {withdrawn?.about === 'lesson' && <TakenBack said={withdrawn.said} />}
              {step.kind === 'question' && <Question step={step} {...does} />}
              {step.kind === 'followUp' && <FollowUp step={step} {...does} />}
              {step.kind === 'lesson' && <Lesson step={step} {...does} />}
              {step.kind === 'stuck' && <Stuck {...does} concept={step.concept} />}
              {step.kind === 'finish' && <Finish step={step} again={props.again} evidence={props.evidence} leave={props.leave} busy={busy} />}
            </>
          )}
          {!beside && notice}
        </section>
        {feedback && (step || withdrawn?.about !== 'lesson') && <Feedback key={feedback.question} feedback={feedback} canDoubt={!!step} notice={beside && notice} {...does} />}
        {withdrawn?.about === 'answer' && (
          <aside className="feedback" aria-live="polite">
            <h2>We took that question back.</h2>
            <p>It didn’t hold up when we checked it again. Your answer to it won’t count for or against you.</p>
          </aside>
        )}
        {!step && !problem && (
          <p className="waiting" role="status">
            Writing and double-checking your next step
          </p>
        )}
      </main>
    </>
  )
}

export const STATUS = { new: 'Not started', learning: 'Working on it', verified: 'Shown', retained: 'Remembered' }

/** Keeps what is typed, and saves it as the student types so that closing the app loses nothing. */
function useDraft(step: Step, save: (draft: Draft) => void) {
  const [draft, setDraft] = useState(step.draft)
  const first = useRef(true)
  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    const timer = setTimeout(() => save(draft), 300)
    return () => clearTimeout(timer)
  }, [draft])
  return [draft, (change: Partial<Draft>) => setDraft((was) => ({ ...was, ...change }))] as const
}

const submitOnCommandEnter = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
  if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) event.currentTarget.form?.requestSubmit()
}

function Question({ step, act, draft: save, busy, rechecking }: Does & { step: Of<'question'> }) {
  const [draft, change] = useDraft(step, save)
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (draft.answer.trim()) act({ type: 'answer', ...draft })
  }
  return (
    <form onSubmit={submit}>
      <h1 id="question">
        <Maths>{step.text}</Maths>
      </h1>
      {step.format === 'choice' ? (
        <fieldset className="choices" disabled={busy} aria-labelledby="question">
          {step.choices.map((choice) => (
            <label key={choice}>
              <input type="radio" name="answer" checked={draft.answer === choice} onChange={() => change({ answer: choice })} />
              <span>
                <Maths>{choice}</Maths>
              </span>
            </label>
          ))}
        </fieldset>
      ) : (
        <label className="field">
          <span>{step.format === 'maths' ? 'Your answer, typed like x^2/2 + C' : 'Your answer, and why'}</span>
          {step.format === 'maths' ? (
            <input className="sheet" value={draft.answer} onChange={(e) => change({ answer: e.target.value })} disabled={busy} autoFocus autoComplete="off" autoCapitalize="off" spellCheck={false} />
          ) : (
            <textarea className="sheet" value={draft.answer} onChange={(e) => change({ answer: e.target.value })} onKeyDown={submitOnCommandEnter} disabled={busy} autoFocus />
          )}
        </label>
      )}
      {step.format !== 'words' && (
        <label className="field">
          <span>How did you get there?</span>
          <textarea className="sheet" rows={2} value={draft.why} onChange={(e) => change({ why: e.target.value })} onKeyDown={submitOnCommandEnter} disabled={busy} />
        </label>
      )}
      {step.hints.length > 0 && (
        <ul className="hints" aria-live="polite">
          {step.hints.map((hint) => (
            <li key={hint}>
              <Maths>{hint}</Maths>
            </li>
          ))}
        </ul>
      )}
      <div className="actions">
        <button className="primary" disabled={busy || !draft.answer.trim()}>
          {busy && !rechecking ? 'Reading your answer…' : 'Check my answer'}
        </button>
        {step.moreHints && (
          <button type="button" onClick={() => act({ type: 'hint' })} disabled={busy}>
            {step.hints.length ? 'Another hint' : 'Give me a hint'}
          </button>
        )}
        <button type="button" onClick={() => act({ type: 'answer', answer: '', why: '' })} disabled={busy}>
          I don’t know yet
        </button>
      </div>
    </form>
  )
}

function FollowUp({ step, act, draft: save, busy }: Does & { step: Of<'followUp'> }) {
  const [draft, change] = useDraft(step, save)
  const { answer, why } = step.yours
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        if (draft.answer.trim()) act({ type: 'more', text: draft.answer })
      }}
    >
      <p className="asked">
        <Maths>{step.question}</Maths>
      </p>
      <blockquote className="sheet yours">
        <p>
          <Yours text={answer} words={step.words} />
        </p>
        {why && (
          <p>
            <Yours text={why} words={step.words} />
          </p>
        )}
      </blockquote>
      <h1 id="question">
        <Maths>{step.ask}</Maths>
      </h1>
      {step.samples && (
        <fieldset className="samples">
          <legend>Pick a reply</legend>
          {step.samples.map((sample) => (
            <button key={sample.answer} type="button" aria-pressed={draft.answer === sample.answer} onClick={() => change(sample)}>
              {sample.answer}
            </button>
          ))}
        </fieldset>
      )}
      <label className="field">
        <span>Your reply</span>
        <textarea className="sheet" value={draft.answer} onChange={(e) => change({ answer: e.target.value })} onKeyDown={submitOnCommandEnter} disabled={busy} autoFocus={!step.samples} />
      </label>
      <div className="actions">
        <button className="primary" disabled={busy || !draft.answer.trim()}>
          {busy ? 'Reading your reply…' : 'Reply'}
        </button>
        <button type="button" onClick={() => act({ type: 'more', text: '' })} disabled={busy}>
          I’m not sure
        </button>
      </div>
    </form>
  )
}

/** A chosen option can hold maths. Everything else is shown exactly as it was typed. */
export const Yours = ({ text, words, flawed }: { text: string; words: string; flawed?: boolean }) =>
  text.includes('$') ? <Maths>{text}</Maths> : <Marked text={text} words={words} flawed={flawed} />

function Lesson({ step, act, busy, rechecking }: Does & { step: Of<'lesson'> }) {
  const { lesson } = step
  const { picture, guess } = lesson
  // With a picture, the explanation waits until the student has guessed and looked.
  const [seen, setSeen] = useState(!picture)
  const parts = (some: typeof lesson.parts) => (
    <div className="parts">
      {some.map((part) => (
        <p key={part.id}>
          <Maths>{part.text}</Maths>
          {part.fromNotes && !lesson.notesOnly && <small>From your notes</small>}
        </p>
      ))}
    </div>
  )
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => heading.current?.focus(), [])
  return (
    <article>
      <h1 ref={heading} tabIndex={-1}>
        <Maths>{lesson.title}</Maths>
      </h1>
      <NotesMistakes mistakes={step.notesMistakes} />
      {lesson.notesOnly && <p className="caution">Our own explanation didn’t pass its fact check, so here are your notes instead.</p>}
      {parts(picture ? lesson.parts.slice(0, 1) : lesson.parts)}
      {picture && guess && <Picture picture={picture} guess={guess} seen={seen} onSeen={() => setSeen(true)} />}
      {picture && seen && parts(lesson.parts.slice(1))}
      {!lesson.notesOnly && (
        <details>
          <summary>What your notes say</summary>
          <p>
            <Maths>{step.notes}</Maths>
          </p>
        </details>
      )}
      <div className="actions">
        <button type="button" className={seen ? 'primary' : ''} onClick={() => act({ type: 'read' })} disabled={busy}>
          Try one myself
        </button>
        <button type="button" onClick={() => act({ type: 'anotherWay' })} disabled={busy}>
          Teach it another way
        </button>
      </div>
      <Doubt about="lesson" heldUp={step.heldUp} act={act} busy={busy} rechecking={rechecking} />
    </article>
  )
}

/** Sits under the student's own words, and lets them carry on writing on the same sheet. */
function Rephrase({ act, busy, rechecking }: Omit<Does, 'draft'>) {
  const [open, setOpen] = useState<boolean>()
  const [text, setText] = useState('')
  if (!open) {
    return (
      <div className="doubt">
        <button type="button" className="link" onClick={() => setOpen(true)} disabled={busy} autoFocus={open === false}>
          That’s not what I meant
        </button>
      </div>
    )
  }
  return (
    <form
      className="meant"
      onSubmit={(event) => {
        event.preventDefault()
        if (text.trim()) act({ type: 'rephrase', text })
      }}
    >
      <textarea className="sheet" aria-label="What you meant" placeholder="Put it another way" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={submitOnCommandEnter} disabled={busy} autoFocus />
      <div className="actions">
        <button className="primary" disabled={busy || !text.trim()}>
          {rechecking === 'meaning' ? 'Reading it again…' : 'Read it again'}
        </button>
        <button type="button" onClick={() => setOpen(false)} disabled={busy}>
          Never mind
        </button>
      </div>
    </form>
  )
}

function Doubt({ about, heldUp, act, busy, rechecking }: Omit<Does, 'draft'> & { about: About; heldUp: boolean }) {
  return (
    <div className="doubt" aria-live="polite">
      {heldUp ? (
        <p>We checked this again and found nothing wrong. ChatGPT can still miss things, so ask your teacher if it doesn’t add up.</p>
      ) : (
        <button type="button" className="link" onClick={() => act({ type: 'looksWrong', about })} disabled={busy}>
          {rechecking === about ? 'Checking this again…' : 'This looks wrong'}
        </button>
      )}
    </div>
  )
}

function TakenBack({ said }: { said: string[] }) {
  return (
    <div className="caution" role="status">
      <strong>We took the last lesson back. Part of it didn’t hold up when we checked it again.</strong>
      <dl>
        <dt>We said</dt>
        {said.map((text) => (
          <dd key={text}>
            <Maths>{text}</Maths>
          </dd>
        ))}
      </dl>
    </div>
  )
}

function NotesMistakes({ mistakes }: { mistakes: Of<'finish'>['notesMistakes'] }) {
  if (!mistakes.length) return null
  return (
    <div className="caution">
      <strong>Your notes look wrong here. Check with your teacher or textbook.</strong>
      {mistakes.map(({ says, correct }) => (
        <dl key={says}>
          <dt>They say</dt>
          <dd><Maths>{says}</Maths></dd>
          {correct && <><dt>It should be</dt><dd><Maths>{correct}</Maths></dd></>}
        </dl>
      ))}
    </div>
  )
}

function Stuck({ concept, act, busy }: Does & { concept: string }) {
  return (
    <>
      <h1>{concept}</h1>
      <div className="actions">
        <button type="button" className="primary" onClick={() => act({ type: 'keepGoing' })} disabled={busy}>
          Keep going
        </button>
        <button type="button" onClick={() => act({ type: 'setAside' })} disabled={busy}>
          Come back another day
        </button>
      </div>
    </>
  )
}

const day = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric' })

function Finish({ step, again, evidence, leave, busy }: { step: Of<'finish'>; again: () => void; evidence: () => void; leave: () => void; busy: boolean }) {
  return (
    <>
      <h1>{step.shown.length ? 'What you showed on your own' : 'A start. Nothing is certain yet.'}</h1>
      {step.shown.length > 0 && (
        <ul className="shown">
          {step.shown.map((idea) => (
            <li key={idea.name}>
              {idea.name}
              <small>Check you still know it on {day.format(idea.reviewAt)}</small>
            </li>
          ))}
        </ul>
      )}
      {step.started.length > 0 && (
        <>
          <h2>Some right answers, not sure yet</h2>
          <ul>{step.started.map((name) => <li key={name}>{name}</li>)}</ul>
        </>
      )}
      {step.notYet.length > 0 && (
        <>
          <h2>Still to work on</h2>
          <ul>{step.notYet.map((name) => <li key={name}>{name}</li>)}</ul>
        </>
      )}
      <NotesMistakes mistakes={step.notesMistakes} />
      <div className="actions">
        <button type="button" className="primary" onClick={leave} disabled={busy}>
          Done
        </button>
        <button type="button" onClick={evidence} disabled={busy}>
          See your evidence
        </button>
        <button type="button" onClick={again} disabled={busy}>
          Study this again
        </button>
      </div>
    </>
  )
}

export function verdict({ answer, reasoning, rephrased }: Pick<NonNullable<Screen['feedback']>, 'answer' | 'reasoning' | 'rephrased'>): string {
  if (answer === 'blank') return 'That’s fine. Now we know where to start.'
  if (answer === 'wrong') return reasoning === 'sound' ? 'Your thinking works. Something small went wrong.' : 'Not quite.'
  if (reasoning === 'flawed') return 'Right answer, but this reason won’t always work.'
  if (reasoning === 'unclear') return 'Right answer. It isn’t clear yet how you got there.'
  if (rephrased) return 'Right, and now it’s clear what you meant.'
  return reasoning === 'sound' ? 'Right, and your reasoning holds up.' : 'Right.'
}

function Feedback({ feedback, canDoubt, notice, ...does }: Omit<Does, 'draft'> & { feedback: NonNullable<Screen['feedback']>; canDoubt: boolean; notice: ReactNode }) {
  const { yours, words, reasoning } = feedback
  const flawed = reasoning === 'flawed'
  return (
    <aside className="feedback" aria-live="polite">
      <h2>{verdict(feedback)}</h2>
      <p className="asked">
        <Maths>{feedback.question}</Maths>
      </p>
      {yours.answer && (
        <blockquote className="sheet yours">
          <p>
            <Yours text={yours.answer} words={words} flawed={flawed} />
          </p>
          {yours.why && (
            <p>
              <Yours text={yours.why} words={words} flawed={flawed} />
            </p>
          )}
        </blockquote>
      )}
      {canDoubt && feedback.canRephrase && <Rephrase {...does} />}
      {notice}
      {feedback.rephrased && reasoning !== 'sound' && <p className="doubt">We read it again with what you added. If that’s still not it, your next answer is another chance.</p>}
      {feedback.rephrased && reasoning === 'sound' && feedback.answer === 'right' && <p className="doubt">You wrote this after seeing the answer, so it clears things up but doesn’t count as proof.</p>}
      {feedback.answer !== 'right' && (
        <p>
          The answer is <Maths>{feedback.rightAnswer}</Maths>
        </p>
      )}
      <p>
        <Maths>{feedback.why}</Maths>
      </p>
      {canDoubt && <Doubt about="answer" heldUp={feedback.heldUp} act={does.act} busy={does.busy} rechecking={does.rechecking} />}
    </aside>
  )
}
