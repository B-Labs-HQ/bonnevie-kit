# 0002: Follow the system's light and dark; one b. mark in the pane

Date: 2026-12-08. Decided by: Miggy. Status: accepted

## Context
The pane was painted a fixed warm black and every card carried a grey b. mark. Miggy: *"i think we should just have a small b logo on the right of the nav bar then remove the logo from anywhere else for the sidebar interface. (we still keep it in the bars above the prompt box) ... the background instead of being black everywhere it would be smart to follow light if the users system is light (then use the normal blue b logo) apply this to the bar above the prompt box aswell"*.

## Decision
- The pane sets no background, so the host's light or dark shows. Glass cards use neutral grey at low alpha.
- One b. mark, at the right of the tab strip. Removed from the Tasks and Helpers cards. Bands above the prompt keep it.
- The mark is an SVG that switches on `prefers-color-scheme`: the blue mark on light, the grey 45% mark on dark. Shapes drawn in SVG (hairline, task rings) switch from silver to a deeper warm grey on light. Accent text uses the host's text colour.

## Consequences
The silver accent on text is gone (it was unreadable on white), so "active" text is weight and colour of normal text. SVG follows the system scheme, not an app-only theme override; untested if the two differ.
