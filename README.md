# Novyte

A free, open-source desktop tutor that checks whether you understand, not just whether you got it right.

Add your study material and Novyte teaches it, asks you to explain your answers, and picks the next step from what your explanation shows.

**Status: early development.** There is no app to download yet. Working today: signing in with ChatGPT, the fact verifier, and the engine that chooses each next step.

## How it works

- **ChatGPT writes and reads. Novyte's own engine decides.** The engine that chooses each next step is plain, tested code, so the same answers always lead to the same decision.
- **Facts are checked before you see them.** Claims are worked out again by a separate request, and quotes "from your notes" must really be in your notes. This lowers mistakes; it can't rule them out.
- **It runs on your computer.** Your materials and progress will stay on your machine. The parts needed for a lesson are sent to OpenAI.

Live lessons need an eligible paid ChatGPT plan. Novyte itself is free.

## What the engine will and won't say

- An idea is "verified" only after two different right answers without help, sound reasoning, and one question in a new setting. "Retained" also needs a right answer on a later day.
- Being taught something never counts as knowing it.
- The scoring weights are our own judgments, not values fitted to students.
- `npm run simulate` runs 1,000 made-up students. If the AI misreads 16% of bad reasoning, 8 of 408 ideas a student doesn't know get called verified. If it misreads 43%, that rises to 77 of 491, so reading reasoning accurately matters most. This tests the engine, not whether anyone learns more.

## Development

Needs Node 24 or later. Sign-in testing currently works on macOS only.

```bash
npm install
npm test
npm run typecheck
```

`npm run phase0` runs a live check on your own ChatGPT account and uses some of your plan's allowance. It saves the login unencrypted in `~/.config/novyte`, readable only by you.

## Credits

Built with the [OpenAI SDK](https://github.com/openai/openai-node), [jose](https://github.com/panva/jose) and [Zod](https://github.com/colinhacks/zod). Developed with help from Claude Code. Novyte is not affiliated with OpenAI.

## Licence

[MIT](LICENSE)
