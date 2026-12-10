# 0008: Polish coaches the wording of short prompts

Date: 2026-12-10. Asked for by Miggy; options and recommendation by Tars; Miggy chose. Status: accepted

## Context
Miggy: "please add a mod that uses a cheap haiku to reword short prompts the purpose is so that I become more
grammatically correct an eloquent and articulate. just not sure how it will overlap with the current shape mod. wdyt?"

The goal is the person's own writing, not the prompt. Inverting it, the ways it fails: an autocorrect that quietly fixes
every prompt teaches nothing; a check between the person and Send on every message is a delay felt dozens of times a
day; a model "improving" wording can change the meaning; and two mods offering on one prompt is noise.

## Options
1. Coach after send: the prompt goes exactly as typed, with no delay; a moment later the band shows a better wording
   and a one-line reason.
2. Fix before send: hold each short prompt for a moment and put the better wording in the reply box to send.
3. Both, coaching by default, with a choice in Mods.
On scope: speak only when there is something to fix, or rewrite every short prompt.

## Decision
Option 3, and only when there is something to fix (Miggy picked both from the options). Polish acts only below Brief's
"Offer from" length (120 words by default), so a prompt is Brief's or Polish's, never both. It skips replies under 3
words and anything with code. The model (haiku) is told to keep meaning, tone, length and every name, path, number and
command; it answers "ok" when the message is already clear. In "Before you send", the wording it put in the box goes
as is when sent, without a second check.

## Consequences
- One cheap model call per short prompt while on (a fraction of a cent each); nothing is sent to the model in manual
  mode until `/polish`.
- The tip is drawn in the band until the next prompt or "Got it".
- New: `features/polish.tsx`, `POLISH_WHEN` in `kit/features.ts`, a Polish row in Mods.

## Revised 2026-12-10, same day
Miggy, after trying it: "we can combine structure and polish together. So like from 0 to X amount of words, it just
polishes the prompt... if it's longer, then it needs to structure it" and "polish should be always before you send...
I don't like that there's like a polish thing above the prompt box. It's just like it's useless."
So Polish is no longer its own mod and has no band or coaching choice: it is the short-prompt half of **Refine** (the
`brief` feature), always before send, with one switch ("Polish short prompts") and the shared "Structure from" bar.
