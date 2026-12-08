# BonnevieLabs™ Kit: design

Authors: Miggy (BonnevieLabs™) and Claude. Created 2026-12-08. Last updated 2026-12-08.
Status: live (v0.1.0)

## What it is and why it exists

One Claude Code plugin that anyone can drop into their Claude. It bundles everything Miggy uses daily: Claude's task list, subagent cards, a thinking lens, handoffs to a fresh chat, prompt briefs, rules from corrections, phone pings, a cache clock and screen-share masking. Everything shows in **one pane** that blends into Claude.

Miggy, 2026-12-08: *"the whole thing should be packaged as bonnevie labs claude help tool ... all of the mods and design should be packaged in to one thing that we can have anyone just drop into their claude and install"*. It will be given away on the website and at seminars.

**Clean-room rule.** The ideas came from Ben AI's mod pack (credited in the README). That pack wasn't published under an open-source licence, so none of its code is used. Builders never opened that pack's source. Our own earlier mods (ping, think) and the shared look are ours to reuse. Decision 0001.

## How it works

```
plugins/bonnevie-kit/
  .claude-plugin/plugin.json      name "bonnevie-kit"
  hooks/hooks.json                one module: ./register.tsx
  hooks/register.tsx              polls the switch file once, then calls each feature's registerX(on)
  hooks/kit/brand.ts              look: INK 'text', MUTED 'inactive', ACCENT #CFCAC2, glass, b. mark, hairlines
  hooks/kit/config.ts             config folder, the shared switch file, isOn/isManual/isHidden/flip
  hooks/kit/features.ts           the feature list (titles, one-line descriptions, commands)
  hooks/features/<feature>.tsx    one file per feature, exporting registerX(on: On)
  types/index.d.ts                $.state contract, one block per feature
```

- **One plugin, one module.** `hooks.json` takes one path, so `register.tsx` composes the features. Every feature's state lives under the plugin name `bonnevie-kit`, with keys prefixed by the feature id (`tasksPlan`, `helpersList`, ...). Declare each key in your block of `types/index.d.ts`.
- **Switches** (`<config>/mods/switches.json`, where `<config>` is `CLAUDE_CONFIG_DIR` or `~/.claude`): `"<id>": false` means off, `"<id>:hidden": true` means hidden, `"<id>:mode": "manual"` means manual. Absent keys mean on, shown and auto. `register.tsx` polls the file every 3 s and redraws on a change. Features read `isOn(id)`, `isManual(id)` and `isHidden(id)` from `kit/config.ts` whenever they draw or act.
  - **Off:** the feature draws nothing, injects nothing, sends nothing. Its command replies "<Title> is off. Turn it on in the Mods tab."
  - **Manual:** it never offers or acts by itself; its command still works.
  - **Hidden:** it stays on but out of sight.
- **One pane: the hub.** The pane id is `bonnevie` and its title is `BonnevieLabs`. It has three tabs inside it: **Tasks · Helpers · Mods**. The hub (`features/hub.tsx`) draws the frame and the tab strip, and calls `renderTasksTab(ctx)` and `renderHelpersTab(ctx)`, which `tasks.tsx` and `helpers.tsx` export. The Mods tab lives in hub.tsx. `/kit` opens the hub. `/todo` opens it on Tasks, `/helpers` on Helpers, and `/mods` on Mods.

## The look (BonnevieLabs™ design preferences)

- **Glass experiment for the hub** (Miggy 2026-12-08: *"lets experiment w/ the liquid glass soft corners design"*):
  - The pane paints no background of its own (since 2026-12-08, decision 0002): it takes the host's, so it follows the system's light or dark. Cards are neutral grey at low alpha, which reads on both.
  - Each section is a card: `backgroundColor={GLASS_BG}`, `borderStyle="round"`, `borderColor={GLASS_EDGE}`, `paddingX={1}`, with space between cards.
  - The tab strip is the three tab names as quiet buttons. The current tab is a glass pill in `ACCENT_TEXT` (the host's text colour); the others are `MUTED`. The b. mark sits once, at the right end of the strip, and is not repeated inside the cards.
  - Real blur isn't available to mods, so this is glass-look.
- **Bands above the prompt stay native:** one quiet line, the b. mark (`markSvg(14)`, desktop only: the grey mark on dark, the blue mark on light), the label in `INK` at medium weight, details in `MUTED`, a 2 px silver hairline for progress, and quiet text buttons.
- **Everywhere:** no emoji, no status dots, no coloured hues. Silver `ACCENT` goes only on the active part. Copy is short and plain; an empty state is one grey line.
- **Text size:** `size="footnote"` for text, `size="caption"` for small labels.
- **Surfaces:**
  - **Desktop:** `Svg` is available; use theme keys for text colour.
  - **Terminal:** no Svg. Use `dimColor` for muted text and box-drawing hairlines (`hairlineText`).
- **Buttons:** in the Mods tab, buttons are outlined (`variant="secondary"`) and the label is the state (On/Off, Auto/Manual, Shown/Hidden).

## Features (behaviour spec)

### tasks (Tasks)
- **Plan tool:** a tool named `plan` (`$.tool.register`) for Claude's to-do list. Input: `title` (optional, a few words) and `steps` (an array of `{ text, status: pending | in_progress | completed }`); the whole list is sent each time. The tool's description tells Claude to call it first for any task of 2 or more steps, with every step and the first one in_progress, then send the full list again as each step finishes, and to mark the last step completed before answering.
- **Prompt section:** add a short section (`prompt.compose`, scope session) saying the to-do list is this tool. When the feature is off, add no section, describe no tool and refuse calls with the off line.
- **Other sources:** also mirror the built-in `TodoWrite` tool's list when Claude uses that.
- **Storage:** keep the plan per chat in `$.state` (`tasksPlan`). Also write it to `<config>/mods-state/plan-<session id>.json` so it survives a reload.
- **Nudges:** one quiet nudge through tool.call's additional context. When Claude has made 3 or more tool calls in a turn with no plan, say once: "Tasks: no plan yet. Call plan with every step, so the user sees your progress." When the plan hasn't changed in 8 tool calls and a step is in_progress, say once: "Tasks: the plan has not changed in a while. If a step finished, call plan with the full list now." At most one nudge per kind per turn. None in manual mode.
- **Band above the prompt:** auto mode, shown, while a plan has unfinished steps. The b. mark, the plan title (INK, medium), "· 2 of 5" (MUTED), then the hairline. Hidden when finished or empty. Manual mode: no band unless `/todo` was used in this chat.
- **Tasks tab** (`renderTasksTab(ctx)`): a glass card with:
  - Header: the b. mark, the plan title and "2 of 5" on the right.
  - The hairline.
  - One row per step, each with a small line icon from an inline SVG: a muted check for done (text muted and struck through), a silver ring with a soft glow for in progress (silver text, medium), a faint ring for pending (INK).
  - With no plan: "No to-do list yet."
  - The pane opens by itself the first time a plan appears in a chat (auto mode, shown).

### helpers (Helpers)
- **Watching subagents:** watch the subagent tool calls (the `Agent` tool and any task/agent events the engine exposes; grep the types for `agent`). Each subagent becomes a card: description, agent type, model, status (running, done, failed), elapsed time, tokens and cost when known, its last 3 steps (the tool calls it made, in plain words), and a count of all steps.
- **Card look:** each card is glass. A live card has a silver title and a silver hairline that moves with its step count. Done and failed cards are muted; a failed card says "Failed · N steps". There are no coloured borders. Each card's title row starts with the mascot (`hooks/kit/mascot.ts`, 16 px, desktop only): a small silver star drawn from the star BonnevieLabs uses for its AI. While the helper works the star slowly turns and breathes with a soft glow (2.4 s, CSS, so it runs as an image; still under reduced motion). Done, it rests in grey. Failed, it tips over and fades. See decision 0003.
- **Grouping:** cards are grouped as "Running · N" and "Finished · N" in muted caption headers. The header line reads "N subagents" and "Cost $0.42 · Tokens 34k · Time 1:05" in MUTED.
- **Opening:** the pane opens on the Helpers tab when the first subagent of a turn starts (auto, shown). Manual mode: never by itself.

### think (Think)
- **Port** our earlier think mod into `features/think.tsx` plus `features/thinkers.ts`. Keep its behaviour, look and `/think` command.
- **Switches:** off and manual come from `kit/config.ts`. In manual, no automatic lens, but a pinned or one-message thinker still applies.
- **State:** keys become `thinkMode`, `thinkOnce` and `thinkIsPicking`.

### ping (Ping)
- **Port** our earlier ping mod, made portable. It must work for anyone, not only Miggy.
- **Telegram setup:** the person's own Telegram bot. Setup goes through `userConfig` options in plugin.json, or a `/ping setup` flow that saves the bot token and chat id with `$.store` and explains how to get both (BotFather, then send the bot one message, then `/ping setup` finds the chat id). See reference.md `userConfig`. Send with the Telegram Bot API over HTTPS, using whatever network call the engine offers (grep the types for `fetch`, `http`, `net`); if none exists, use `$.process.run` with `curl`.
- **No hard-coded paths:** nothing machine-specific (no local script paths, no fixed time zone; use the person's local time).
- **Tools for Claude:** keep `notify`, `offer` and `remind`. For `remind`, if scheduling isn't possible without a daemon, drop it and say so in the README.
- **Switches:** off and manual work exactly as in the jmb-mods version.

### cacheclock (Cache Clock), hidden by default
- **What it tracks:** when the last model response finished, and the prompt-cache lifetime. Find what the engine exposes about cache TTL or usage (grep the types for `cache`, `usage`, `ttl`); the default is 5 minutes.
- **Warm band:** the b. mark, "Cache" (INK), "· 4:30" (MUTED), and a 48 px hairline for time left. The time turns silver in the last minute.
- **Cold band:** "Cache · cold 3 min ago · 182k to re-read" (the context size, when known), with a quiet "Hand off" button (runs the handoff feature) and Hide.
- **Keep warm:** only if the engine offers a cheap way to touch the cache. If not, leave it out and say so in DESIGN.md.
- `/cacheclock` shows or hides it.

### handoff (Handoff)
- **Offer:** when the context reaches the threshold (default 250k tokens, or 80% of the model's window when known), a band offers "Context · 262k" with quiet "Refresh" and "Hide" buttons. Manual mode: no offer; `/refresh` still runs it.
- **Refresh:** writes a handoff of the whole chat with a model call:
  - Contents: goal, what's done, what's left, decisions, files touched, open questions, next step.
  - Saved to `<config>/handoffs/<yyyy-mm-dd-hhmm>-<slug>.md`, with a draft saved first so nothing is lost.
  - The band shows progress as one hairline and a short step name ("Reading the chat", "Writing", "Saving").
  - When ready: "Handoff · ready · N words", with Copy, New chat (start a fresh session with the handoff as its first prompt, if the engine allows; otherwise copy it and tell the person to paste), Open and Close.
  - Every run is logged to `<config>/handoffs/handoff.log`.
- **Tool:** a `refresh` tool lets Claude start it when the person asks.

### brief (Brief)
- **Auto mode:** on `prompt.submit` of a long, loose prompt (about 120+ words, no clear structure), use the engine's question dialog to ask "Shape this into a brief first?" (yes / no).
  - On yes, ask up to 3 short questions about real gaps or clashes (a small model call decides them), then put a four-part brief in the prompt box for the person to check and send: **The job · Why · Guardrails · Done means**.
  - Never change the prompt without a yes.
- **Manual mode:** no offer.
- **`/brief <text>`:** shapes that text. `/brief` alone shapes the next prompt sent in this chat, then disarms.

### rules (Rules)
- **Detecting corrections:** on `prompt.submit`, find when the person is correcting Claude ("no, don't…", "I told you…", "stop doing…", "always…/never…"). Use a cheap model call or a heuristic plus a model call to draft one short, general rule from it.
- **Auto band:** "Save as rule · <rule>" (MUTED rule text), with quiet buttons:
  - **Everywhere:** append `- <rule> (added YYYY-MM-DD)` under a `## Rules from corrections` heading in `<config>/CLAUDE.md`, creating the heading if missing and never duplicating a rule.
  - **This project:** the same, in `./CLAUDE.md` of the session's working folder.
  - **Skip.**
  - After saving: "Saved · ~/.claude/CLAUDE.md" with a quiet Open.
- **Manual mode:** no band by itself. Keep the latest draft; `/rules` shows the band for it, or replies "No correction to save yet."

### screenshare (Screen Share)
- **`/screenshare`:** toggles masking for this chat. While it's on, what the transcript *draws* covers emails, phone numbers, money amounts and personal names with neutral grey bars (the same length, no colour). Claude still reads the real data, so mask at the drawing layer, never the conversation.
  - Find the right render hook in the types (tool rows, messages, Markdown).
  - Names: the person's contacts aren't known, so mask capitalised two-word names next to cues ("Mr", "Ms", "Dear", "from", "to", "with"), plus a list in `$.store` the person can add to with `/screenshare add <name>`.
- **Band while on:** the b. mark, "Screen share" (MUTED), "on" (ACCENT), and a quiet "Turn off".

## Where things live
| What | Where | Notes |
|---|---|---|
| Source + marketplace | `~/Projects/bonnevie-kit` | GitHub: `JMB-Labs/bonnevie-kit` (to create) |
| Installed copy | `~/.claude/plugins/cache/bonnevielabs/bonnevie-kit/<version>` | never edit |
| Switches | `<config>/mods/switches.json` | shared with every chat |
| Plans | `<config>/mods-state/plan-<session>.json` | |
| Handoffs | `<config>/handoffs/` | |

## Why it is built this way
- One plugin instead of ten: one install, one pane, one look (Miggy).
- A clean-room rebuild instead of redistributing Ben AI's code: that code isn't openly licensed (decision 0001, Miggy: "yes rebuild our own").
- Glass hub, native bands: Miggy asked to experiment with glass in the pane, while bands sit in Claude's own flow and stay native.

## Known limits and accepted risks
- Glass is a look only (no blur).
- Each feature's own limits are filled in by its builder.
- **think:** in auto, each qualifying message (8+ words, typed by the person) carries the whole roster, about 450 tokens; a pinned thinker about 120; off is zero. The model decides whether a lens fits, so auto can miss; `/think <name> <question>` forces one. The reply opener `🧠 <Name>` is model-facing text, not kit UI. Store keys: `think:default`, `think:mode:<session>`.
- **ping:** `remind` was dropped. A reminder that fires after the chat closes needs a scheduler running outside Claude Code, and the kit ships no daemon. Tools kept: `notify` and `offer` (`mcp__bonnevie-kit__*`).
- **ping setup:** `/ping setup <token>` saves the token and chat id in the plugin store on this computer, as plain data. The `pingBotToken` userConfig field keeps it in secure storage instead. Typing the token in `/ping setup` also leaves it in that chat's transcript. Finding the chat id uses `getUpdates`, which fails for a bot that has a webhook set; `/ping setup <token> <chat id>` covers that case. Phone texts are plain, with no emoji.
- **cacheclock, what it measures:** the time is the end of the main thread's last turn (`turn.complete`, main loop only; a turn's last request is its last response). The lifetime is 5 minutes: the engine names the cache TTL (`cache_ttl`, 5m or 1h) only on a model switch, so the clock picks it up then, and `/cacheclock ttl 1h` sets it by hand (kept in the plugin store). A resumed chat is seeded from the classic SessionStart `seconds_since_last_response`. "182k to re-read" is `$.session.usage().context.tokens`, the input the last response was answered over. A turn whose usage shows no cache read or write hides the clock (caching is off). The band stays away while a turn runs. The countdown is an estimate from the client's side: the API's own expiry is not visible to mods.
- **cacheclock, no keep-warm:** left out. The only way a mod can touch the main thread's cache is `$.model.fork`, which re-reads the whole context as a cache read (about a tenth of the input price) plus a reply, and counts against the person's plan limits. At 182k context that is roughly the cost of a cold re-write every 10 to 12 touches, so keeping a chat warm for an hour costs more than letting it go cold once. Not cheap, so not built.
- **handoff, threshold:** 250k tokens, or 80% of the model's window when that is lower (160k on a 200k model). On a 1M window it stays at 250k rather than 800k, which is the point of handing off early.
- **handoff, reading the chat:** the handoff is written by `$.model.fork`, which re-asks the main thread's last request from the prompt cache at the session's own model and effort, so it can take a while at high effort and costs a cache read of the context. Before the first response, after `/clear`, or when the fork fails, it falls back to `$.model.complete` over the transcript as text (`$.session.messages()`, newest 4096 entries, cut to the last 300k characters): tool results are not in that text, only tool names. The draft written first holds the first and latest request and the files edited (from Edit/Write/MultiEdit/NotebookEdit calls), not a summary.
- **handoff, New chat:** the engine has no call that opens a new session with a prompt. New chat runs `/clear` (the old chat stays in history and can be resumed) and then submits the handoff as the first prompt. Where `/clear` can't be run from a mod, it copies the handoff and says to paste it into a new chat.
- **handoff, Open:** opens the file with the system opener (`open` on macOS, `start` on Windows, `xdg-open` elsewhere, picked from the home folder's shape); where that fails it shows the path. Links in the band can't do it: the desktop app opens only https links from mods.
- **handoff, Hide and Close:** hide the offer for the rest of this chat. A `/compact` brings it back. The `refresh` tool (`mcp__bonnevie-kit__refresh`) waits for the whole run and returns the path.
- **brief, command name:** Claude Code ships its own `/brief` and refuses a plugin registering that name, so the command is **`/shape`** (`/shape <text>` shapes that text, `/shape` alone shapes the next prompt). `kit/features.ts` still lists `/brief` for the Mods tab and needs that one word changed.
- **brief, how the hold works:** on Yes the prompt is dropped (the engine shows the drop line "Brief: shaping your prompt...") and the brief is written to the box with `$.prompt.fill`; if the box already holds a new draft the brief is appended under it. If the box can't take it, the brief goes to the clipboard with a toast. Any failure puts the original prompt back in the box. Prompts with pasted images or files are never offered (a drop would lose them). The offer counts words (120+) and treats 3+ list items, headings or labelled lines as structured. Questions: one `haiku` call; the brief: one `sonnet` call. Each question is the engine's dialog with 2-3 model-written options plus its own free-text Other.
- **rules, detection:** a regex for correction phrasing ("no", "don't", "I told you", "stop doing", "always/never", "you forgot", "not what I asked", "from now on"...) gates one `haiku` call that sees the correction and the last assistant reply and drafts the rule, or answers NONE. Drafting runs after the prompt is in, so it never delays the turn. Corrections phrased without those words are missed. Duplicates are matched on letters and digits only, case-insensitive, within the section. The date is the machine's local date. **Open** uses the system opener (`open`, `xdg-open`, `cmd /c start`), as handoff does; desktop links from mods open only https.
- **screenshare, what is covered:** prompts (`UserMessage`), replies (`AssistantMessage`), slash-command output (`CommandOutput`), tool rows and results (`ToolUse` input and output, `ToolResult` output, every string inside them). Not covered: the one-line counts of folded tool groups (`ToolGroup`), the question dialog, toasts, the status line, other features' bands and the hub pane (subagent descriptions, plan steps), the prompt box while typing, and anything outside the transcript. The bars are `▒` characters: a text rewrite can't set colour, and a medium shade reads as neutral grey on light and dark themes. Detection is pattern-based: emails; phone numbers with `+`, brackets or grouped digits (dates, versions, IPs and ids are left alone); amounts with a currency sign or code; names after Mr/Ms/Dr/Dear/Hi or two capitalised words after from/to/with/cc/by (which also covers some product names); and the person's own list (`/screenshare add|remove <name>`, kept in the plugin store, shared by every chat). Masking is per chat and starts off. A name typed after `add` is masked in the command's echo row.

## Testing and recovery
`claude plugin validate plugins/bonnevie-kit` and `claude plugin test plugins/bonnevie-kit`. Each feature has `hooks/features/<feature>.test.tsx`, which covers on, off, manual and the main flow on desktop and terminal.

## Decisions
- 0001 Rebuild our own, one plugin (2026-12-08, decided by Miggy)

## Change history
- 2026-12-08: created. v0.1.0 built by four parallel builders from this spec (clean room), 143 tests pass. `/brief` became `/shape` (Claude Code ships its own /brief). Helper cost shown as an estimate (~$). Published on GitHub.

## v0.1.3 changes

- The b. mark in the tab strip is bigger (24px), and cards have more padding (2 across, 1 down) so text no longer hugs the edge.
- New Mods switch, "Open on start" (on by default): a new chat opens the pane beside the chat without `/kit`. Turn it off in the Mods tab.

## v0.1.4 changes

- Brief briefly offered less (300 words, one No silences the chat); undone in v0.1.5.

## v0.1.5 changes

- Brief ignores tagged blocks (pasted or injected context) and [Image] lines when counting words, so a short ask is not offered a brief. The offer stays at 120+ words and asks every time a brain dump comes in.
