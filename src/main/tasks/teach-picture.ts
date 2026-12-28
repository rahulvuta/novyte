import { z } from 'zod'
import { describe, type Picture } from '../../core/pictures.ts'
import type { Ai } from '../ai.ts'
import { checkFacts } from './check-facts.ts'
import { INSTRUCTIONS, isTrue, Part, teach, type Lesson, type Rejected, type TeachRequest } from './teach.ts'
import { solveBlind } from './write-questions.ts'

const Guess = z.object({ question: z.string(), choices: z.array(z.string()), answer: z.string(), why: z.string() })
export type Guess = z.infer<typeof Guess>

const PICTURES = {
  graph: z.object({
    xName: z.string(),
    yName: z.string(),
    xMin: z.number(),
    xMax: z.number(),
    curves: z.array(z.object({ name: z.string(), formula: z.string() })),
    areas: z.array(z.object({ name: z.string(), top: z.string(), bottom: z.string(), from: z.string(), to: z.string() })),
    tangentAt: z.string().nullable(),
    slider: z.object({ name: z.string(), from: z.number(), to: z.number() }),
  }),
  causes: z.object({
    switches: z.array(z.object({ id: z.string(), name: z.string(), off: z.string(), on: z.string() })),
    things: z.array(z.object({ id: z.string(), name: z.string(), up: z.string(), down: z.string() })),
    links: z.array(z.object({ from: z.string(), to: z.string(), effect: z.enum(['raises', 'lowers']) })),
  }),
}
export type PictureKind = keyof typeof PICTURES

const HOW: Record<PictureKind, string> = {
  graph: `"picture" is a graph with one value the student drags, called a. The app draws it and works out every number.
- "xName", "yName": what the axes stand for, a few words or LaTeX between $ signs. They can be any two quantities.
- "xMin", "xMax": the range across.
- "curves": one to three, each with a short "name" and a "formula" in typed maths using only x, and a if the curve moves, such as x*e^(2*x) or sqrt(x).
- "areas": none, one or two shaded areas, each between a "top" and a "bottom" formula, from x = "from" to x = "to", which may use a. "0" is the axis. The top must never be below the bottom. The app shows each size as a changes.
- "tangentAt": where to draw the tangent to the first curve, such as "a", with its slope shown. Null when slope is not the point.
- "slider": what a means, where it starts ("from") and where the student drags it ("to"). Best when a is a place on the x axis.
Moving a must visibly change a curve, an area or the slope: a tangent to a straight line shows nothing.
Choose the picture where moving a makes the idea itself visible, not just an example of its result.`,
  causes: `"picture" is a cause-and-effect diagram. The app draws it from the top down and works out what changes.
- "switches": one or two causes the student turns on. "name" is the thing itself, "off" how it starts and "on" how it is after switching, each a few words. For example "Wolves", "stay", "are removed".
- "things": one to five effects. "name", then "up" and "down": a few words for what happens when it rises or falls, such as "increase" and "decrease", or "happens more often" and "happens less often". They are read straight after the name.
- "links": direct causes only, from a switch or a thing to a thing. "raises" means they move the same way and "lowers" means opposite ways. No circles, and nothing that is only sometimes true.
Two switches are best when the student confuses two cases: give each its own effects so they can be compared.
Name real, specific events, not textbook terms.`,
}

const LESSON = `This lesson is built around a picture the student can move. They read the first part, guess what will happen, move the picture, and only then read the rest.

- "parts": three or four. The first says what the picture shows, without giving away the guess. The others explain what the student has now seen and connect it to the idea.
- "guess": one question about what will happen in this picture when the student moves it, that makes them think about the idea.
  - It must be possible to work out beforehand from the first part, the picture before it moves, and the question. If it depends on something else, such as whether a person likes praise, say so in the question. Never make it a coin toss.
  - "choices": two or three short options. "answer": the right one, copied exactly. "why": one or two sentences.
Call things in the picture by their names, never by colour or place on the screen.`

/** A lesson around a picture, or the backup method when the picture doesn't pass every check. */
export async function teachWithPicture(ai: Ai, model: string, request: TeachRequest & { picture: PictureKind; backup: 'workedExample' | 'explanation' }): Promise<Lesson> {
  // Written side by side, so a bad picture costs a few unused requests instead of doubling the student's wait.
  const backup = teach(ai, model, { ...request, method: request.backup })
  backup.catch(() => {})
  return (await attempt(ai, model, request).catch(() => undefined)) ?? backup
}

async function attempt(ai: Ai, model: string, request: TeachRequest & { picture: PictureKind }): Promise<Lesson | undefined> {
  const { concept, picture: kind } = request
  const { data } = await ai.ask({
    model,
    name: 'picture_lesson',
    schema: z.object({ title: z.string(), picture: PICTURES[kind], guess: Guess, parts: z.array(Part) }),
    instructions: `${INSTRUCTIONS}\n\n${LESSON}\n\n${HOW[kind]}`,
    input: JSON.stringify({ concept: concept.name, goal: concept.goal, notes: concept.quote, mistakesInNotes: concept.notesCheck?.mistakes, situation: request.situation, student: request.student, rejected: request.rejected }),
    effort: 'medium',
  })
  const { title, guess, parts } = data
  const picture = { kind, ...data.picture } as Picture
  const said = describe(picture)
  if ('problem' in said || parts.length < 2 || guess.choices.length < 2 || guess.choices.filter((c) => c === guess.answer).length !== 1) return undefined

  const claims = [...parts.map((part, i) => ({ id: `p${i + 1}`, text: part.text, quote: part.quote })), ...pictureClaims(said, guess)]
  const [{ rulings }, solved] = await Promise.all([
    checkFacts(ai, { model, claims, notes: concept.quote, context: pictureContext(title, said) }),
    // Only what the student knows before moving anything, so a guess nobody could reason out is caught too.
    solveBlind(ai, model, [{ id: 'guess', kind: 'choice', question: `${parts[0].text}\n\nThe picture:\n${said.before}\n\n${guess.question}\n\nIf that can't be worked out from what is written here and general knowledge, answer "none".`, choices: guess.choices }]),
  ])

  if (!rulings.every(isTrue) || solved.get('guess') !== guess.answer) return undefined
  return {
    title,
    method: 'visual',
    parts: parts.map((part, i) => ({ id: `p${i + 1}`, text: part.text, fromNotes: part.quote !== null && rulings.find((r) => r.id === `p${i + 1}`)!.show })),
    notesOnly: false,
    picture,
    guess,
  }
}

type Said = Exclude<ReturnType<typeof describe>, { problem: string }>
const pictureClaims = (said: Said, guess: Guess) => [
  ...said.claims.map((text, i) => ({ id: `d${i + 1}`, text, quote: null })),
  { id: 'guess', text: `Question: ${guess.question} Choices: ${guess.choices.join(' | ')}. The right answer is: ${guess.answer}. Reason: ${guess.why}`, quote: null },
]
const pictureContext = (title: string, said: Said) =>
  `One lesson, titled "${title}": its parts in order, then every label and link in its picture, then a question about it. The app draws the picture and calculates its numbers, so those are exact. Whether each name fits and each link is true is for you to judge: the picture is not evidence for them. What the lesson says about the people and events it made up for its example, such as what someone enjoys, is also given.\n${said.before}\n${said.after}`

/** What doesn't hold up in a lesson already shown. The checker isn't told that anyone doubts it, so it can't just agree. */
export async function recheckLesson(ai: Ai, model: string, { title, parts, picture, guess }: Lesson): Promise<Rejected[]> {
  const said = picture && describe(picture)
  const shown = said && !('problem' in said) && guess ? { said, guess } : undefined
  const claims = [...parts.map(({ id, text }) => ({ id, text, quote: null })), ...(shown ? pictureClaims(shown.said, shown.guess) : [])]
  const context = shown ? pictureContext(title, shown.said) : `Parts of one lesson, in order, titled "${title}".`
  const { rulings } = await checkFacts(ai, { model, claims, notes: '', context, webSearch: true })
  return rulings.flatMap((r, i) => (isTrue(r) ? [] : [{ text: r.id === 'guess' ? guess!.why : claims[i].text, problem: r.correction ?? r.reason }]))
}
