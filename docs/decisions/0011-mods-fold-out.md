# 0011: The Mods tab folds each mod's settings away

Date: 2026-12-10. Decided by Miggy, built with Claude.

## The problem

The Mods tab showed every setting of every mod at once: 79 rows in a pane that shows 42. On the desktop, after a click on
a switch, the pane crept upward one row at a time with no input, and once made it impossible to reach the bottom.
Roughly ten fixes aimed at the scrolling itself failed. An in-memory trace finally showed each phantom move landing 15
to 35 ms after the band above the prompt redrew (once a second, for the Cache Clock countdown), always as a lone
one-row move. The desktop app stamps those moves as the person's own and sends no pointer, so the kit cannot reliably
tell them apart from a real wheel notch.

## The fork

Miggy: *"I still think we should reformat the settings menu so that we don't have to deal with the scrolling bar at all."*
Two shapes were offered:

1. Separate pages, iPhone Settings style: the list, and a page per mod with a back link.
2. Fold-out: one row per mod; a click on a mod's name folds its settings out under it, one mod at a time.

Claude recommended pages, because a fold-out near the bottom can still push the tab past one screen. Miggy chose
**fold-out** ("lets go with the second option").

## What was built

- Each mod is one row: name (with ▸ / ▾ when it has settings), ?, the token label, and its on/off switch.
- Clicking the name folds that mod's settings out; clicking it again, or another mod, folds it away. Only one is open.
- An off mod has nothing to fold out; its name is plain text.
- The list has no gaps between mods, so eleven rows, the dividers and one open mod fit the pane.
- Removed: every scroll filter, the remount key and the temporary trace. The pane scrolls plainly if it ever needs to.

## Trade-off

If a large mod is open near the bottom of a short window, the tab can still pass one screen, and the creep could come
back there. If it does, the pages layout is the fallback.
