// The demo's notes, and what its made-up students can say at each question. ChatGPT's readings of them are recorded, not written by us.
import type { Step } from '../main/store.ts'

export const NOTES = `Negative reinforcement is not punishment

Negative reinforcement takes away something unpleasant after a behavior, so the behavior happens more often. When you buckle your seat belt, the beeping stops, so you buckle up more often. Punishment does the opposite: it makes a behavior happen less often. "Negative" only means that something is taken away. It does not mean that the result is bad.`

export const SAYS: Record<string, Step['draft'][]> = {
  "A student starts submitting assignments on time more often after a reminder system is changed so that a distracting alert stops as soon as an assignment is submitted. Is this negative reinforcement or punishment?": [
    { answer: "Negative reinforcement, because the behavior becomes more frequent after something unpleasant is removed.", why: 'The annoying alert goes away when they hand it in, so they hand things in on time more. Something got taken away and the behavior went up.' },
    { answer: "Negative reinforcement, because the behavior becomes more frequent after something unpleasant is removed.", why: 'Negative means it’s something bad, and that alert is annoying, so it has to be the negative one.' },
  ],
  "A laboratory technician closes a valve to stop an irritating hiss. Over the next week, the technician closes the valve promptly more often. Which label best describes the effect of the hiss stopping?": [
    { answer: "Negative reinforcement, because closing the valve becomes more frequent", why: "Closing it makes the hiss go away, and now they close it quicker every time. So taking the noise away made them do it more." },
  ],
  "What would you look at to tell reinforcement apart from punishment?": [
    { answer: "Whether it’s nice or nasty. If it’s something nasty, then it’s the negative kind.", why: "" },
    { answer: "Oh, whether they do it more or less after. They handed things in more, so it’s reinforcement.", why: "" },
  ],
  "A dog barks at the door. Each time it barks, an owner briefly removes a favorite toy. Over the next week, the dog barks less often at the door. Is this negative reinforcement or punishment?": [
    { answer: "Punishment, because the barking became less frequent.", why: "The barking went down, so it’s punishment. Taking the toy away is just the “negative” part, that doesn’t decide it." },
  ],
  "A greenhouse worker begins checking the soil moisture more often after the manager stops assigning an unpleasant end-of-shift cleanup whenever the worker completes the checks. Which description best fits the effect of stopping the cleanup on the checking behavior?": [
    { answer: "Negative reinforcement, because checking becomes more frequent after something unpleasant is removed.", why: "They check more now, so it’s reinforcement. And it’s negative because the cleanup got taken away, not because it’s bad." },
  ],
}
