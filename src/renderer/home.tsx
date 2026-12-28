import { useState, type DragEvent } from 'react'
import type { Home as HomeData } from '../main/bridge.ts'
import type { Problem } from './main.tsx'
import { Marked, Maths } from './maths.tsx'
import { Notice } from './notice.tsx'
import { PdfBar, usePdf } from './pdf.tsx'
import { Settings } from './settings.tsx'

export function Welcome({ home, busy, problem, signIn, erase }: { home: HomeData; busy: boolean; problem?: Problem; signIn: () => void; erase: () => void }) {
  return (
    <main className="welcome">
      <section>
        <h1>A right answer isn’t always understanding.</h1>
        <p>Novyte asks how you got there, finds the idea that’s off, and teaches that.</p>
        <button type="button" className="primary" onClick={signIn} disabled={busy}>
          {busy ? 'Finish in your browser…' : 'Continue with ChatGPT'}
        </button>
        <Notice problem={problem} />
        <p className="fine">Uses your ChatGPT plan. Your notes and answers go to OpenAI to write and check your lessons, so leave out names and private details. Your progress stays on this computer.</p>
        {home.unconfirmed && <p className="fine" role="status">You’re signed out here, but OpenAI couldn’t be reached to confirm it. You can also disconnect Novyte in ChatGPT’s settings.</p>}
        {home.courses.length > 0 && <Settings erase={erase} />}
      </section>
      <figure aria-label="An example">
        <p className="tutor">
          <Maths>{'For $\\int x\\,e^x\\,dx$, what should $u$ be?'}</Maths>
        </p>
        <blockquote className="sheet">
          <Marked text="u = x, because it’s written first." words="it’s written first" flawed />
        </blockquote>
        <figcaption className="tutor">
          <Maths>{'Right answer. Would that reason still work for $\\int e^x\\,x\\,dx$?'}</Maths>
        </figcaption>
      </figure>
    </main>
  )
}

const TIMES = [15, 25, 35, 50]

export function Home(props: {
  home: HomeData
  busy: boolean
  problem?: Problem
  create: (notes: string, minutes: number) => void
  open: (courseId: string) => void
  review: (courseId: string) => void
  evidence: (courseId: string) => void
  signIn: () => void
  signOut: () => void
  erase: () => void
}) {
  const { home, busy } = props
  const [notes, setNotes] = useState('')
  const [minutes, setMinutes] = useState(25)
  const pdf = usePdf(notes, setNotes)
  const [over, setOver] = useState(false)
  const carriesFile = (event: DragEvent) => !busy && event.dataTransfer.types.includes('Files')
  return (
    <main className="home">
      {home.due && (
        <section className="due" aria-labelledby="due">
          <h2 id="due">Do you still know {home.due.ideas.length === 1 ? 'this' : 'these'}?</h2>
          <ul>
            {home.due.ideas.map((idea) => (
              <li key={idea}>{idea}</li>
            ))}
          </ul>
          <p>From {home.due.title}</p>
          <button type="button" onClick={() => props.review(home.due!.courseId)} disabled={busy}>
            Quick check
          </button>
          {home.due.more > 0 && <p>{home.due.more === 1 ? 'One more course is' : `${home.due.more} more courses are`} waiting after this.</p>}
        </section>
      )}
      <form
        className={over ? 'over' : undefined}
        onDragOver={(event) => carriesFile(event) && (event.preventDefault(), setOver(true))}
        onDragLeave={(event) => !event.currentTarget.contains(event.relatedTarget as Node | null) && setOver(false)}
        onDrop={(event) => {
          if (!carriesFile(event)) return
          event.preventDefault()
          setOver(false)
          const [file] = event.dataTransfer.files
          if (file) void pdf.add(file)
        }}
        onSubmit={(event) => {
          event.preventDefault()
          props.create(notes, minutes)
        }}
      >
        <h1>
          <label htmlFor="notes">What are you studying?</label>
        </h1>
        <textarea id="notes" className="sheet" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Paste your notes or a section of your textbook, or drop a PDF here." disabled={busy} autoFocus />
        <PdfBar pdf={pdf} busy={busy} />
        <div className="row">
          <fieldset className="times" disabled={busy}>
            <legend>Time you have</legend>
            {TIMES.map((time) => (
              <label key={time}>
                <input type="radio" name="minutes" checked={minutes === time} onChange={() => setMinutes(time)} />
                <span>{time} min</span>
              </label>
            ))}
          </fieldset>
          <button className="primary" disabled={busy || pdf.reading || !notes.trim()}>
            {busy ? 'Reading your notes…' : 'Start studying'}
          </button>
        </div>
        <Notice problem={props.problem} reconnect={props.signIn} />
      </form>
      <aside>
        {home.courses.length > 0 && (
          <nav aria-labelledby="continue">
            <h2 id="continue">Pick up where you left off</h2>
            <ul>
              {home.courses.map((course) => (
                <li key={course.id}>
                  <button type="button" onClick={() => props.open(course.id)} disabled={busy}>
                    {course.title}
                  </button>
                  <button type="button" className="link" onClick={() => props.evidence(course.id)} disabled={busy}>
                    {course.shown} of {course.ideas} {course.ideas === 1 ? 'idea' : 'ideas'} shown
                  </button>
                </li>
              ))}
            </ul>
          </nav>
        )}
        <Settings account={{ email: home.email, signOut: props.signOut }} erase={props.erase} disabled={busy} />
      </aside>
    </main>
  )
}
