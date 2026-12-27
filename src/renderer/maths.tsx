import katex from 'katex'
import { useEffect, useRef } from 'react'

/** Text where $...$ is maths. KaTeX builds the nodes itself, so nothing ChatGPT writes is ever run as HTML. */
export function Maths({ children }: { children: string }) {
  return children.split(/(\$[^\s$](?:[^$]*[^\s$])?\$)/).map((part, i) => (i % 2 ? <Formula key={i} tex={part.slice(1, -1)} /> : part))
}

function Formula({ tex }: { tex: string }) {
  const ref = useRef<HTMLSpanElement>(null)
  useEffect(() => katex.render(tex, ref.current!, { throwOnError: false, trust: false, displayMode: false }), [tex])
  return <span ref={ref} />
}

// ChatGPT often returns curly quotes for ones typed straight. Same length, so positions still match.
const plain = (text: string) => text.toLowerCase().replace(/[‘’]/g, "'").replace(/[“”]/g, '"')

/** The student's own words, with the phrase that mattered marked. */
export function Marked({ text, words, flawed }: { text: string; words: string; flawed?: boolean }) {
  const at = words ? plain(text).indexOf(plain(words)) : -1
  if (at < 0) return text
  return (
    <>
      {text.slice(0, at)}
      <mark className={flawed ? 'flawed' : undefined}>{text.slice(at, at + words.length)}</mark>
      {text.slice(at + words.length)}
    </>
  )
}
