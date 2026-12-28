// Decides which AI-written claims a student may see. No AI calls here: ChatGPT gives verdicts, this code decides.

export type Claim = { id: string; text: string; /** Exact words from the student's notes, or null for background knowledge. */ quote: string | null }
export type Verdict = {
  id: string
  verdict: 'supported' | 'contradicted' | 'unsure'
  /** Whether the quoted words actually say this. Null when there is no quote. */
  quoteSaysThis: boolean | null
  correction: string | null
}
export type Ruling = {
  id: string
  show: boolean
  reason: 'checked' | 'invented_quote' | 'quote_mismatch' | 'contradicted' | 'unsure' | 'not_checked' | 'notes_look_wrong'
  correction: string | null
}

const MIN_QUOTE = 12

export function rule(claims: Claim[], verdicts: Verdict[], notes: string): Ruling[] {
  return claims.map(({ id, quote }) => {
    const real = quote !== null && quoteIsReal(quote, notes)
    const mine = verdicts.filter((v) => v.id === id)
    const against = mine.find((v) => v.verdict === 'contradicted')
    if (against) return { id, show: false, reason: real && against.quoteSaysThis ? 'notes_look_wrong' : 'contradicted', correction: against.correction }
    if (mine.length === 0) return { id, show: false, reason: 'not_checked', correction: null }
    if (mine.some((v) => v.verdict === 'unsure')) return { id, show: false, reason: 'unsure', correction: null }
    // From here on the claim itself is supported, and only where it came from is in doubt.
    if (quote !== null && !real) return { id, show: false, reason: 'invented_quote', correction: null }
    if (quote !== null && mine.some((v) => !v.quoteSaysThis)) return { id, show: false, reason: 'quote_mismatch', correction: null }
    return { id, show: true, reason: 'checked', correction: null }
  })
}

/** Every sentence must be there word for word, but they may come from different places: ChatGPT often joins two. */
export function quoteIsReal(quote: string, notes: string): boolean {
  return normalize(quote).length >= MIN_QUOTE && (saidIn(quote, notes) || quote.trim().split(/(?<=[.!?])\s+/).every((sentence) => saidIn(sentence, notes)))
}

/** Whether these exact words appear, however short. */
export function saidIn(words: string, text: string): boolean {
  const wanted = normalize(words)
  return wanted !== '' && normalize(text).includes(wanted)
}

// PDF text differs from what a person sees: ligatures, curly quotes, words split across lines.
function normalize(text: string): string {
  return text
    .normalize('NFKC')
    .replace(/\u00ad/g, '')
    .replace(/(\p{L})-\s*\n\s*(\p{L})/gu, '$1$2')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[‐‑–—−]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
}
