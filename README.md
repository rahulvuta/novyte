# Novyte

A free, open-source desktop tutor that checks whether you understand, not just whether you got it right.

Add your study material and Novyte teaches it, asks you to explain your answers, and picks the next step from what your explanation shows.

**[Try it in your browser](https://rahulvuta.github.io/novyte/)**, no account needed. Follow two students who picked the same right answer for different reasons. The AI's words are recorded; every decision is made live.

**[Download for Mac](https://github.com/rahulvuta/novyte/releases/latest)** (Apple silicon). Unzip it, move Novyte to Applications and open it. macOS will block it the first time, because Novyte isn't signed with a paid Apple Developer ID. Go to System Settings, Privacy & Security, and choose Open Anyway. You only do this once per version.

**Status: early development.** Working today: a full lesson in the desktop app. Paste notes or add a PDF, answer and explain, get taught what's missing in words or with a graph or diagram you can move, and finish with a summary of what you showed. The evidence page puts your own words beside each judgment and says what proof is still missing. Home tells you when it's time to check an idea again. You can save a copy of everything or delete it. Close it at any point and it picks up where you left off.

## How it works

- **ChatGPT writes and reads. Novyte's own engine decides.** The engine that chooses each next step is plain, tested code, so the same answers always lead to the same decision.
- **Facts are checked before you see them.** Claims are worked out again by a separate request, and quotes "from your notes" must really be in your notes. This lowers mistakes; it can't rule them out. If something looks wrong, say so: it is checked again, and taken back if it fails. An answer to a bad question stops counting.
- **You can say it misread you.** Put your reasoning another way and it is read again, and the old judgment is dropped. Because you've seen the answer by then, it clears up the misunderstanding but doesn't count as proof.
- **It runs on your computer.** Your materials and progress will stay on your machine. The parts needed for a lesson are sent to OpenAI.

Live lessons need an eligible paid ChatGPT plan. Novyte itself is free.

## What the engine will and won't say

- An idea is "verified" only after two different right answers without help, sound reasoning, and one question in a new setting. "Retained" also needs a right answer on a later day.
- Being taught something never counts as knowing it.
- The scoring weights are our own judgments, not values fitted to students.
- `npm run simulate` runs 1,000 made-up students. If the AI misreads 16% of bad reasoning, 8 of 408 ideas a student doesn't know get called verified. If it misreads 43%, that rises to 77 of 491, so reading reasoning accurately matters most. This tests the engine, not whether anyone learns more.
- On 106 made-up student answers, ChatGPT caught bad reasoning behind a right answer 78 times out of 80, and never called good reasoning flawed. Real students will be harder to read. The [full report](eval/grading-report.md) lists every answer and every miss.

## Development

Needs Node 24 or later. Sign-in testing currently works on macOS only.

```bash
npm install
npx install-electron
npm start
```

Before sending a change, run `npm run typecheck`, `npm test`, `npm run test:app` and `npm run test:demo`. The last two drive the real app against a pretend ChatGPT, and the browser demo in Chrome.

`npm run make` builds the Mac download. `npm run record-demo` records any ChatGPT replies the demo is missing, on your own plan.

`npm run phase0`, `npm run live-lesson` and `npm run grade` run live checks on your own ChatGPT account and use some of your plan's allowance. They save the login unencrypted in `~/.config/novyte`, readable only by you.

## Credits

Built with the [OpenAI SDK](https://github.com/openai/openai-node), [jose](https://github.com/panva/jose), [Zod](https://github.com/colinhacks/zod), [Electron](https://www.electronjs.org), [React](https://react.dev), [mathjs](https://mathjs.org) and [KaTeX](https://katex.org). Set in [Literata](https://github.com/googlefonts/literata) and [Atkinson Hyperlegible Next](https://github.com/googlefonts/atkinson-hyperlegible-next). Developed with help from Claude Code. Novyte is not affiliated with OpenAI.

## Licence

[MIT](LICENSE)
