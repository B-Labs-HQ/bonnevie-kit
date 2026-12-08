# 0004: Keep warm is back, with a cost warning and a break-even stop

Date: 2026-12-08. Decided by: Miggy (the ask), Claude (the numbers and the stop). Status: accepted, pending Miggy's look

## Context
The first build left keep warm out of the Cache Clock: a ping re-reads the whole chat, and keeping a chat warm for long costs more than letting it go cold once (DESIGN.md, v0.1.0). A person using the kit then reported never seeing a Keep warm button. Miggy: "examine the core purpose of the mod from Ben's version so you know how the cache clock should be working. There should be an auto keep warm button as well with a warning telling them that if it keeps warm for more than x amount of times then it will cost you more than just letting it go."

Ben AI's cache clock has one Keep warm switch: once on, it pings about 45 seconds before each cold, and stops after 30 pings, 2 hours, 3 failed pings, or the person's next message. It also reads the cache lifetime (5 minutes or 1 hour) from the chat's transcript, where ours assumed 5 minutes.

## Options
1. Leave it out and explain why in the Mods tab. Cheapest, but the clock then only watches the cache die, and the person asked for the button.
2. One Keep warm switch that repeats, as in Ben AI's. Simple, but 30 pings on a 5 minute cache is well past the point where it costs more than going cold, and nothing tells the person.
3. Two buttons. Keep warm sends one ping now. Auto repeats, shows the cost before it starts, and stops at the break-even count.

## Decision
Option 3. The break-even count comes from the price list: a ping is a cache read (0.1x the input price), going cold swaps that read for a cache write on the next message (1.25x at 5 minutes, 2x at 1 hour). That gives 11 pings at 5 minutes and 19 at 1 hour. The band says it before Auto starts ("past 11 pings (about 45 min) it costs more than going cold once") and Auto stops there by itself. Stopping, not only warning, is Claude's call: past that count every ping is a loss, and Auto runs while nobody is watching. Pressing Auto again starts a new count, so the person can still go past it on purpose.

Auto also stops when the person sends a message, when the clock is hidden or off, after two failed pings, and when a ping finds the cache already cold (the clock was wrong about the lifetime, and a second full re-write would cost more than everything saved). The clock now reads the lifetime from the chat's replies, because the break-even count and the ping timing both depend on it.

## Consequences
Keep warm spends the person's tokens or plan limits while they are away, which is why it is never on by default and never runs with the clock hidden. The Mods tab has a Keep warm choice: Buttons (the default), Auto after every reply (each reply starts a fresh count, the same break-even stop, the warning printed under the choice), or Off. The numbers are list-price ratios and will need changing if the prices do (`READ_X`, `WRITE_5M_X`, `WRITE_1H_X` in `hooks/features/cacheclock.tsx`).

Decision 0001 made the kit a clean-room build, written from our own spec without reading Ben AI's code. For this feature Miggy asked Claude to read Ben AI's cache clock to learn how it behaves. The code here was then written for the kit: the one-ping button, the warning, the break-even stop, the stop on a cold ping, the timing and the 5-minute-first lifetime rule are ours, and no code was copied. The idea of pinging through a fork before the cache goes cold, and of reading the lifetime from the transcript, is Ben AI's; the README credits Ben AI for the cache clock.
