// Novyte in a browser: the app's own screens and engine, with recorded ChatGPT replies.
import '../renderer/look.ts'
import './demo.css'
import { StrictMode, useState } from 'react'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import type { Bridge } from '../main/bridge.ts'
import type { Action, Screen } from '../main/lesson.ts'
import { App } from '../renderer/app.tsx'
import { openDemo, replay } from './lesson.ts'
import recorded from './recorded.json' with { type: 'json' }

const STUDENTS = ['Ana', 'Ben']
const CODE = 'https://github.com/rahulvuta/novyte'
const visit = () => openDemo(replay(recorded))
let demo = await visit()
const opening = demo.first.step as Extract<NonNullable<Screen['step']>, { kind: 'question' }>

const answers: Partial<Record<string, (...args: never[]) => unknown>> = {
  act: (_course: string, stepId: string, action: Action) => demo.act(stepId, action),
  evidence: () => demo.evidence(),
  draft: () => {},
}
window.novyte = (async (name: string, ...args: never[]) => {
  try {
    if (!answers[name]) throw Object.assign(new Error('That part only works in the app.'), { kind: 'demo' })
    return { ok: true, value: await answers[name](...args) }
  } catch (error) {
    return { ok: false, kind: (error as { kind?: string }).kind ?? 'other', message: (error as Error).message }
  }
}) as Bridge

function Demo() {
  const [following, setFollowing] = useState<{ who: number; first: Screen }>()

  async function follow(who: number) {
    demo = await visit()
    const first = await demo.act(demo.first.step!.id, { type: 'answer', ...opening.samples![who] })
    document.startViewTransition(() => flushSync(() => setFollowing({ who, first })))
    scrollTo(0, 0)
  }

  const other = following && 1 - following.who
  return (
    <>
      {following ? (
        <App key={`${following.who} ${following.first.step!.id}`} first={following.first} leave={() => setFollowing(undefined)} />
      ) : (
        <main className="opening">
          <h1>
            <span>Two students picked the same right answer.</span> <span>Only one of them understands it.</span>
          </h1>
          <section>
            <p className="tutor">{opening.text}</p>
            <p className="picked">{opening.samples![0].answer}</p>
          </section>
          <ul>
            {opening.samples!.map(({ why }, who) => (
              <li key={why}>
                <button type="button" className="sheet" onClick={() => follow(who)}>
                  <small>{STUDENTS[who]}’s reason</small>
                  <span>{why}</span>
                  <b>Follow {STUDENTS[who]}</b>
                </button>
              </li>
            ))}
          </ul>
        </main>
      )}
      <footer className={following ? 'about following' : 'about'}>
        <p>
          <strong>Recorded AI responses, live decision engine.</strong> {following ? '' : 'Ana and Ben are made up. ChatGPT’s words were recorded from GPT-6 Luna. Every decision is made here, by the same code as the Mac app.'}
        </p>
        {other !== undefined && (
          <button type="button" onClick={() => follow(other)}>
            Follow {STUDENTS[other]} instead
          </button>
        )}
        <a href={CODE}>Get the app and the code</a>
      </footer>
    </>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Demo />
  </StrictMode>,
)
