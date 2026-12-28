import type { Problem } from './app.tsx'

const SAYS: Record<string, string> = {
  limit: "You’ve reached your ChatGPT plan’s limit for now. Your work is saved, so you can pick this up later.",
  reconnect: 'ChatGPT signed you out. Sign in again and you will be right back here.',
  not_eligible: "This ChatGPT account can’t be used with apps like Novyte.",
  plan_not_allowed: 'Novyte needs permission to use your ChatGPT plan. Sign in again and allow it.',
  denied: 'Sign-in was cancelled.',
  timeout: "Sign-in didn’t finish. Try again.",
  unavailable: "Couldn’t reach ChatGPT. Your work is saved.",
  bad_output: "What ChatGPT wrote didn’t pass our checks, so we threw it away. This doesn’t count against you.",
  unsupported: "ChatGPT couldn’t handle that request. Your work is saved.",
  invalid: "Sign-in couldn’t be confirmed. Try again.",
}

export function Notice({ problem, retry, reconnect }: { problem?: Problem; retry?: () => void; reconnect?: () => void }) {
  if (!problem) return null
  const signIn = ['reconnect', 'plan_not_allowed', 'not_eligible'].includes(problem.kind) ? reconnect : undefined
  return (
    <div className="notice" role="alert">
      <p>{SAYS[problem.kind] ?? problem.message}</p>
      {problem.kind === 'limit' && (
        <button type="button" onClick={() => void window.novyte('usage')}>
          Manage usage
        </button>
      )}
      {problem.kind !== 'demo' && (signIn ?? retry) && (
        <button type="button" onClick={signIn ?? retry}>
          {signIn ? 'Sign in again' : 'Try again'}
        </button>
      )}
    </div>
  )
}
