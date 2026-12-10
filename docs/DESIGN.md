# BonnevieLabs™ Kit: design

Authors: Miggy (BonnevieLabs™) and Claude. Created 2026-12-08. Last updated 2026-12-08.
Status: live (v0.1.0)

## What it is and why it exists

One Claude Code plugin that anyone can drop into their Claude. It bundles everything Miggy uses daily: Claude's task list, a pixel office of subagents, a thinking lens, handoffs to a fresh chat, prompt briefs, rules from corrections, phone pings, a cache clock and screen-share masking. Everything shows in **one pane** that blends into Claude.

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
- **Bands above the prompt stay native:** one quiet line, the b. mark (`markSvg(14)`, desktop only: since 2026-12-09 one warm mid-grey #8E8B85 recolour of the original grey mark, the same on light and dark; it used to switch on the system's colour scheme, which is not Claude's theme, so with the app light and the Mac dark it vanished), the label in `INK` at medium weight, details in `MUTED`, a 2 px hairline for progress (fill `ACCENT_DRAWN` #ADA89F, the same on light and dark for the same reason), and quiet text buttons.
- **Everywhere:** no emoji, no status dots, no coloured hues. Silver `ACCENT` goes only on the active part. Copy is short and plain; an empty state is one grey line.
- **Text size:** `size="footnote"` for text, `size="caption"` for small labels.
- **Surfaces:**
  - **Desktop:** `Svg` is available; use theme keys for text colour.
  - **Terminal:** no Svg. Use `dimColor` for muted text and box-drawing hairlines (`hairlineText`).
- **Settings (v0.1.8):** in the Mods tab every setting shows all its options in a row (On Off, Auto Manual, Shown Hidden, and each choice's values), the current one lit as a glass pill with silver text and the rest dim; pressing one picks it. A feature that is off shows no settings. Each feature is a name, its command and On/Off on one line, one short muted line on what it does, then its settings with a fixed-width muted label (Runs, Display, Old chat, Keep warm). The current choice's note sits under it in caption size. One hint line tops the tab: "Auto acts by itself. Manual waits for its command." Before v0.1.8 each setting was one outlined button whose label was its state, which read as a status, not a choice (Miggy: "the auto button is not really clear it looks like its on but its an option"). See 0006.

## The band (v0.1.8)

Everything the kit shows above the prompt is one band, drawn by `hooks/kit/band.tsx`: one row per feature, stacked
top to bottom Context (handoff), Cache, Tasks, Save as rule, Ping, Think, Screen share, with one b. mark beside the
stack, centred against it. Miggy picked this from three mockups on 2026-12-09 ("Mark beside the stack"), after a
first build that put every segment on one line: "i dont like that its one whole line it should be on top of each
other". On desktop every band button is a faint tint on its own label (`CHIP_BG`, stronger under the pointer), one text
line tall with an en space each side. Miggy first asked for outlines ("boxes around the buttons"), but a Box border on
desktop costs a whole text row above and below, which drew puffy buttons ("too big and its a little too airy", and of
the Mods pills "it looks cooked"); the tint gives the button shape without the height. The current option in Mods
and the current tab use the same tint. The terminal keeps plain buttons. The mark centres on the rows alone: the open Tasks list
(`tasksSteps`) hangs under the stack, in line with the rows, so the mark never drifts down a long list. Each
feature exports `<feature>Band($, e)`, which returns its segment without a mark, or null; the band calls them by name
(the engine refuses `$` passed through a variable, so there is no registry of closures). Before v0.1.8 every feature
drew its own line with its own mark, stacked; Miggy: "if there are multiple mods on then there should just be one b
logo and an interface better than this". See 0006.

## Features (behaviour spec)

### tasks (Tasks)
- **Plan tool:** a tool named `plan` (`$.tool.register`) for Claude's to-do list. Input: `title` (optional, a few words) and `steps` (an array of `{ text, status: pending | in_progress | completed }`); the whole list is sent each time. The tool's description tells Claude to call it first for any task of 2 or more steps, with every step and the first one in_progress, then send the full list again as each step finishes, and to mark the last step completed before answering.
- **Prompt section:** add a short section (`prompt.compose`, scope session) saying the to-do list is this tool. When the feature is off, add no section, describe no tool and refuse calls with the off line.
- **Other sources:** also mirror the built-in `TodoWrite` tool's list, and in the Claude desktop app its own task list (`mcp__ccd_turn__update_plan`: a whole list, or `advance` / `done` / `start` moves; `wrap_up` ticks the rest off). The app's prompt tells Claude to use only its own list, so without this the Tasks tab stayed empty. The system prompt section says to use the app's list alone when the app asks, so the same list is never sent twice; those calls also count as a plan for the "no plan yet" nudge. See decision 0014.
- **Storage:** keep the plan per chat in `$.state` (`tasksPlan`). Also write it to `<config>/mods-state/plan-<session id>.json` so it survives a reload.
- **Nudges:** one quiet nudge through tool.call's additional context. When Claude has made 3 or more tool calls in a turn with no plan, say once: "Tasks: no plan yet. Call plan with every step, so the user sees your progress." When the plan hasn't changed in 8 tool calls and a step is in_progress, say once: "Tasks: the plan has not changed in a while. If a step finished, call plan with the full list now." At most one nudge per kind per turn. None in manual mode.
- **Band above the prompt:** auto mode, shown, while a plan has unfinished steps. Its row in the band leads with the step in progress (INK, medium), else the first open step, else the title; then "· 2 of 5" (MUTED), the hairline, and a quiet **Steps** button. Steps opens the full list under the row (the plan's title in caption grey on top, then every step: done with a muted tick, the current one lit with the silver ring, the rest grey) and turns into **Hide**. Miggy chose both on 2026-12-09 from mockups: the step in progress over the title ("the title should be more clear also re: what its doing"), and a Steps button over tapping the row ("the steps should be expandable"). Hidden when finished or empty. Manual mode: no band unless `/todo` was used in this chat.
- **Tasks tab** (`renderTasksTab(ctx)`): a glass card with:
  - Header: the b. mark, the plan title and "2 of 5" on the right.
  - The hairline.
  - One row per step, each with a small line icon from an inline SVG: a muted check for done (text muted and struck through), a silver ring with a soft glow for in progress (silver text, medium), a faint ring for pending (INK).
  - With no plan: "No to-do list yet."
  - The pane opens by itself the first time a plan appears in a chat (auto mode, shown).

### helpers (Helpers)
- **Watching subagents:** watch the subagent tool calls (the `Agent` tool and any task/agent events the engine exposes; grep the types for `agent`). Each subagent becomes a card: description, agent type, model, status (running, done, failed), elapsed time, tokens and cost when known, its last 3 steps (the tool calls it made, in plain words), and a count of all steps.
- **The office (decision 0010):** on desktop the tab opens with one wide pixel-art room (400x236 art px; the Svg has no width, so it fills the pane edge to edge at any size) in Pixel Agents' art (`hooks/kit/officeArt.ts`, generated by `docs/office-art/art.py`): left the office, a wall with a doorway, right the lounge with the kitchen strip along its bottom. Default look (`house`, Miggy's pick): red brick wall with the b. in white (the approved mark, coloured white, never redrawn) and lime-wash floor throughout, with Persian carpets in light colours (dusty rose with a sage medallion under the work tables, the star and the cafe table; cream and camel under the wall desks and the Togo set; drawn in SVG) under every table and the star's pedestal, and walnut tables and desks (`wood: oak` for Pixel Agents' own); `pixel` (Pixel Agents' navy wall, wood office, blue lounge) is a preset in office.json (an old `brick` reads as `house`). Office: bookshelf with books, clock, the b. behind the boss, a hanging plant; the **boss** (the main chat) at a desk against the wall facing the team, typing while a turn runs and sitting back while it waits on its person; six helper seats at one long shared table in the middle of the office, centred on its carpet (two of Pixel Agents' tables end to end, three seats a side facing each other, side-view computers whose screen side glows while someone works), with an aisle on the right. Lounge (full height, as wide as the office: the room splits 197 and 197 art px): the BonnevieLabs AI star (`STAR_PATH`) in the middle as the centrepiece, small and floating in a clear glass case on a pedestal, bobbing gently in a BonnevieLabs-blue glow, traced with a thin navy outline so its shape reads, drawn about 11 px wide (smaller, its thin rays drop below a pixel and it looks cut off) (the blue is what makes the white star read on the pale floor; office.json `star` also offers outline, spot and silver); a cognac Togo sofa and two Togo chairs round a coffee table on a rug, with an arc floor lamp leaning over the sofa and behind it a gilt-framed painting of 2001: A Space Odyssey's monolith on the moon under the sun and earth; a TARS-style robot (four steel slabs, after Interstellar) a head taller than the people, patrolling the open lounge floor on a 30-second loop with its outer slabs stepping in turn (still in reduced motion); a steel filing cabinet right of the b. in the office, and a drinks fridge and a big plant filling its bottom-right corner by the door; two olive bean bags; two server racks with blinking lights; a dartboard, a painting, plants, a cafe table. Kitchen: a terracotta-tiled corner (office.json `kitchen`: terracotta, checker, sage, slate, oak) at the lounge's bottom right with a counter, coffee machine and fridge.
- **Who is where (`kit/office.ts` `planRoom`):** pure, from the helpers' own times, so redrawing never makes anyone jump. The room always holds the boss and a **crew of six**, one per seat at the long table (the six characters after the boss's; a seventh, Nova, is a re-clothed sheet so nobody repeats). With nothing to do the crew lounges, each moving one spot along every 50 s (spread two spots apart, so no two meet). A helper that starts takes the free seat that has been empty longest (`seatsOf`; Miggy noticed the same person did every job when it was the lowest free seat), and that seat's person walks from the lounge through the doorway to it and works (typing or reading by its latest step); when the helper ends they walk back to the lounge. More than six at once: the extras have no seat and show only in the list. The list names each helper after its seat's person.
- **How it moves:** every walk and stay is a CSS animation timed from the moment the SVG is drawn (negative delays for what already began), planned 150 s ahead; after that everyone rests where they are. The room is drawn afresh on every redraw (each second while helpers work, every 30 s with only the lounge). Two rules keep that from making anyone jump (Miggy saw people, then TARS, teleporting): each person's story starts at the last lounge move they were surely sitting still for (no job, and 60 s past any walk back; the longest walk is about 17 s), which every redraw agrees on, rather than at "now"; and every looping animation (TARS's patrol, his legs, the star, rack lights, screens) takes its phase from the clock, not from the drawing. A test redraws 150 random rooms seconds apart, with helpers ending and starting between, and checks nobody is anywhere else (a sweep of 95,000 checks had found 544 jumps before the first rule). The Svg element takes at most 128 KiB, so `officeRoom` plans a shorter stretch until it fits (a full room is about 119 KB). People who ask for less motion get a still picture of now instead.
- **The list under the office** (Miggy 2026-12-10: "more thoughtful ... relative to how the whole BonnevieLabs kit is designed"): the Tasks tab's language. One glass card: "Helpers" with "2 working · 3 done" on the right, a grey line of totals (cost · tokens · time), then one row per helper (working first, then the latest done, up to 10): the Tasks status mark (the spinning ring while working, a grey tick when done, a muted red cross when failed), the task in silver while working (grey when done), time · cost on the right, and beneath, indented, "Name · what it is doing now" (done: "Name · 4 steps"). A long task is cut with "…" inside the card; the time and cost never move off it. A helper still marked working when the chat starts again (the app closed under it) shows "Stopped" with a grey cross, so nobody works forever. While a helper works its row also shows "Running 0:23" (ticking each second) and a full-width loading bar under it (Miggy: "loading bars for each agent descriptor as well with running time"): a silver fill that grows with its steps, never quite full, and a soft glint running along it; still under reduced motion. With no helpers: "No helpers yet. The crew is in the lounge."
- **Design your office (Mods, Helpers, Office):** a button that writes a brief (`kit/officeGuide.ts` to `<config>/mods/office/GUIDE.md`) and the built-in cast (`cast/*.png.b64`) into that folder, then opens a new Claude Code chat there (the handoff link `claude://code/new`), with a prompt to read the brief. Where no chat opens (terminal, or the link fails) the prompt is copied and the folder named. The kit reads `office.draft.json` (shown with "Preview of your office draft") or else `office.json` from that folder, at most every 3 s (`officeConfig`): wall and wall-top colour, a floor tile or tint, the b. on or off, a theme (`house`, `pixel`, `brick`), up to 6 own characters (128x96 sheets in Pixel Agents' layout; the first is the boss), up to 24 items (built-in pieces by name or own pixel art up to 64x64, on a desk or at a spot), 30,000 base64 characters of custom art in all. Anything unreadable or wrong is ignored, so a bad edit can never break the kit. The brief carries the house taste: pixel art only, Pixel Agents' chill palette, small accents, leave the b. and the star as they are, preview before saving, back up office.json.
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

### cacheclock (Cache Clock), shown by default since v0.1.8
- **What it tracks:** when the last model response finished, and the prompt-cache lifetime (5 minutes or 1 hour), read from the chat's own replies.
- **Warm band:** the b. mark, "Cache" (INK), "· 4:30" (MUTED), and a 48 px hairline for time left. The time turns silver in the last minute.
- **Cold band:** "Cache · cold 3 min ago · 182k to re-read" (the context size, when known), with a quiet "Hand off" button (runs the handoff feature) and Hide.
- **Keep warm (v0.1.7, reworded v0.1.8):** two quiet buttons on the warm band. **Keep warm** sends one small ping, and a toast says what it did ("Kept warm: saved 95% against going cold. Warm for another 60 min."). The band shows what a ping costs and what going cold would add once the price is known: "Cache · 42:10 ━━ Keep warm saves 95%  Auto". **Auto** first shows when and how often ("Auto · pings 3 min before cold · up to 19x (about 18 h)", with Start and Cancel), then sends a ping that long before each cold and shows "next in 39:10 · 2 of 19 · saves 89%" with Stop: what keeping warm still saves after paying for the pings so far. Auto stops before it would reach 0%. It stops by itself at the break-even count (11 pings on a 5 minute cache, 19 on a 1 hour cache), when the person sends a message, when the clock is hidden or off, after two failed pings, and when a ping finds the cache already cold. A cold cache gets no Keep warm: there is nothing left to hold. See 0004.
- **Mods tab, Keep warm:** **On press** (the default: Keep warm and Auto on the clock, nothing runs until pressed), **Always** (Auto starts by itself after each reply, with the same break-even stop), or **Off** (the clock alone; `/keepwarm` says it is off).
- **The saving, as a share (v0.1.8):** the band shows what keeping warm saves against going cold, as a percentage, never in dollars (Miggy: "better to use percentages rather than dollar figures because atleast tis can be accurate"). Both sides are token counts at fixed price ratios: going cold, the next message writes the whole context instead of reading it, (write multiple - 0.1) x context; a ping costs what it was billed for, its cache read plus a few input and output tokens (output at 5x). Before the first ping the share is the read alone plus a one-word reply: about 9% on a 5 minute cache, 5% on a 1 hour cache. After a ping, that ping's real usage is used. The copy is "saves N%" = 1 - pings' cost / cold's cost (Miggy chose it from three options on 2026-12-09, after asking "what does ping 5% of cold even mean I wanna know how much Im saving"). The share holds on every model and plan; how a subscription counts it against its limits is not visible to a mod.
- `/cacheclock` shows or hides it. `/cacheclock ttl 5m|1h` sets the lifetime by hand, `/cacheclock ttl auto` reads it from the chat again. `/keepwarm` pings once (and shows a hidden clock first), `/keepwarm auto` starts Auto, `/keepwarm off` stops it.

### handoff (Handoff)
- **Offer:** when the context reaches the threshold (default 250k tokens, or 80% of the model's window when known), a band offers "Context · 262k" with quiet "Refresh" and "Hide" buttons. Manual mode: no offer; `/refresh` still runs it.
- **Refresh:** writes a handoff of the whole chat with a model call:
  - Contents: goal, what's done, what's left, decisions, files touched, open questions, next step.
  - Saved to `<config>/handoffs/<yyyy-mm-dd-hhmm>-<slug>.md`, with a draft saved first so nothing is lost.
  - The band shows progress as one hairline and a short step name ("Reading the chat", "Writing", "Saving").
  - When ready: "Handoff · ready · N words", with New chat, Copy, Open and Close. What New chat does to this chat is the Mods tab's **Old chat** choice: **Keep chat** (the default) opens a separate new chat with the handoff filled in and leaves this one as it is; **Replace chat** clears this chat and continues in it, and the band's button then says "Replace this chat". See 0005.
  - Every run is logged to `<config>/handoffs/handoff.log`.
- **Tool:** a `refresh` tool lets Claude start it when the person asks.

### brief (Refine: Polish + Structure)
- **One mod, split by length** (Miggy 2026-12-10, decision 0008): under the "Structure from" word bar (120 by default)
  a prompt is polished; from it up, Structure offers the four-part brief (below).
- **Polish** (`features/polish.tsx`): always before send, never a band. A short prompt (12+ words, no code, no
  attachments; Miggy found 3- and 5-word prompts being polished annoying) is held; haiku fixes grammar and wording; the better version goes in the reply box to send or edit.
  Nothing to fix: it goes as typed. Sent as Polish left it: not checked again. Mods switch "Polish short prompts"
  (`brief:polish`, 1/0). Off in manual mode; `/polish <text>` any time.

### brief (Brief)
- **Auto mode:** on `prompt.submit` of a long, loose prompt (about 150+ words by default, no clear structure), use the engine's question dialog to ask "Shape this into a brief first?" (yes / no).
  - On yes, ask up to 3 short questions about real gaps or clashes (a small model call decides them), then put a four-part brief in the prompt box for the person to check and send: **The job · Why · Guardrails · Done means**.
  - Never change the prompt without a yes.
- **Manual mode:** no offer.
- **`/brief <text>`:** shapes that text. `/brief` alone shapes the next prompt sent in this chat, then disarms.

- **Where it starts (v0.1.8):** a prompt of at least N words (default 120) with no clear structure. N is set in the
  Mods tab on a bar from 0 to 500 words (`brief:words` in switches.json): − and + step 10, and **Adjust** hands the
  mouse wheel to the bar (10 words a tick, up = longer) until **Done**. 0 reads "every prompt". Miggy asked for "a
  smooth bar that I can scroll from 0-500", in words not tokens. The engine has no drag slider, but the pane does
  get the wheel (`ui.scroll`), so wheel-while-armed is the closest real thing; arming keeps a normal scroll from
  moving the setting by accident.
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

### updates (Updates), since v0.1.8
Miggy, 2026-12-10: *"can we make auto update a part of the steps? so it asks the users if it wants to auto update? then everytime theres a new feautre the user gets notified somehow while using it in his sessions"*. Decision 0007.
- **The choice:** By itself or Ask me, stored as `"updates:install"` in the switch file. INSTALL.md step 5 has Claude ask it at install. Anyone who skipped that gets the question once in the band ("Kit updates · install new versions by itself? · By itself · Ask me"); answering sets `updates:asked` in the plugin store so it never comes back (Ask me is the Mods default, which the switch file leaves out). Mods tab: Updates, New versions.
- **The check:** at most every 6 hours, a new interactive chat fetches `plugins/bonnevie-kit/CHANGES.json` from GitHub's raw host and compares its newest version with the installed `plugin.json`. Nothing is fetched before the person has chosen, or with Updates off.
- **Ask me:** the band says "Kit 0.1.9 is out · <what's new> · Update · Later". Later skips that one version.
- **By itself, and Update:** runs Claude Code's own `claude plugin marketplace update bonnevielabs` then `claude plugin update bonnevie-kit@bonnevielabs` (`$.process.run`, 3 minutes each), then "Kit 0.1.9 downloaded · <what's new> · loads in your next chat". A failure says to finish it in `/plugin`, with Retry.
- **What's new:** the first chat on a newer installed version shows "Updated to 0.1.9 · <every line since the last version seen>" until OK. The first chat ever just records the version. This also covers an update made by hand or by Claude Code's own marketplace auto-update.
- **CHANGES.json:** newest first, one short line per version. Every release adds its line, and the top entry must equal `plugin.json`'s version, or the check sees nothing new.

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
- **cacheclock, what it measures:** the time is the end of the main thread's last turn (`turn.complete`, main loop only), or the start of the last keep-warm ping. The lifetime is read after each turn from the chat's transcript (`<config>/projects/<folder>/<session id>.jsonl`, its last 1.5 MB): the API's usage on each reply says whether it wrote the cache for 5 minutes or 1 hour (`cache_creation.ephemeral_5m_input_tokens` / `ephemeral_1h_input_tokens`); a reply that wrote any 5 minute entry counts as 5 minutes. Before a reply says, the engine's `cache_ttl` on a model switch is used, else 5 minutes. `/cacheclock ttl 1h` sets it by hand (kept in the plugin store) and wins until `/cacheclock ttl auto`. Before v0.1.7 the clock assumed 5 minutes, which was wrong for chats on a 1 hour cache: it said cold after 5 minutes while the cache was still warm. A resumed chat is seeded from the classic SessionStart `seconds_since_last_response`. "182k to re-read" is `$.session.usage().context.tokens`. A turn whose usage shows no cache read or write hides the clock (caching is off). The band stays away while a turn runs. The countdown is an estimate from the client's side: the cache's lifetime really restarts when the last request began, not when its reply ended, so after a long final reply the true expiry is earlier than shown. Autos 1 minute early (3 minutes on a 1 hour cache) to cover that. Reading a transcript over 3.5 MB uses `tail`, or PowerShell on Windows (the Windows path is untested).
- **cacheclock, what keep warm costs:** a ping is `$.model.fork` with a one-line prompt and no effort named: it re-reads the whole context as a cache read (0.1x the input price) plus a one-word reply, and counts against the person's plan limits. Going cold costs a cache write in place of that read on the next message (1.25x at 5 minutes, 2x at 1 hour). So the break-even is (1.25 - 0.1) / 0.1 = 11 pings at 5 minutes and (2 - 0.1) / 0.1 = 19 at 1 hour, and Auto stops there. These are list-price ratios; how a plan's limits count them is not visible to a mod. The first build left keep warm out for this cost; Miggy asked for it back with the warning (0004). Not seen yet in a live chat: that the fork's read restarts the cache's lifetime as the API documents it. A ping whose usage shows more written than read means the cache had already gone cold; Auto stops on it rather than pay for a second re-write.
- **handoff, threshold:** 250k tokens, or 80% of the model's window when that is lower (160k on a 200k model). On a 1M window it stays at 250k rather than 800k, which is the point of handing off early.
- **handoff, reading the chat:** the handoff is written by `$.model.fork`, which re-asks the main thread's last request from the prompt cache at the session's own model and effort, so it can take a while at high effort and costs a cache read of the context. Before the first response, after `/clear`, or when the fork fails, it falls back to `$.model.complete` over the transcript as text (`$.session.messages()`, newest 4096 entries, cut to the last 300k characters): tool results are not in that text, only tool names. The draft written first holds the first and latest request and the files edited (from Edit/Write/MultiEdit/NotebookEdit calls), not a summary.
- **handoff, New chat and Replace (v0.1.7):** the engine has no call that opens a new session or archives one. **Keep this chat** uses the Claude desktop app's own link, `claude://code/new?q=<prompt>&folder=<this chat's folder>`, opened with the system opener: the app shows a new Claude Code chat with the handoff filled in, and the person presses Return. A handoff over 4,000 characters goes as a one-line pointer to its file. The handoff is also copied to the clipboard. In the terminal, or where the link does not open, it says to start a new chat and paste. This chat is never touched, so it stays in the app's list; a mod cannot archive it, the person or the app's auto-archive does. **Replace this chat** (a Mods tab choice) is what New chat did before v0.1.7: `/clear`, then the handoff as the first prompt. In the desktop app the old conversation then leaves the list, which a person reported as their chat being deleted. It is still on disk: `claude --resume <session id>` in a terminal reopens it, and every handoff file and `handoff.log` now carry that line. Not seen in a live chat yet: the link opening from a mod. On Windows the link is opened with `rundll32 url.dll,FileProtocolHandler` (untested).
- **updates:** the update runs the `claude` CLI found on PATH or in the installers' usual places (`~/.local/bin`, `~/.claude/local`, `/opt/homebrew/bin`, `/usr/local/bin`); where none is found it fails and says to use `/plugin`. It needs the marketplace to be named `bonnevielabs`, which INSTALL.md's `marketplace add JMB-Labs/bonnevie-kit` gives. The version check reads GitHub's raw host, so it sees a push within minutes (its cache). Not seen live yet: the update running from inside an open chat on a person's Mac (it ran here as the same two commands by hand). Windows untested.
- **handoff, Open:** opens the file with the system opener (`open` on macOS, `start` on Windows, `xdg-open` elsewhere, picked from the home folder's shape); where that fails it shows the path. Links in the band can't do it: the desktop app opens only https links from mods.
- **handoff, Hide and Close:** hide the offer for the rest of this chat. A `/compact` brings it back. The `refresh` tool (`mcp__bonnevie-kit__refresh`) waits for the whole run and returns the path.
- **brief, command name:** Claude Code ships its own `/brief` and refuses a plugin registering that name, so the command is **`/structure`** (`/structure <text>` shapes that text, `/structure` alone shapes the next prompt). `kit/features.ts` still lists `/brief` for the Mods tab and needs that one word changed.
- **brief, how the hold works:** on Yes the prompt is dropped (the engine shows the drop line "Brief: shaping your prompt...") and the brief is written to the box with `$.prompt.fill`; if the box already holds a new draft the brief is appended under it. If the box can't take it, the brief goes to the clipboard with a toast. Any failure puts the original prompt back in the box. Prompts with pasted images or files are never offered (a drop would lose them). The offer counts words (150+ by default) and treats 3+ list items, headings or labelled lines as structured. Questions: one `haiku` call; the brief: one `sonnet` call. Each question is the engine's dialog with 2-3 model-written options plus its own free-text Other.
- **rules, detection:** a regex for correction phrasing ("no", "don't", "I told you", "stop doing", "always/never", "you forgot", "not what I asked", "from now on"...) gates one `haiku` call that sees the correction and the last assistant reply and drafts the rule, or answers NONE. Drafting runs after the prompt is in, so it never delays the turn. Corrections phrased without those words are missed. Duplicates are matched on letters and digits only, case-insensitive, within the section. The date is the machine's local date. **Open** uses the system opener (`open`, `xdg-open`, `cmd /c start`), as handoff does; desktop links from mods open only https.
- **screenshare, what is covered:** prompts (`UserMessage`), replies (`AssistantMessage`), slash-command output (`CommandOutput`), tool rows and results (`ToolUse` input and output, `ToolResult` output, every string inside them). Not covered: the one-line counts of folded tool groups (`ToolGroup`), the question dialog, toasts, the status line, other features' bands and the hub pane (subagent descriptions, plan steps), the prompt box while typing, and anything outside the transcript. The bars are `▒` characters: a text rewrite can't set colour, and a medium shade reads as neutral grey on light and dark themes. Detection is pattern-based: emails; phone numbers with `+`, brackets or grouped digits (dates, versions, IPs and ids are left alone); amounts with a currency sign or code; names after Mr/Ms/Dr/Dear/Hi or two capitalised words after from/to/with/cc/by (which also covers some product names); and the person's own list (`/screenshare add|remove <name>`, kept in the plugin store, shared by every chat). Masking is per chat and starts off. A name typed after `add` is masked in the command's echo row.

## Testing and recovery
`claude plugin validate plugins/bonnevie-kit` and `claude plugin test plugins/bonnevie-kit`. Each feature has `hooks/features/<feature>.test.tsx`, which covers on, off, manual and the main flow on desktop and terminal.

## Decisions
- 0001 Rebuild our own, one plugin (2026-12-08, decided by Miggy)
- 0004 Keep warm is back, with a cost warning and a break-even stop (2026-12-08, decided by Miggy)
- 0005 Handoff keeps the old chat by default; replacing it is a named choice (2026-12-08, decided by Miggy)
- 0006 Settings show every option; the cache clock is shown and shows its money (2026-12-09, asked for by Miggy, designed by Tars)
- 0007 The kit updates itself, asks first by default, and says what's new (2026-12-10, asked for by Miggy, designed by Tars)
- 0008 Polish coaches the wording of short prompts (2026-12-10, Miggy chose)
- 0009 Think suggests a thinker; every model-using mod shows its tokens (2026-12-10, asked for by Miggy)
- 0010 Helpers is one pixel office with a lounge, in Pixel Agents' art (2026-12-10, decided by Miggy)
- 0011 The Mods tab folds each mod's settings away (2026-12-10, decided by Miggy)
- 0012 Make your own mod, share it, and BonnevieLabs™ accepts it (2026-12-10, decided by Miggy)
- 0013 What is on and off on a fresh install (2026-12-10, decided by Miggy)

## Change history
- 2026-12-08: created. v0.1.0 built by four parallel builders from this spec (clean room), 143 tests pass. `/brief` became `/structure` (Claude Code ships its own /brief). Helper cost shown as an estimate (~$). Published on GitHub.

## v0.1.3 changes

- The b. mark in the tab strip is bigger (24px), and cards have more padding (2 across, 1 down) so text no longer hugs the edge.
- New Mods switch, "Open on start" (on by default): a new chat opens the pane beside the chat without `/kit`. Turn it off in the Mods tab.

## v0.1.4 changes

- Brief briefly offered less (300 words, one No silences the chat); undone in v0.1.5.

## v0.1.5 changes

- Brief ignores tagged blocks (pasted or injected context) and [Image] lines when counting words, so a short ask is not offered a brief. The offer stays at 150+ words by default and asks every time a brain dump comes in.

## v0.1.7 changes

- Cache Clock gets **Keep warm** (one ping now) and **Auto** (a ping before each cold), with the cost warning before Auto starts and a stop at the break-even count: 11 pings on a 5 minute cache, 19 on a 1 hour cache. New command `/keepwarm [auto|off]`. The Mods tab's **Keep warm** choice: Buttons, Auto after every reply, or Off. Decision 0004.
- The clock now reads the cache lifetime (5 minutes or 1 hour) from the chat's own replies. Before, it assumed 5 minutes and called a 1 hour cache cold 55 minutes early.
- Handoff no longer replaces the chat by default. New chat opens a separate chat through the Claude app's own link and keeps this one. The Mods tab's **After a handoff** choice switches it to **Replace this chat**, the old behaviour. Every handoff carries the `claude --resume` line for the chat it came from. Decision 0005.
- The Mods tab can carry extra choices per feature (one button that steps through the values, a line under it saying what the value does), stored as `"<feature>:<key>": "<value>"` in the same switch file.
- INSTALL.md and the README say how to update: the kit does not update itself.

## v1.0.0 changes (the official release, 2026-12-10)

- **Helpers is a pixel office** (decision 0010): the cards and their animated star (0003) are gone; the star now stands in a glass case in the lounge.
- **Final pass before 1.0.0** (a read-only review of everything since 0.1.8, then fixes, each with a test):
  - Phone Alerts stays on after the upgrade for anyone with a bot set up (before 1.0.0 an on switch was never saved,
    so the new off default would have silenced them). Think follows its new default.
  - Polish: the first send after a fill always goes as is (the polished text, an edit of it, or the original), so the
    person has the last word; and a prompt with a tagged block or a pasted/image line is never polished, since the
    polished text replaces the whole box.
  - Office: each item picture is embedded once however often it is placed, and when the room would pass the Svg
    limit the person's items, then their own floor and characters, are dropped before any helper is.
  - Helpers: steps and endings are recorded while the mod is off, so a helper started before the switch still
    finishes; the empty office redraws on its half-minute tick.
  - New-chat links (handoff, Design your office, Make your own mod) open only in the desktop app, and a Mac is told
    by its system folder, not by its home path.
  - The Community list reads the marketplace from `CLAUDE_CONFIG_DIR` when it is set.
- **Think suggests, never applies by itself** (decision 0009): on a prompt that reads as a real problem it asks "Use a
  thinker for this problem?" with the best fit first; quiet for 5 prompts after. Runs after Refine in the chain.
- **Token transparency** (decision 0009): Polish, Structure, Lessons, Handoff and Keep warm say what they used after
  each run ("Polish used 412 tokens (Haiku)."); Think says what a picked thinker adds. In Mods, "Uses a few tokens" in grey
  sits beside the ? of each of those mods (red read as alarming), and "Saves tokens" in green beside Cache Clock's (`tokens` on the Feature).
  Keep warm's line leads with the saving: "Kept warm: 91% cheaper than going cold (182k cached tokens at the cheap
  rate)." 
- Refine's bar at 0 reads "never": Structure is off and every prompt of 12+ words is polished.

- The b. mark is gone from the band and the pane header: at 12 to 14px the raster looked grainy (Miggy 2026-12-10).
- Defaults (2026-12-10, decision 0013, Miggy's list): everything on except Think and Phone Alerts (`offByDefault`) and
  Refine's Polish short prompts; Structure from 150 words.
- Make your own mod, Your mods, Community (2026-12-10, decision 0012). The Mods tab ends with the person's own mods
  (from `~/.claude/mods/workshop`, a local marketplace: an off switch stored as `user:<slug>`, Share when folded out),
  "Make your own mod" (a new chat with `GUIDE.md`), and Community: the kit marketplace's other entries, each "by
  @author", with Install (a chat that explains, then installs). Share opens a pull request on the public repo; Claude
  reviews it and Miggy accepts or declines it from Telegram. Code: `hooks/features/workshop.tsx`, `community/README.md`.
- Mods tab folds out (2026-12-10, decision 0011). One row per mod; a click on its name folds its settings out, one
  mod at a time, so the tab fits the pane. Why: after a click the desktop crept the pane upward a row at a time, in
  lone one-row moves 15 to 35 ms after each band redraw, stamped as the person's own; no scroll filter could tell
  them from a real notch. Every filter, the remount key and the diagnostic trace are gone; one `ui.focus` hook moves
  a clicked desktop button's focus to an engine stop. Lesson: never write files on a timer while chasing a redraw.
- Handoff's band has no Hide button: whether it shows is the Mods switch alone (the Hide fought the switch).

- Renames (Miggy 2026-12-10, from options): Brief is **Structure** and its command **/structure** (was /structure); Rules is
  **Lessons** ("You choose what goes into Claude's memory."); Ping is **Phone Alerts**. Handoff's line: "Carries on in a
  new session when this one fills up." Feature ids and switch keys are unchanged, so settings carry over.
- Top right of the pane: "BonnevieLabs™ Kit <version>" at caption size, read from plugin.json.
  (A footer pinned to the pane's foot was tried first; its stretch wrapper made the pane creep upward on redraws.)
- The step in progress spins (a faint ring with a silver arc), still under reduced motion.

- **Refine** = Polish (short prompts, before send) + Structure (long prompts), one mod (decision 0008). Polish was
  first built as its own mod that coached after send in the band; Miggy dropped the band and merged it.

- Mods tab, one control per row (Miggy 2026-12-10, third pass, chosen from three mockups: "every switch its own row"):
  - Why: with Auto and the switch on one row, the switch read as turning Auto on; "Show above reply box" read as a
    description, not a control. Rule now: each row is a label on the left saying what the one control on its right does.
  - A feature: its name and a plain **?** (no circle); a click shows the short line beside the name on the same row
    (Brief: "Structures a messy prompt."), a second click hides it, one open at a time. The master switch is on the right. Under it, indented: **Auto** (switch; off adds "Waits until you type /todo."),
    **Pin above prompt** (switch), each choice as a dropdown with what the current one means under it, and
    Brief's **Offer from** bar.
- Mods tab, leaner (Miggy 2026-12-10, second pass):
  - Each feature's name row holds everything binary: an Apple-style **switch** (green on, grey off; `switchSvg`, a press
    target laid over it) and, for features that have one, an **Auto** chip beside it (lit: acts by itself; dim: only on
    its command). "Starts" and the On/Off pair are gone.
  - "Above prompt" was unclear; it is now **Show above reply box**, with a switch.
  - "Old chat: Keep chat / Replace chat" is **Old session: Keep session / Replace session**.
  - The **?** is the surface's own rounded button (the engine cannot put a drawn circle inside a button).
  - Room between setting rows, and a thin line between features.
  - Tasks on and shown with no open plan draws "Tasks · ready, the list shows when a job starts", so an on switch
    always shows something above the reply box.
- Mods tab rebuilt as a settings list (Miggy 2026-12-10: "look at the menu as a whole ... think of why it looks bad"):
  - Why it looked bad: a fixed 13-cell label column plus every option laid out side by side ran wider than the pane
    (it scrolled sideways and cut words), each setting showed all its options as loose words, a description line
    under every feature, and the "current" marks were square tint boxes.
  - Now each feature is one line: its name, a **?** and On/Off on the right. Settings sit under it as a list, name on
    the left and a native dropdown (`Select`) on the right edge: **Starts** (Auto / Only /todo), **Above prompt**
    (Show / Hide), and each choice. One compact control per setting, whatever its options, and nothing runs off.
  - **?** opens on a click, not hover (Miggy: "on click only and not on hover"): what the feature does and what the
    current choices mean; a second click closes it; one open at a time.
  - Rounded corners: Box backgrounds and borders draw square on desktop, and a border costs a text row above and
    below, so the current On/Off, the current tab and the band buttons are the surface's own button
    (`variant="secondary"`), which it draws rounded at its normal size. Plain text buttons stay for the rest.
  - Shape's bar: tap the number to hand it the mouse wheel, tap again to stop; − and + step 10.

## v0.1.8 changes

- Cache buttons say **Keep warm** and **Auto**, never "ping" (Miggy 2026-12-10: "instead of saying ping use keep warm and instead of autoping just put auto"). The toast reads "Kept warm: saved 95% against going cold. Warm for another 60 min."

- One band above the prompt: one row per feature, stacked, with one b. mark beside the stack (`kit/band.tsx`). Decision 0006.
- Tasks row leads with the step in progress and has a Steps button that opens the whole list.
- Band buttons are outlined on desktop, with room inside; the mark stays level with the rows.
- Shape's start length is a 0 to 500 word bar in Mods (wheel to adjust).
- The b. mark and drawn accents no longer follow the system's colour scheme: one mid-grey mark (the original grey mark's shape) and one drawn accent, readable in Claude's light and dark themes alike.
- Mods tab rebuilt: each setting shows all its options with the current one lit; an off feature hides its settings; shorter descriptions; one hint line for Auto and Manual. Choice labels shortened: Old chat (Keep chat, Replace chat), Keep warm (On press, Always, Off). Decision 0006.
- Cache Clock is shown by default.
- Keep warm buttons renamed **Keep warm** and **Auto**. Keep warm says what it did in a toast. Keep warm carries "saves N%" against going cold, from token counts alone; Auto shows when the next ping goes out, the count, and what it still saves. Decision 0006.
- **Updates** (new feature): the kit checks GitHub for a newer version when a chat starts; Ask me (Update / Later) or By itself; the first chat on a new version says what's new. INSTALL.md asks which at install. `/kitupdate` checks now. Decision 0007.
