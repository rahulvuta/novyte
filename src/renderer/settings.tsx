import { useRef, useState } from 'react'

const system = matchMedia('(prefers-reduced-motion: reduce)')
const SIZES = { Normal: 1, Large: 1.15, Larger: 1.3 }
const saved = () => ({ size: Number(localStorage.getItem('size') ?? 1), still: localStorage.getItem('still') === 'yes' })

export function applyPrefs() {
  const { size, still } = saved()
  document.documentElement.toggleAttribute('data-still', still || system.matches)
  void window.novyte('zoom', size)
}
system.addEventListener('change', applyPrefs)

export function Settings({ account, erase, disabled }: { account?: { email: string | null; signOut: () => void }; erase: () => void; disabled?: boolean }) {
  const panel = useRef<HTMLDialogElement>(null)
  const [prefs, setPrefs] = useState(saved)
  const [asking, setAsking] = useState(false)
  const [kept, setKept] = useState('')
  const change = (name: 'size' | 'still', value: string) => {
    localStorage.setItem(name, value)
    applyPrefs()
    setPrefs(saved)
  }
  async function save() {
    const reply = await window.novyte('save')
    setKept(!reply.ok ? 'That file couldn’t be saved. Try another folder.' : reply.value ? 'Saved.' : '')
  }
  return (
    <>
      <button type="button" className="link settings-link" onClick={() => panel.current!.showModal()} disabled={disabled}>
        Settings
      </button>
      <dialog
        ref={panel}
        className="settings"
        aria-labelledby="settings"
        onClose={() => (setAsking(false), setKept(''))}
        onClick={(event) => event.target === event.currentTarget && panel.current!.close()}
      >
        <div>
          <header>
            <h1 id="settings">Settings</h1>
            <button type="button" className="link" onClick={() => panel.current!.close()}>
              Close
            </button>
          </header>
          {account && (
            <section>
              <h2>ChatGPT</h2>
              <p>{account.email ? `Signed in as ${account.email}.` : 'Signed in.'} Lessons use your ChatGPT plan.</p>
              <div className="actions">
                <button type="button" onClick={() => void window.novyte('usage')}>
                  Manage usage
                </button>
                <button type="button" onClick={account.signOut}>
                  Sign out
                </button>
              </div>
            </section>
          )}
          <section>
            <h2>Reading</h2>
            <fieldset className="times">
              <legend>Text size</legend>
              {Object.entries(SIZES).map(([name, size]) => (
                <label key={name}>
                  <input type="radio" name="size" checked={prefs.size === size} onChange={() => change('size', String(size))} />
                  <span>{name}</span>
                </label>
              ))}
            </fieldset>
            <label className="check">
              <input type="checkbox" checked={prefs.still || system.matches} disabled={system.matches} onChange={(e) => change('still', e.target.checked ? 'yes' : 'no')} />
              <span>
                Less motion
                {system.matches && <small>Your computer already asks for this.</small>}
              </span>
            </label>
          </section>
          <section>
            <h2>Your data</h2>
            <p>Your notes, answers and progress are kept on this computer. What a lesson needs is sent to OpenAI to write and check it. Nothing is sent to us.</p>
            {asking ? (
              <div className="caution" role="alert">
                <p>This deletes every course and answer on this computer and signs you out. You can’t undo it.</p>
                <div className="actions">
                  <button type="button" className="danger" onClick={() => (panel.current!.close(), erase())}>
                    Delete everything
                  </button>
                  <button type="button" onClick={() => setAsking(false)} autoFocus>
                    Keep it
                  </button>
                </div>
              </div>
            ) : (
              <div className="actions">
                <button type="button" onClick={save}>
                  Save a copy
                </button>
                <button type="button" onClick={() => setAsking(true)}>
                  Delete everything…
                </button>
              </div>
            )}
            <p role="status">{kept}</p>
          </section>
        </div>
      </dialog>
    </>
  )
}
