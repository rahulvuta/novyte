import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import type { Args, Bridge, Home as HomeData, Name, Reply } from '../main/bridge.ts'
import type { Action, Screen } from '../main/lesson.ts'
import type { Evidence as EvidenceData } from '../main/evidence.ts'
import { Evidence } from './evidence.tsx'
import { Home, Welcome } from './home.tsx'
import { applyPrefs } from './settings.tsx'
import { Workspace } from './workspace.tsx'

declare global {
  interface Window {
    novyte: Bridge
  }
}
export type Problem = { kind: string; message: string }

/** Moves shared parts between screens instead of cutting, unless the student wants less motion. */
function swap(update: () => void) {
  if (document.documentElement.hasAttribute('data-still')) update()
  // Moving on before a transition ends skips it, which is fine: the screen has already changed.
  else document.startViewTransition(() => flushSync(update)).ready.catch(() => {})
}

/** The browser demo starts in the middle of a lesson, and goes back to its own first page. */
export function App({ first, leave }: { first?: Screen; leave?: () => void }) {
  const [home, setHome] = useState<HomeData>()
  const [screen, setScreen] = useState(first)
  const [evidence, setEvidence] = useState<EvidenceData>()
  const [problem, setProblem] = useState<Problem>()
  const [busy, setBusy] = useState<Name>()
  const working = useRef(false)

  async function call<N extends Name>(name: N, ...args: Args<N>): Promise<Reply<N> | undefined> {
    if (working.current) return undefined
    working.current = true
    setBusy(name)
    setProblem(undefined)
    const reply = await window.novyte(name, ...args)
    working.current = false
    setBusy(undefined)
    if (!reply.ok) setProblem(reply)
    return reply
  }

  async function goHome(name: 'home' | 'signIn' | 'signOut' | 'erase' = 'home') {
    const reply = await call(name)
    if (reply?.ok) swap(() => (setHome(reply.value), setScreen(undefined), setEvidence(undefined)))
  }

  async function showEvidence(courseId: string) {
    const reply = await call('evidence', courseId)
    if (reply?.ok) swap(() => (setEvidence(reply.value), setScreen(undefined)))
  }

  /** Shows a result as soon as it exists, then fetches the next step if it still has to be written. */
  async function study(name: 'create' | 'start' | 'review' | 'next' | 'act', ...args: Args<typeof name>) {
    let reply = await call(name, ...args)
    while (reply?.ok) {
      const { value } = reply
      swap(() => (setScreen(value), setEvidence(undefined)))
      if (value.step) return
      reply = await call('next', value.courseId)
    }
  }

  useEffect(() => (applyPrefs(), first ? undefined : void goHome()), [])

  // The last step may have been read to the end. The next one starts at its top.
  useLayoutEffect(() => void scrollTo(0, 0), [screen?.step?.id, evidence])

  if (screen) {
    return (
      <Workspace
        screen={screen}
        busy={busy}
        problem={problem}
        act={(action: Action) => screen.step && study('act', screen.courseId, screen.step.id, action)}
        draft={(draft) => screen.step && void window.novyte('draft', screen.courseId, screen.step.id, draft)}
        retry={() => study('next', screen.courseId)}
        reconnect={async () => (await call('signIn'))?.ok && study('next', screen.courseId)}
        again={() => study('start', screen.courseId, 35)}
        evidence={() => showEvidence(screen.courseId)}
        leave={leave ?? (() => goHome())}
      />
    )
  }
  if (evidence) {
    return <Evidence evidence={evidence} busy={busy !== undefined} problem={problem} study={() => study('start', evidence.courseId, 35)} leave={leave ?? (() => goHome())} />
  }
  if (!home) return null
  if (!home.signedIn) return <Welcome home={home} erase={() => goHome('erase')} busy={busy === 'signIn'} problem={problem} signIn={() => goHome('signIn')} />
  return (
    <Home
      home={home}
      busy={busy === 'create' || busy === 'start' || busy === 'review' || busy === 'next'}
      problem={problem}
      create={(notes, minutes) => study('create', notes, minutes)}
      open={(courseId) => study('start', courseId, 35)}
      signIn={() => goHome('signIn')}
      review={(courseId) => study('review', courseId)}
      evidence={showEvidence}
      signOut={() => goHome('signOut')}
      erase={() => goHome('erase')}
    />
  )
}
