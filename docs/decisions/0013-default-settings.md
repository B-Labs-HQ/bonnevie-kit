# 0013: What is on and off on a fresh install

Date: 2026-12-10. Decided by Miggy.

| Mod or setting | Default |
|---|---|
| Open on start, Updates, Screen Share, Cache Clock, Lessons, Handoff, Helpers, Tasks | On |
| Refine | On |
| Refine → Polish short prompts | Off |
| Refine → Structure from | 150 words (was 120) |
| Think | Off |
| Phone Alerts | Off |

Miggy listed each one in chat. Think and Phone Alerts are opt-in: one spends tokens on suggestions, the other needs a
Telegram bot set up first.

## How

`Feature.offByDefault` (Think, Phone Alerts). The switch file stores only choices that differ from the default:
`"think": true` once turned on, nothing once turned back off. `brief:polish` defaults to 0, `WORDS_DEFAULT` is 150.
Existing installs keep every choice they saved; where nothing was saved, the new default applies. Before 1.0.0 an on
switch was never saved, so the new default would have turned Phone Alerts off for people already using it: a set-up
bot with no saved switch is saved as on, once, at the next chat start. Think follows the new default (off).
