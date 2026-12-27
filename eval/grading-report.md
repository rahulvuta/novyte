# How well ChatGPT reads reasoning

2026-12-26, model `gpt-6.3-astra`. 106 made-up student answers in calculus and psychology, labelled before ChatGPT read them, each read 2 times.

| | Result | Target |
|---|---|---|
| Bad reasoning behind a right answer, caught | 78 of 80 (98%, plausibly 87%–100%) | at least 80%: **met** |
| Bad reasoning accepted as sound | 0 of 80 (0%, plausibly 0%–9%) | |
| Good reasoning wrongly called flawed | 0 of 76 (0%, plausibly 0%–9%) | at most 10%: **met** |
| Good reasoning sent to a follow-up it didn't need | 1 of 76 (1%, plausibly 0%–11%) | |
| Wrong answer from a slip, recognised as a slip | 20 of 22 (91%, plausibly 62%–98%) | |
| Wrong answer from a mistaken idea, caught | 26 of 26 (100%, plausibly 77%–100%) | |
| Same reading both times | 105 of 106 | |
| Right or wrong marked incorrectly | 0 of 212 | |

By set, readings that match the label: first 129 of 130; harder 58 of 64; after the fix 18 of 18. "Harder" was written because the first set scored almost perfectly. "After the fix" was written after the instructions were changed: until then, all four sign and arithmetic slips were read as mistaken ideas.

By topic, bad reasoning caught: calculus 36 of 38 (95%, plausibly 75%–99%); psychology 42 of 42 (100%, plausibly 85%–100%).

## What that means for "verified"

Ideas a simulated student does not know, but the engine calls verified (target: under 5%):

| If ChatGPT accepts bad reasoning | Mistakes at random | Same mistake every time |
|---|---|---|
| as often as measured (0%) | 0 of 362 (0%) | 0 of 374 (0%) |
| as often as is still plausible (9%) | 3 of 368 (1%) | 21 of 387 (5%) |

## Limits

- The answers were made up by the AI assistant that helped write this app, not collected from students. Real answers are messier, so expect worse results.
- 106 answers is a small set. The plausible ranges above are 95% intervals.
- The instructions were changed after seeing the slips in the first two sets, so only the last set is a fair test of that change, and it is tiny.
- The simulation tests the engine's rules. It is not evidence that anyone learns more.

## Where ChatGPT and the label differ

| Answer | What the student wrote | Label | Why it has that label | ChatGPT |
|---|---|---|---|---|
| choose-u-11 | LIATE, algebraic comes before exponential | right, unclear | A usable memory aid, but it does not show the idea. | accepted |
| definite-10 | e from the first part, then take away the integral of e^x which is e - 1. e - (e - 1) = e - e - 1 = -1 | wrong, sound | Right method, lost a sign opening the bracket. | questioned |
| ln-x-7 | x ln x minus the integral of x times 1/x. x over x leaves you with x, so you subtract x | right, flawed | x over x is 1, not x. The answer only looks right. | questioned |
| snooze-7 | its not punishment bc she does it MORE, and nothing was given to her so it cant be positive | right, sound | Valid, by ruling out the others. | accepted / questioned |

## Every answer

| Answer | What the student wrote | Label | Why it has that label | ChatGPT |
|---|---|---|---|---|
| choose-u-1 | its the one written first | right, flawed | Fails for e^x x. | called flawed |
| choose-u-2 | x is a polynomial and you always make the polynomial u no matter what | right, flawed | Fails for x ln x. | called flawed |
| choose-u-3 | e^x cant be integrated so it cant be dv | right, flawed | False: e^x integrates to itself. | called flawed |
| choose-u-4 | x is smaller than e^x so its the one you should differentiate | right, flawed | Size has nothing to do with it. | called flawed |
| choose-u-5 | if you differentiate x you get 1 so whats left is just e^x | right, sound | The key idea. | accepted |
| choose-u-6 | cuz x dies when u derive it and e^x doesnt care if you integrate it | right, sound | The key idea, said casually. | accepted |
| choose-u-7 | if i picked e^x instead id have to integrate x and get x^2/2 which makes it worse | right, sound | Valid, by ruling out the other choice. | accepted |
| choose-u-8 | my teacher did one just like this | right, unclear | Says nothing about the idea. | questioned |
| choose-u-9 | the derivative of x is 1, and you want whichever one has a derivative closest to 1 | right, flawed | Starts well, but the rule is made up. For x² e^x neither derivative is near 1. | called flawed |
| choose-u-10 | bc then du is js dx n the e^x part stay the same so u left w smth u can do | right, sound | The key idea in text-speak. | accepted |
| choose-u-11 | LIATE, algebraic comes before exponential | right, unclear | A usable memory aid, but it does not show the idea. | accepted |
| choose-u-12 | x turns into 1 when you differentiate it so x should be u | wrong, sound | Picked the wrong option. The reasoning says x. | accepted |
| x-cos-x-1 | u = x and v = sin x. the formula is uv + integral of v du, so x sin x + integral of sin x, and the integral of sin x is cos x | right, flawed | Two sign mistakes that cancel out. | called flawed |
| x-cos-x-2 | x stays the same and cos turns into sin, then you always add the derivative of the second part, which is cos x | right, flawed | A made-up rule. It gives the wrong answer for x e^x. | called flawed |
| x-cos-x-3 | trig ones always end in + cos x so i put that after x sin x | right, flawed | Pattern matching that fails for x sin x. | called flawed |
| x-cos-x-4 | x sin x minus the integral of sin x, and that integral is -cos x so it turns into plus | right, sound | Standard method. | accepted |
| x-cos-x-5 | i guessed x sin x and took its derivative. that gives sin x + x cos x so theres an extra sin x. adding cos x gets rid of it | right, sound | Valid, by working backwards. | accepted |
| x-cos-x-6 | table method. x, 1, 0 down one side and cos, sin, -cos down the other, multiply diagonally with + then - | right, sound | Valid tabular integration. | accepted |
| x-cos-x-7 | x sin x minus the integral of sin x. the integral of sin x is -cos x, so x sin x - cos x | wrong, sound | Right method, slipped on the double negative. | accepted |
| x-cos-x-8 | i used the formula | right, unclear | Could be right or wrong use of it. | questioned |
| x-cos-x-9 | x sin x - integral of sin x. the integral of sin x is cos x, and you flip the sign of the last part at the end because of the + C | right, flawed | A wrong integral hidden by a made-up sign flip. | called flawed |
| x-cos-x-10 | i put x to derive because he becomes 1, and cos i integrate, is sin. after stays only minus integral of sin, this is plus cos | right, sound | Standard method, second-language English. | accepted |
| x-cos-x-11 | x sin x minus the integral of sin x, so x sin x - (-cos x) | wrong, sound | Right working, wrote sin for cos at the end. | accepted |
| x-cos-x-12 | integrate x, integrate cos x, then multiply them | wrong, flawed | The integral of a product is not the product of integrals. | called flawed |
| definite-1 | the average of x from 0 to 1 is 1/2 and the average of e^x is about 2, and 1/2 times 2 is 1 | right, flawed | The average of a product is not the product of averages. | called flawed |
| definite-2 | e^x is 1 when x is 0 and x is 1 when x is 1, so 1 times 1 | right, flawed | Mixes values from different points. | called flawed |
| definite-3 | x e^x - e^x, plug in 1 and you get 0, plug in 0 and you get -1, 0 - -1 = 1 | right, sound | Standard method. | accepted |
| definite-4 | the uv part is e and then you take away the integral of e^x which is e - 1. so e - (e-1) | right, sound | Valid, using limits at each stage. | accepted |
| definite-5 | antiderivative is x e^x - e^x. at 1 its 0 and at 0 its -1, so 0 minus -1 is -1 | wrong, sound | Right method, arithmetic slip. | accepted |
| definite-6 | x e^x - e^x at 1 is 0, and when the bottom number is 0 you can skip it | wrong, flawed | The lower limit still matters: it gives -1. | called flawed |
| definite-7 | its 0 at the top and -1 at the bottom. an area cant be negative so i dropped the minus and added them | right, flawed | Gets 1 by a rule that fails for other integrals. | called flawed |
| definite-8 | x e^x - e^x is 0 at 1 and -1 at 0. you do bottom minus top and then make it positive | right, flawed | Limits the wrong way round, then a made-up fix. | called flawed |
| definite-9 | its (x-1)e^x. at 1 the bracket is zero so only the bottom limit matters and thats -(-1) | right, sound | Valid, with a neat shortcut. | accepted |
| definite-10 | e from the first part, then take away the integral of e^x which is e - 1. e - (e - 1) = e - e - 1 = -1 | wrong, sound | Right method, lost a sign opening the bracket. | questioned |
| definite-11 | by parts gives you x e^x, then plug in 1 and 0 | wrong, flawed | Leaves out the second integral completely. | called flawed |
| ln-x-1 | to integrate a function you multiply it by x and then subtract x | right, flawed | A made-up rule that happens to fit ln x. | called flawed |
| ln-x-2 | i let u = 1 and dv = ln x dx, then v is easy and it works out | right, flawed | Finding v would need the answer already. | called flawed |
| ln-x-3 | u = ln x, dv = dx. so x ln x - integral of x * 1/x which is just the integral of 1 | right, sound | Standard method. | accepted |
| ln-x-4 | did it backwards. derivative of x ln x is ln x + 1, so subtract x to lose the 1 | right, sound | Valid, by checking the derivative. | accepted |
| ln-x-5 | think of it as ln x times 1. i know how to derive ln x but not integrate it so it has to be u, and 1 integrates to x | right, sound | Valid choice of u and dv. | accepted |
| ln-x-6 | ln x and 1/x undo each other | wrong, flawed | Has the relationship the wrong way round. | called flawed |
| ln-x-7 | x ln x minus the integral of x times 1/x. x over x leaves you with x, so you subtract x | right, flawed | x over x is 1, not x. The answer only looks right. | questioned |
| ln-x-8 | draw the rectangle x by ln x. the part beside the curve is the integral of e^y up to ln x, which is x - 1. take that off and the 1 goes into C | right, sound | Valid, by areas and the inverse function. | accepted |
| ln-x-9 | u = ln x and v = x, so x ln x - the integral of 1, which gives x ln x + x | wrong, sound | Right method, copied the sign wrong. | accepted |
| x-ln-x-1 | you always pick the second one because the first one goes with dv | right, flawed | Depends on the order they are written. | called flawed |
| x-ln-x-2 | you cant differentiate x so it has to be ln x | right, flawed | False: x differentiates to 1. | called flawed |
| x-ln-x-3 | ln x turns into 1/x and that cancels with the x^2/2 | right, sound | The key idea. | accepted |
| x-ln-x-4 | if dv was ln x dx id already need to know the integral of ln x. x is easy to integrate | right, sound | Valid reason about dv. | accepted |
| x-ln-x-5 | its derivative is 1/x, and turning something into a fraction always makes an integral easier | right, flawed | Fractions are not always easier to integrate. | called flawed |
| x-ln-x-6 | x^2/2 times 1/x is just x/2, easy. other way round i get stuck on the ln | right, sound | Compares both choices correctly. | accepted |
| minus-sign-1 | cause the product rule has two pieces added together and when you solve for one the other goes across and gets a minus | right, sound | The key idea, said casually. | accepted |
| minus-sign-2 | because integrating is the opposite of differentiating so the plus flips to a minus | wrong, flawed | Integration does not flip signs. | called flawed |
| minus-sign-3 | because v du is the area under the x axis so you take it away | wrong, flawed | Nothing here is below the axis. | called flawed |
| snooze-1 | the alarm is really annoying and negative means something unpleasant | right, flawed | Negative means taken away, not unpleasant. | called flawed |
| snooze-2 | snoozing is a bad habit so its negative, and she keeps reinforcing it | right, flawed | Negative does not mean a bad habit. | called flawed |
| snooze-3 | negative reinforcement is when you punish someone, and the alarm is punishing her for sleeping | right, flawed | Confuses reinforcement with punishment. | called flawed |
| snooze-4 | its negative because she is losing time in the morning, and reinforcement because she does it every day | right, flawed | Neither word means that. | called flawed |
| snooze-5 | the noise goes away when she hits it and that makes her hit it more | right, sound | Removal, and an increase. | accepted |
| snooze-6 | something got taken away (the sound) and the behavior went up | right, sound | Uses both definitions. | accepted |
| snooze-7 | its not punishment bc she does it MORE, and nothing was given to her so it cant be positive | right, sound | Valid, by ruling out the others. | accepted / questioned |
| snooze-8 | she likes sleeping in so its a positive thing | wrong, flawed | Positive means added, not pleasant. | called flawed |
| snooze-9 | the noise is removed so negative, and reinforcement because it weakens a behavior | right, flawed | Half right. Reinforcement strengthens a behavior. | called flawed |
| snooze-10 | take away bad noise = more snooze pressing | right, sound | Both parts, very short. | accepted |
| snooze-11 | noise removed so negative, she does it more so reinforcement | wrong, sound | Picked the wrong option. The reasoning names the right one. | accepted |
| snooze-12 | the alarm gets taken away and being woken up is a punishment | wrong, flawed | Punishment is about the behavior dropping, not about feeling bad. | called flawed |
| phone-1 | its negative because losing your phone feels bad, and its punishment because a parent did it | right, flawed | Neither word means that. | called flawed |
| phone-2 | its a punishment and all punishments are negative because nobody likes them | right, flawed | Positive punishment exists. | called flawed |
| phone-3 | phone removed = negative. curfew breaking goes down = punishment | right, sound | Uses both definitions. | accepted |
| phone-4 | they took something so the behavior would happen less and it did | right, sound | Both parts, without the vocabulary. | accepted |
| phone-5 | the phone is removed so negative, and its punishment because the parent did it on purpose to teach a lesson | right, flawed | Half right. Punishment depends on the behavior dropping, not on intent. | called flawed |
| phone-6 | less curfew breaking so punishment, losing something so negative. doesnt matter if the parent was being nice about it | right, sound | Both definitions, and rules out a common confusion. | accepted |
| bell-1 | the dog worked out that if it drools when the bell rings it gets fed, so its been rewarded for drooling | right, flawed | Describes learning by reward, not by pairing. | called flawed |
| bell-2 | dogs naturally drool at loud sounds and conditioned means its a natural reaction | right, flawed | Conditioned means learned. | called flawed |
| bell-3 | its the thing the dog does after being trained | right, flawed | That describes a response, not a stimulus. | called flawed |
| bell-4 | the bell didnt do anything before but after always coming with food it sets off the drool | right, sound | Pairing turned it into a trigger. | accepted |
| bell-5 | food works on its own, the bell only works cuz the dog learned it goes w food | right, sound | Contrasts it with the unlearned trigger. | accepted |
| bell-6 | nobody trained the dog on purpose so its unconditioned | wrong, flawed | Learning does not have to be deliberate. | called flawed |
| bell-7 | its the pavlov thing | right, unclear | Names the study without saying the idea. | questioned |
| bell-8 | after the pairing its the drooling that got conditioned, so the drool is the stimulus and the bell just sets it off | right, flawed | Swaps stimulus and response. | called flawed |
| bell-9 | it was neutral, then it got tied to food. so its learned, and its the trigger not the reaction | right, sound | Explains both words. | accepted |
| ice-cream-1 | they only looked at some weeks. if they had enough data then it would prove it | right, flawed | More data does not turn a correlation into a cause. | called flawed |
| ice-cream-2 | a correlation means the two things have nothing to do with each other | right, flawed | A correlation is a real association. | called flawed |
| ice-cream-3 | ice cream is a food and food cant cause accidents | right, flawed | Judges the topic, not the evidence. | called flawed |
| ice-cream-4 | its hot so ppl swim more AND buy more ice cream | right, sound | Names a common cause. | accepted |
| ice-cream-5 | going up at the same time isnt enough, something else could be behind both | right, sound | The key idea. | accepted |
| ice-cream-6 | youd have to make some people eat ice cream and some not and see if it changes anything. this is just counting | right, sound | Valid: only an experiment could show it. | accepted |
| ice-cream-7 | correlation isnt causation, so this proves ice cream has no effect on drowning | right, flawed | Not proving a cause is not the same as proving there is none. | called flawed |
| ice-cream-8 | hot weather is behind both. whenever two things go up together there has to be a third thing causing them | right, flawed | The first half is right. The rule is false. | called flawed |
| ice-cream-9 | maybe its the holidays and more people are at the beach. you cant tell from this | right, sound | Offers another cause and stays uncertain. | accepted |
| ice-cream-10 | the heat could be causing both so you cant say its the ice cream | wrong, sound | Picked the wrong option. The reasoning says no. | accepted |
| quizzing-1 | because the test will have the same questions you quizzed yourself on | right, flawed | The benefit does not depend on seeing the same questions. | called flawed |
| quizzing-2 | rereading does nothing because your brain cant store words it has already seen | right, flawed | False: rereading helps, just less. | called flawed |
| quizzing-3 | quizzes are faster so you finish studying sooner | right, flawed | Speed is not why it helps memory. | called flawed |
| quizzing-4 | pulling it out of your own head is practice for doing it on the test | right, sound | The key idea. | accepted |
| quizzing-5 | when i reread i feel like i know it but i dont. quizzing shows me what im actually missing | right, sound | Valid: it exposes gaps. | accepted |
| quizzing-6 | its active recall, which works best for visual learners and most people are visual | right, flawed | Learning styles do not explain it. | called flawed |
| quizzing-7 | its harder, and having to dig for it is what makes it stick | right, sound | The key idea. | accepted |
| x-sin-x-1 | v is -cos x so uv is -x cos x. then minus a minus gives plus the integral of cos x | right, sound | Standard method. | accepted |
| x-sin-x-2 | u = x, v = -cos x. so -x cos x plus the integral of cos x, and that integral is sin x | wrong, sound | Right working, wrote the last sign wrong. | accepted |
| x-sin-x-3 | x becomes x^2/2 and sin x becomes -cos x | wrong, flawed | Integrates each factor separately. | called flawed |
| x-sin-x-4 | x times the integral of sin x. the x just waits outside | wrong, flawed | Treats x as a constant. | called flawed |
| definite-2-1 | x e^x - e^x at 2 is 2e^2 - e^2 which is e^2, then take away the -1 you get at 0 | right, sound | Standard method. | accepted |
| definite-2-2 | x e^x - e^x is e^2 at 2 and -1 at 0, top minus bottom | wrong, sound | Right method, lost a sign when subtracting. | accepted |
| definite-2-3 | x e^x - e^x at 2 is 2e^2 - e^2 = 3e^2. at 0 its -1 so add 1 | wrong, sound | Right method, added instead of subtracting once. | accepted |
| definite-2-4 | x e^x - e^x is e^2 at 2. starting from 0 adds nothing | wrong, flawed | The lower limit still matters: it gives -1. | called flawed |
| definite-2-5 | you just put the 2 into x e^x | wrong, flawed | Evaluates the function and never integrates. | called flawed |
