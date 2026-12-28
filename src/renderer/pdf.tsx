// Opens a PDF inside the locked-down window and puts its words in the notes box. Nothing leaves the computer here.
import { useEffect, useRef, useState } from 'react'
import type { PDFDocumentLoadingTask, PDFDocumentProxy } from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { MAX_NOTES, MAX_PAGES, readPages, swapText, type Pages, type Run } from '../core/pdf-text.ts'

const MAX_BYTES = 100 * 1024 * 1024
/** A broken or hostile file can keep the reader busy forever. */
const PATIENCE = 30_000

type Open = { name: string; count: number; from: number; to: number; asked: number; unreadable: number[]; text: string }

const PROBLEMS = {
  locked: 'This PDF is locked with a password. Save a copy without one, then add that.',
  big: 'This PDF is over 100 MB. Save just the pages you need as a new PDF.',
  broken: 'We couldn’t read this file as a PDF. Try another copy, or paste the text instead.',
}

export function usePdf(notes: string, setNotes: (change: (notes: string) => string) => void) {
  const [open, setOpen] = useState<Open>()
  const [problem, setProblem] = useState<keyof typeof PROBLEMS>()
  const [reading, setReading] = useState(false)
  const file = useRef<{ task: PDFDocumentLoadingTask; document?: PDFDocumentProxy }>(undefined)

  /** What the last read put in the notes box. */
  const added = useRef('')
  const turn = useRef(0)

  const close = () => {
    turn.current++
    void file.current?.task.destroy()
    file.current = undefined
  }
  useEffect(() => close, [])

  /** Runs one read. Its result is dropped if a newer read began, or the file was removed, in the meantime. */
  async function read(name: string, task: PDFDocumentLoadingTask, choose: (count: number) => [from: number, to: number]) {
    const mine = ++turn.current
    setReading(true)
    setProblem(undefined)
    let timer = 0
    try {
      const late = new Promise<never>((_, reject) => (timer = window.setTimeout(() => reject(new Error('Too slow')), PATIENCE)))
      const work = async (): Promise<Omit<Open, 'name'>> => {
        const document = await task.promise
        const [from, asked] = choose(document.numPages)
        const room = MAX_NOTES - swapText(notes, added.current, '').length - 2
        const pages: Pages = await readPages(async (n) => {
          const page = await document.getPage(n)
          const { items } = await page.getTextContent()
          page.cleanup()
          return items.filter((item): item is typeof item & Run => 'str' in item)
        }, from, asked, room)
        return { ...pages, count: document.numPages, from, asked }
      }
      const pages = await Promise.race([work(), late])
      if (turn.current !== mine) return
      replace(pages.text)
      setOpen({ name, ...pages })
    } catch (error) {
      if (turn.current !== mine) return
      close()
      setReading(false)
      setOpen(undefined)
      setProblem((error as Error).name === 'PasswordException' ? 'locked' : 'broken')
    } finally {
      window.clearTimeout(timer)
      if (turn.current === mine) setReading(false)
    }
  }

  function replace(text: string) {
    const old = added.current
    added.current = text
    setNotes((now) => swapText(now, old, text))
  }

  async function add(chosen: File) {
    close()
    setProblem(undefined)
    const refuse = (why: keyof typeof PROBLEMS) => (setReading(false), setOpen(undefined), setProblem(why))
    if (chosen.size > MAX_BYTES) return refuse('big')
    const mine = turn.current
    setReading(true)
    // A dropped folder looks like a file until it is read.
    const data = await chosen.arrayBuffer().catch(() => undefined)
    const pdfjs = await import('pdfjs-dist')
    if (turn.current !== mine) return
    if (!data) return refuse('broken')
    pdfjs.GlobalWorkerOptions.workerSrc = workerUrl
    // Only the words are wanted, so its fonts and pictures are never loaded.
    // shortcut: Chinese, Japanese and Korean PDFs that don't include their own fonts come out unreadable. Ship pdf.js's character maps if students need them.
    const task = pdfjs.getDocument({ data, disableFontFace: true, useWasm: false, verbosity: pdfjs.VerbosityLevel.ERRORS })
    file.current = { task }
    await read(chosen.name, task, (count) => [1, Math.min(count, MAX_PAGES)])
  }

  return {
    open,
    reading,
    problem: problem && PROBLEMS[problem],
    add,
    choose: (from: number, to: number) => {
      if (open && file.current && (from !== open.from || to !== open.to)) void read(open.name, file.current.task, () => [from, to])
    },
    remove: () => {
      close()
      replace('')
      setOpen(undefined)
      setReading(false)
    },
  }
}

const list = (pages: number[]) => new Intl.ListFormat('en').format(pages.length > 6 ? [...pages.slice(0, 5).map(String), `${pages.length - 5} more`] : pages.map(String))

export function PdfBar({ pdf, busy }: { pdf: ReturnType<typeof usePdf>; busy: boolean }) {
  const { open, reading, problem } = pdf
  const input = useRef<HTMLInputElement>(null)
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  useEffect(() => {
    setFrom(String(open?.from ?? ''))
    setTo(String(open?.to ?? ''))
  }, [open])

  function apply() {
    if (!open) return
    const first = Math.min(Math.max(Math.round(Number(from)) || open.from, 1), open.count)
    const last = Math.min(Math.max(Math.round(Number(to)) || open.to, first), open.count, first + MAX_PAGES - 1)
    setFrom(String(first))
    setTo(String(last))
    pdf.choose(first, last)
  }
  const page = (label: string, value: string, set: (value: string) => void) => (
    <input
      aria-label={label}
      inputMode="numeric"
      value={value}
      size={Math.max(value.length, 2)}
      disabled={busy}
      onChange={(event) => set(event.target.value.replace(/\D/g, ''))}
      onFocus={(event) => event.target.select()}
      onKeyDown={(event) => {
        if (event.key !== 'Enter') return
        event.preventDefault()
        event.currentTarget.blur()
      }}
    />
  )

  const { unreadable = [] } = open ?? {}
  const said = open && [
    !open.text && 'These pages are pictures, so there are no words to read. Try other pages, or paste the text instead.',
    open.text && unreadable.length > 0 && `Left out ${unreadable.length > 1 ? 'pages' : 'page'} ${list(unreadable)}: no words we can read there.`,
    open.to < open.asked && `Pages ${open.from} to ${open.to} are as much as fits. Pick the ones you’re studying.`,
    open.to === open.asked && open.asked - open.from + 1 === MAX_PAGES && open.count > MAX_PAGES && `You can use ${MAX_PAGES} pages at a time.`,
    /[=∫√∑^]/.test(open.text) && 'Check the formulas above. PDFs often lose fraction lines and roots.',
  ].filter(Boolean)

  return (
    <div className="pdf" aria-busy={reading}>
      <input ref={input} type="file" accept="application/pdf,.pdf" hidden onChange={(event) => {
        const chosen = event.target.files?.[0]
        event.target.value = ''
        if (chosen) void pdf.add(chosen)
      }} />
      {open ? (
        <p>
          <b title={open.name}>{open.name}</b>
          {open.count > 1 && (
            <span onBlur={(event) => !event.currentTarget.contains(event.relatedTarget) && apply()}>
              Pages {page('First page', from, setFrom)} to {page('Last page', to, setTo)} of {open.count}
            </span>
          )}
          <button type="button" className="link" onClick={pdf.remove} disabled={busy}>
            Remove
          </button>
        </p>
      ) : (
        <button type="button" className="link" onClick={() => input.current?.click()} disabled={busy || reading}>
          {reading ? 'Opening your PDF…' : 'Add a PDF'}
        </button>
      )}
      <div role="status">
        {problem && <p className="wrong">{problem}</p>}
        {said?.map((line) => <p key={line as string}>{line}</p>)}
      </div>
    </div>
  )
}
