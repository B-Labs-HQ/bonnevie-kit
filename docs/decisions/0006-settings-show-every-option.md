# 0006: One band, settings that show every option, and cache costs as a share

Date: 2026-12-09. Asked for by Miggy; designed by Tars. Status: accepted

## Context
Miggy, looking at v0.1.7's Mods tab and cache clock: "cache clock should be auto shown I think its off by default, I dont
really get the UI for keep warm, I just click it and the timer restarts but i dont really know whats happening. the auto
button is not really clear it looks like its on but its an option pala. also it when is the auto supposed to ping? it
should show the user how much it costs to ping & how much they will be saving by keeping it warm vs cold but just subtle
info no long sentences or explanations", and of the Mods page: "it looks so messy and hard to understand". Then, on
seeing the stacked bands: "if there are multiple mods on then there should just be one b logo and an interface better
than this bro", and on the first build's dollar figures: "better to use percentages rather than dollar figures because
atleast tis can be accurate".

## Options
1. Keep one button per setting, labelled with its state, and add explanations. More text, the same ambiguity.
2. Show every option of a setting in a row, the current one lit, like a segmented control. A state can no longer be
   mistaken for an action, and no explanation is needed.
For the band: keep one line per feature, each with its mark, or one band with one mark and each feature as a segment.
For the cost: dollars read off the session's cost ledger (built first, then dropped: a turn's cost can include a
subagent's, and a subscription's dollars are not what it pays), or a share of going cold from token counts alone.

## Decision
Option 2 for the Mods tab, with settings hidden while a feature is off and descriptions cut to one short line. One band
above the prompt: a row per feature, stacked, one b. mark beside the stack (Miggy chose this from three mockups, after
rejecting a single line). The cache clock is shown by default. The
keep-warm buttons say what they do ("Keep warm", "Auto"), a ping says what it did, and the band shows a ping's
saving as "saves N%" against going cold (Miggy's pick of three), Auto's next ping time, and what Auto still saves.

## Consequences
The share is exact for the price ratios (cache read 0.1x, write 1.25x or 2x, output 5x) on every model and plan, and
needs no price table. It says nothing about money or plan limits, which a mod cannot see. Every feature's band now
goes through `kit/band.tsx`; a new feature with a band adds a `<feature>Band` export and one line there. Not yet seen
in a live chat: the band and the Mods tab on screen.
