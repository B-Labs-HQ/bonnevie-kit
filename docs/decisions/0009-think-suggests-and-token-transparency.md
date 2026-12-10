# 0009: Think suggests a thinker; every model-using mod shows its tokens

Date: 2026-12-10. Asked for by Miggy (as a Structure brief); built by Tars. Status: accepted

## Context
Miggy: "For 'think,' I don't want it to run automatically on a prompt. Instead, if you detect a problem we're working
through, it should auto-suggest something like 'Do you want to use a thinker for this problem?' It shouldn't be super
sensitive... I then click the suggested thinker, or I can pick a different one. Every mod that uses the API should be
transparent about its token cost... a note, not exactly a warning, saying that it uses tokens." Why: "I want to stay in
control of when API tokens get spent and to see what they cost." Also: "make 0 polish everything".

## Decision
- **Think, auto mode:** no lens is ever added by itself. A prompt of 15+ words of the person's own, with two separate
  signals (a question mark, or cue words for a bug, a decision, a risk, an explanation, odds, a plan, another party,
  an assumption), gets the engine's own dialog: "Use a thinker for this problem?" with the best fit first, two more,
  and "No thanks" (Other lets the person type any thinker). A pick rides with that message only. After a suggestion,
  the next 5 prompts are left alone. Detection is word matching, not a model call, so spotting costs nothing.
- **Order:** Think runs after Refine (hooks nest in registration order), so Polish holds a prompt first and Think asks
  only on what actually goes out; it does not ask on a prompt Structure just offered on.
- **Tokens:** every mod that calls the model says what it used, after it runs, in one plain line: Polish (in its
  hold message, or a toast when nothing needed fixing), Structure, Lessons, Handoff and Keep warm (toasts). Think
  shows "<name> adds about N tokens to this message" when picked (about 200; its note rides with the main turn).
  Mods shows a quiet "Uses tokens: ..." line under each of those mods. Informational, never a warning.
- **Refine's bar at 0** ("never"): Structure never offers; every prompt of 3+ words is polished.

## Consequences
- The kit's earlier "auto" lens (a roster note on every real question) is gone.
- Keep warm's line counts cache reads, so it reads large ("182k tokens, mostly cheap cache reads"); the saving
  percentage beside it is the cost that matters.
- New: `kit/tokens.ts`; `tokens` on a Feature in `kit/features.ts`; `suggestFor` and `noteTokens` in `thinkers.ts`.

## Revised 2026-12-10, same day
Miggy: "the cache clock uses tokens each time it keeps the cache warm. That's misleading... its whole purpose is to
keep costs down", and "you don't need to explain more than you need to. Just put uses tokens beside the question
mark... In red". So the Mods notes became a short red "Uses tokens" beside the ?, with "Saves tokens" in green on
Cache Clock, and Keep warm's line leads with the saving.
