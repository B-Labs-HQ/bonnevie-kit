# 0003: The Helpers mascot is the BonnevieLabs AI star

Date: 2026-12-08. Decided by: Miggy (the ask), Claude (the design). Status: superseded by 0010 (the office replaced the cards; the star stands in the lounge)

## Context
Miggy wanted the helper cards to carry "a JMBL inspired icon, not the logo but its mascot". BonnevieLabs had no mascot on file. The closest thing is the star on the team cards: BonnevieLabs' AI, drawn bursting out of the b.

## Options
1. A new character drawn from scratch: more personality, but nothing the brand already uses, and the design rules ask for monochrome, quiet, no emoji.
2. The AI star, simplified to six uneven rays: already ours, reads at 16 px, and a helper is a small piece of that same AI at work.
3. The b. itself, animated: ruled out, Miggy said not the logo.

## Decision
Option 2. Working: the star turns 18 degrees and breathes (scale .86 to 1, glow .15 to .6) over 2.4 s, in warm silver. Done: still, grey. Failed: tipped 24 degrees, smaller, faded. Motion is CSS inside the SVG, so it runs where the desktop draws the SVG as an image, and stops under reduced motion. Animation only marks real work, as the design rules ask.

## Consequences
The terminal shows no mascot (it has no Svg). If Miggy wants more character later, the shape lives in one file, `hooks/kit/mascot.ts`.
