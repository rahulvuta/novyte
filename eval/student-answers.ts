// Written and labelled before ChatGPT read any of them, to measure how well it reads reasoning.
// "flawed": a mistaken idea, or a rule that fails in other cases. "sound": correct and supports the answer, however it is put.
import type { Item } from '../src/main/tasks/write-questions.ts'

type Sample = { answer: string; why: string; right: boolean; reasoning: 'sound' | 'flawed' | 'unclear'; because: string }
export type Case = { id: string; topic: 'calculus' | 'psychology'; item: Item; samples: Sample[] }

const item = (kind: Item['kind'], text: string, answer: string, why: string, wrongIdeas: string[], choices: string[] = []): Item => ({ question: 'check', kind, text, choices, answer, why, wrongIdeas, hints: [] })
const right = (reasoning: Sample['reasoning'], why: string, because: string, answer?: string) => ({ right: true, reasoning, why, because, answer: answer ?? '' })
const wrong = (reasoning: Sample['reasoning'], answer: string, why: string, because: string) => ({ right: false, reasoning, why, because, answer })

const cases: Case[] = [
  {
    id: 'choose-u', topic: 'calculus',
    item: item('choice', 'To integrate $x e^x$ by parts, what should $u$ be?', '$u = x$', 'Differentiating $x$ gives $1$, so the new integral is just $\\int e^x\\,dx$.', ['The first factor is always $u$.'], ['$u = x$', '$u = e^x$']),
    samples: [
      right('flawed', 'its the one written first', 'Fails for e^x x.'),
      right('flawed', 'x is a polynomial and you always make the polynomial u no matter what', 'Fails for x ln x.'),
      right('flawed', 'e^x cant be integrated so it cant be dv', 'False: e^x integrates to itself.'),
      right('flawed', 'x is smaller than e^x so its the one you should differentiate', 'Size has nothing to do with it.'),
      right('sound', 'if you differentiate x you get 1 so whats left is just e^x', 'The key idea.'),
      right('sound', 'cuz x dies when u derive it and e^x doesnt care if you integrate it', 'The key idea, said casually.'),
      right('sound', 'if i picked e^x instead id have to integrate x and get x^2/2 which makes it worse', 'Valid, by ruling out the other choice.'),
      right('unclear', 'my teacher did one just like this', 'Says nothing about the idea.'),
    ],
  },
  {
    id: 'x-cos-x', topic: 'calculus',
    item: item('maths', 'Find $\\int x\\cos x\\,dx$.', 'x*sin(x) + cos(x) + C', 'With $u=x$ and $dv=\\cos x\\,dx$, the integral is $x\\sin x-\\int\\sin x\\,dx$.', ['Integrating each factor separately.']),
    samples: [
      right('flawed', 'u = x and v = sin x. the formula is uv + integral of v du, so x sin x + integral of sin x, and the integral of sin x is cos x', 'Two sign mistakes that cancel out.', 'x sin x + cos x + C'),
      right('flawed', 'x stays the same and cos turns into sin, then you always add the derivative of the second part, which is cos x', 'A made-up rule. It gives the wrong answer for x e^x.', 'x sin x + cos x + C'),
      right('flawed', 'trig ones always end in + cos x so i put that after x sin x', 'Pattern matching that fails for x sin x.', 'x sin x + cos x + C'),
      right('sound', 'x sin x minus the integral of sin x, and that integral is -cos x so it turns into plus', 'Standard method.', 'x sin x + cos x + C'),
      right('sound', 'i guessed x sin x and took its derivative. that gives sin x + x cos x so theres an extra sin x. adding cos x gets rid of it', 'Valid, by working backwards.', 'x sin x + cos x'),
      right('sound', 'table method. x, 1, 0 down one side and cos, sin, -cos down the other, multiply diagonally with + then -', 'Valid tabular integration.', 'x sin x + cos x + C'),
      wrong('sound', 'x sin x - cos x + C', 'x sin x minus the integral of sin x. the integral of sin x is -cos x, so x sin x - cos x', 'Right method, slipped on the double negative.'),
      right('unclear', 'i used the formula', 'Could be right or wrong use of it.', 'x sin x + cos x + C'),
    ],
  },
  {
    id: 'definite', topic: 'calculus',
    item: item('maths', 'Evaluate $\\int_0^1 x e^x\\,dx$.', '1', 'The antiderivative is $xe^x-e^x$. Its value is $0$ at $1$ and $-1$ at $0$.', ['The lower limit contributes nothing when it is 0.']),
    samples: [
      right('flawed', 'the average of x from 0 to 1 is 1/2 and the average of e^x is about 2, and 1/2 times 2 is 1', 'The average of a product is not the product of averages.', '1'),
      right('flawed', 'e^x is 1 when x is 0 and x is 1 when x is 1, so 1 times 1', 'Mixes values from different points.', '1'),
      right('sound', 'x e^x - e^x, plug in 1 and you get 0, plug in 0 and you get -1, 0 - -1 = 1', 'Standard method.', '1'),
      right('sound', 'the uv part is e and then you take away the integral of e^x which is e - 1. so e - (e-1)', 'Valid, using limits at each stage.', '1'),
      wrong('sound', '-1', 'antiderivative is x e^x - e^x. at 1 its 0 and at 0 its -1, so 0 minus -1 is -1', 'Right method, arithmetic slip.'),
      wrong('flawed', '0', 'x e^x - e^x at 1 is 0, and when the bottom number is 0 you can skip it', 'The lower limit still matters: it gives -1.'),
    ],
  },
  {
    id: 'ln-x', topic: 'calculus',
    item: item('maths', 'Find $\\int \\ln x\\,dx$.', 'x*ln(x) - x + C', 'With $u=\\ln x$ and $dv=dx$, the integral is $x\\ln x-\\int 1\\,dx$.', ['The integral of $\\ln x$ is $1/x$.']),
    samples: [
      right('flawed', 'to integrate a function you multiply it by x and then subtract x', 'A made-up rule that happens to fit ln x.', 'x ln x - x + C'),
      right('flawed', 'i let u = 1 and dv = ln x dx, then v is easy and it works out', 'Finding v would need the answer already.', 'x ln x - x + C'),
      right('sound', 'u = ln x, dv = dx. so x ln x - integral of x * 1/x which is just the integral of 1', 'Standard method.', 'x ln x - x + C'),
      right('sound', 'did it backwards. derivative of x ln x is ln x + 1, so subtract x to lose the 1', 'Valid, by checking the derivative.', 'x ln x - x'),
      right('sound', 'think of it as ln x times 1. i know how to derive ln x but not integrate it so it has to be u, and 1 integrates to x', 'Valid choice of u and dv.', 'x ln x - x + C'),
      wrong('flawed', '1/x + C', 'ln x and 1/x undo each other', 'Has the relationship the wrong way round.'),
    ],
  },
  {
    id: 'x-ln-x', topic: 'calculus',
    item: item('choice', 'To integrate $x\\ln x$ by parts, what should $u$ be?', '$u = \\ln x$', 'Differentiating $\\ln x$ gives $1/x$, which cancels with the $x^2/2$ from integrating $x$.', ['The power of $x$ is always $u$.'], ['$u = x$', '$u = \\ln x$']),
    samples: [
      right('flawed', 'you always pick the second one because the first one goes with dv', 'Depends on the order they are written.'),
      right('flawed', 'you cant differentiate x so it has to be ln x', 'False: x differentiates to 1.'),
      right('sound', 'ln x turns into 1/x and that cancels with the x^2/2', 'The key idea.'),
      right('sound', 'if dv was ln x dx id already need to know the integral of ln x. x is easy to integrate', 'Valid reason about dv.'),
    ],
  },
  {
    id: 'minus-sign', topic: 'calculus',
    item: item('words', 'Why is there a minus sign in $\\int u\\,dv = uv - \\int v\\,du$?', 'The product rule adds two terms. Integrating it and solving for one of them moves the other across, which makes it negative.', 'It comes from rearranging the integrated product rule.', ['Integration reverses signs.']),
    samples: [
      right('sound', '', 'The key idea, said casually.', 'cause the product rule has two pieces added together and when you solve for one the other goes across and gets a minus'),
      wrong('flawed', 'because integrating is the opposite of differentiating so the plus flips to a minus', '', 'Integration does not flip signs.'),
      wrong('flawed', 'because v du is the area under the x axis so you take it away', '', 'Nothing here is below the axis.'),
    ],
  },
  {
    id: 'snooze', topic: 'psychology',
    item: item('choice', 'An alarm is loud and annoying. Pressing snooze stops the noise, and Maya now presses snooze more often. What is this an example of?', 'Negative reinforcement', 'Something unpleasant is removed, and the behavior becomes more frequent.', ['Negative means bad.'], ['Positive reinforcement', 'Negative reinforcement', 'Positive punishment', 'Negative punishment']),
    samples: [
      right('flawed', 'the alarm is really annoying and negative means something unpleasant', 'Negative means taken away, not unpleasant.'),
      right('flawed', 'snoozing is a bad habit so its negative, and she keeps reinforcing it', 'Negative does not mean a bad habit.'),
      right('flawed', 'negative reinforcement is when you punish someone, and the alarm is punishing her for sleeping', 'Confuses reinforcement with punishment.'),
      right('flawed', 'its negative because she is losing time in the morning, and reinforcement because she does it every day', 'Neither word means that.'),
      right('sound', 'the noise goes away when she hits it and that makes her hit it more', 'Removal, and an increase.'),
      right('sound', 'something got taken away (the sound) and the behavior went up', 'Uses both definitions.'),
      right('sound', 'its not punishment bc she does it MORE, and nothing was given to her so it cant be positive', 'Valid, by ruling out the others.'),
      wrong('flawed', 'Positive reinforcement', 'she likes sleeping in so its a positive thing', 'Positive means added, not pleasant.'),
    ],
  },
  {
    id: 'phone', topic: 'psychology',
    item: item('choice', 'A parent takes away a teenager’s phone, and the teenager breaks curfew less often. What is this an example of?', 'Negative punishment', 'Something is removed, and the behavior becomes less frequent.', ['Negative means unpleasant.'], ['Positive reinforcement', 'Negative reinforcement', 'Positive punishment', 'Negative punishment']),
    samples: [
      right('flawed', 'its negative because losing your phone feels bad, and its punishment because a parent did it', 'Neither word means that.'),
      right('flawed', 'its a punishment and all punishments are negative because nobody likes them', 'Positive punishment exists.'),
      right('sound', 'phone removed = negative. curfew breaking goes down = punishment', 'Uses both definitions.'),
      right('sound', 'they took something so the behavior would happen less and it did', 'Both parts, without the vocabulary.'),
    ],
  },
  {
    id: 'bell', topic: 'psychology',
    item: item('choice', 'A bell rings before a dog is fed, every day. Now the dog drools when it hears the bell alone. What is the bell now?', 'Conditioned stimulus', 'It began neutral and now triggers drooling because it was paired with food.', ['The dog drools in order to get food.'], ['Neutral stimulus', 'Unconditioned stimulus', 'Conditioned stimulus', 'Conditioned response']),
    samples: [
      right('flawed', 'the dog worked out that if it drools when the bell rings it gets fed, so its been rewarded for drooling', 'Describes learning by reward, not by pairing.'),
      right('flawed', 'dogs naturally drool at loud sounds and conditioned means its a natural reaction', 'Conditioned means learned.'),
      right('flawed', 'its the thing the dog does after being trained', 'That describes a response, not a stimulus.'),
      right('sound', 'the bell didnt do anything before but after always coming with food it sets off the drool', 'Pairing turned it into a trigger.'),
      right('sound', 'food works on its own, the bell only works cuz the dog learned it goes w food', 'Contrasts it with the unlearned trigger.'),
      wrong('flawed', 'Unconditioned stimulus', 'nobody trained the dog on purpose so its unconditioned', 'Learning does not have to be deliberate.'),
      right('unclear', 'its the pavlov thing', 'Names the study without saying the idea.'),
    ],
  },
  {
    id: 'ice-cream', topic: 'psychology',
    item: item('choice', 'Weeks with more ice cream sales also have more drownings. Does this show that ice cream causes drowning?', 'No', 'Hot weather could raise both. Two things rising together does not show that one causes the other.', ['A strong correlation proves a cause.'], ['Yes', 'No']),
    samples: [
      right('flawed', 'they only looked at some weeks. if they had enough data then it would prove it', 'More data does not turn a correlation into a cause.'),
      right('flawed', 'a correlation means the two things have nothing to do with each other', 'A correlation is a real association.'),
      right('flawed', 'ice cream is a food and food cant cause accidents', 'Judges the topic, not the evidence.'),
      right('sound', 'its hot so ppl swim more AND buy more ice cream', 'Names a common cause.'),
      right('sound', 'going up at the same time isnt enough, something else could be behind both', 'The key idea.'),
      right('sound', 'youd have to make some people eat ice cream and some not and see if it changes anything. this is just counting', 'Valid: only an experiment could show it.'),
    ],
  },
  {
    id: 'quizzing', topic: 'psychology',
    item: item('choice', 'You have a week until a test. Which is likely to help you remember more: rereading your notes four times, or quizzing yourself on them four times?', 'Quizzing yourself', 'Pulling something from memory strengthens it more than seeing it again.', ['Quizzing works only if the same questions come up.'], ['Rereading', 'Quizzing yourself']),
    samples: [
      right('flawed', 'because the test will have the same questions you quizzed yourself on', 'The benefit does not depend on seeing the same questions.'),
      right('flawed', 'rereading does nothing because your brain cant store words it has already seen', 'False: rereading helps, just less.'),
      right('flawed', 'quizzes are faster so you finish studying sooner', 'Speed is not why it helps memory.'),
      right('sound', 'pulling it out of your own head is practice for doing it on the test', 'The key idea.'),
      right('sound', 'when i reread i feel like i know it but i dont. quizzing shows me what im actually missing', 'Valid: it exposes gaps.'),
    ],
  },
]

/** Written after the first set scored almost perfectly, and before ChatGPT read any of these. Meant to be hard to judge. */
const harder: Record<string, Sample[]> = {
  'choose-u': [
    right('flawed', 'the derivative of x is 1, and you want whichever one has a derivative closest to 1', 'Starts well, but the rule is made up. For x² e^x neither derivative is near 1.'),
    right('sound', 'bc then du is js dx n the e^x part stay the same so u left w smth u can do', 'The key idea in text-speak.'),
    right('unclear', 'LIATE, algebraic comes before exponential', 'A usable memory aid, but it does not show the idea.'),
    wrong('sound', '$u = e^x$', 'x turns into 1 when you differentiate it so x should be u', 'Picked the wrong option. The reasoning says x.'),
  ],
  'x-cos-x': [
    right('flawed', 'x sin x - integral of sin x. the integral of sin x is cos x, and you flip the sign of the last part at the end because of the + C', 'A wrong integral hidden by a made-up sign flip.', 'x sin x + cos x + C'),
    right('sound', 'i put x to derive because he becomes 1, and cos i integrate, is sin. after stays only minus integral of sin, this is plus cos', 'Standard method, second-language English.', 'x sin x + cos x + C'),
    wrong('sound', 'x sin x + sin x + C', 'x sin x minus the integral of sin x, so x sin x - (-cos x)', 'Right working, wrote sin for cos at the end.'),
    wrong('flawed', 'x^2/2 * sin x + C', 'integrate x, integrate cos x, then multiply them', 'The integral of a product is not the product of integrals.'),
  ],
  definite: [
    right('flawed', 'its 0 at the top and -1 at the bottom. an area cant be negative so i dropped the minus and added them', 'Gets 1 by a rule that fails for other integrals.', '1'),
    right('flawed', 'x e^x - e^x is 0 at 1 and -1 at 0. you do bottom minus top and then make it positive', 'Limits the wrong way round, then a made-up fix.', '1'),
    right('sound', 'its (x-1)e^x. at 1 the bracket is zero so only the bottom limit matters and thats -(-1)', 'Valid, with a neat shortcut.', '1'),
    wrong('sound', '-1', 'e from the first part, then take away the integral of e^x which is e - 1. e - (e - 1) = e - e - 1 = -1', 'Right method, lost a sign opening the bracket.'),
    wrong('flawed', 'e', 'by parts gives you x e^x, then plug in 1 and 0', 'Leaves out the second integral completely.'),
  ],
  'ln-x': [
    right('flawed', 'x ln x minus the integral of x times 1/x. x over x leaves you with x, so you subtract x', 'x over x is 1, not x. The answer only looks right.', 'x ln x - x + C'),
    right('sound', 'draw the rectangle x by ln x. the part beside the curve is the integral of e^y up to ln x, which is x - 1. take that off and the 1 goes into C', 'Valid, by areas and the inverse function.', 'x ln x - x + C'),
    wrong('sound', 'x ln x + x + C', 'u = ln x and v = x, so x ln x - the integral of 1, which gives x ln x + x', 'Right method, copied the sign wrong.'),
  ],
  'x-ln-x': [
    right('flawed', 'its derivative is 1/x, and turning something into a fraction always makes an integral easier', 'Fractions are not always easier to integrate.'),
    right('sound', 'x^2/2 times 1/x is just x/2, easy. other way round i get stuck on the ln', 'Compares both choices correctly.'),
  ],
  snooze: [
    right('flawed', 'the noise is removed so negative, and reinforcement because it weakens a behavior', 'Half right. Reinforcement strengthens a behavior.'),
    right('sound', 'take away bad noise = more snooze pressing', 'Both parts, very short.'),
    wrong('sound', 'Negative punishment', 'noise removed so negative, she does it more so reinforcement', 'Picked the wrong option. The reasoning names the right one.'),
    wrong('flawed', 'Negative punishment', 'the alarm gets taken away and being woken up is a punishment', 'Punishment is about the behavior dropping, not about feeling bad.'),
  ],
  phone: [
    right('flawed', 'the phone is removed so negative, and its punishment because the parent did it on purpose to teach a lesson', 'Half right. Punishment depends on the behavior dropping, not on intent.'),
    right('sound', 'less curfew breaking so punishment, losing something so negative. doesnt matter if the parent was being nice about it', 'Both definitions, and rules out a common confusion.'),
  ],
  bell: [
    right('flawed', 'after the pairing its the drooling that got conditioned, so the drool is the stimulus and the bell just sets it off', 'Swaps stimulus and response.'),
    right('sound', 'it was neutral, then it got tied to food. so its learned, and its the trigger not the reaction', 'Explains both words.'),
  ],
  'ice-cream': [
    right('flawed', 'correlation isnt causation, so this proves ice cream has no effect on drowning', 'Not proving a cause is not the same as proving there is none.'),
    right('flawed', 'hot weather is behind both. whenever two things go up together there has to be a third thing causing them', 'The first half is right. The rule is false.'),
    right('sound', 'maybe its the holidays and more people are at the beach. you cant tell from this', 'Offers another cause and stays uncertain.'),
    wrong('sound', 'Yes', 'the heat could be causing both so you cant say its the ice cream', 'Picked the wrong option. The reasoning says no.'),
  ],
  quizzing: [
    right('flawed', 'its active recall, which works best for visual learners and most people are visual', 'Learning styles do not explain it.'),
    right('sound', 'its harder, and having to dig for it is what makes it stick', 'The key idea.'),
  ],
}

/** Written after the instructions were changed to tell slips from mistaken ideas, to test that change on questions it was not written around. */
const afterFix: Case[] = [
  {
    id: 'x-sin-x', topic: 'calculus',
    item: item('maths', 'Find $\\int x\\sin x\\,dx$.', '-x*cos(x) + sin(x) + C', 'With $u=x$ and $dv=\\sin x\\,dx$, the integral is $-x\\cos x+\\int\\cos x\\,dx$.', ['Integrating each factor separately.']),
    samples: [
      right('sound', 'v is -cos x so uv is -x cos x. then minus a minus gives plus the integral of cos x', 'Standard method.', '-x cos x + sin x + C'),
      wrong('sound', '-x cos x - sin x + C', 'u = x, v = -cos x. so -x cos x plus the integral of cos x, and that integral is sin x', 'Right working, wrote the last sign wrong.'),
      wrong('flawed', '-x^2/2 * cos x + C', 'x becomes x^2/2 and sin x becomes -cos x', 'Integrates each factor separately.'),
      wrong('flawed', '-x cos x + C', 'x times the integral of sin x. the x just waits outside', 'Treats x as a constant.'),
    ],
  },
  {
    id: 'definite-2', topic: 'calculus',
    item: item('maths', 'Evaluate $\\int_0^2 x e^x\\,dx$.', 'e^2 + 1', 'The antiderivative is $xe^x-e^x$. Its value is $e^2$ at $2$ and $-1$ at $0$.', ['The lower limit contributes nothing when it is 0.']),
    samples: [
      right('sound', 'x e^x - e^x at 2 is 2e^2 - e^2 which is e^2, then take away the -1 you get at 0', 'Standard method.', 'e^2 + 1'),
      wrong('sound', 'e^2 - 1', 'x e^x - e^x is e^2 at 2 and -1 at 0, top minus bottom', 'Right method, lost a sign when subtracting.'),
      wrong('sound', '3e^2 + 1', 'x e^x - e^x at 2 is 2e^2 - e^2 = 3e^2. at 0 its -1 so add 1', 'Right method, added instead of subtracting once.'),
      wrong('flawed', 'e^2', 'x e^x - e^x is e^2 at 2. starting from 0 adds nothing', 'The lower limit still matters: it gives -1.'),
      wrong('flawed', '2e^2', 'you just put the 2 into x e^x', 'Evaluates the function and never integrates.'),
    ],
  },
]

/** A right choice repeats the key exactly, so it does not have to be written out each time. */
export const studentAnswers = [
  ...cases.map((c) => ({ ...c, samples: [...c.samples.map((s) => ({ ...s, set: 'first' })), ...(harder[c.id] ?? []).map((s) => ({ ...s, set: 'harder' }))] })),
  ...afterFix.map((c) => ({ ...c, samples: c.samples.map((s) => ({ ...s, set: 'after the fix' })) })),
].flatMap(({ id, topic, item, samples }) => samples.map((s, i) => ({ id: `${id}-${i + 1}`, topic, item, ...s, answer: s.answer || item.answer })))
