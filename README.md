# BonnevieLabs™ Kit for Claude Code

**One plugin that makes Claude Code easier to work in.** A progress line for Claude's to-do list, a pixel office where
your subagents work, a clock for your prompt cache, handoffs when a chat fills up, lessons Claude keeps, phone alerts,
and screen-share masking. Everything sits in one pane that looks like part of Claude Code, and every piece has its own
on/off switch.

![The Helpers office: your subagents at a shared table, the rest of the crew in the lounge](media/office.png)

[Install](#install) · [Features](#features) · [Settings](#settings) · [Make your own mod](#make-your-own-mod) ·
[Privacy](#what-leaves-your-machine) · [Credits](#credits)

## Install

You need Claude Code 2.1.287 or newer. Run `claude --version` to check and `claude update` to update.

```bash
claude plugin marketplace add JMB-Labs/bonnevie-kit
```

```bash
claude plugin install bonnevie-kit@bonnevielabs
```

Then start a new chat and type `/kit`. If you'd rather not type commands, drop [`INSTALL.md`](INSTALL.md) into any
Claude Code chat and say "install this for me".

## Features

Every feature has its own switch in the Mods tab. Here is what each one is for, and whether it starts on.

### Tasks · `/todo` · on by default
You always know where Claude is. Its to-do list sits above the prompt as a live progress line, and the full list is
in the Tasks tab.

### Helpers · `/helpers` · on by default
When Claude sends out subagents, you see them work in a cute little pixel office. Each one walks to the table, does
its job and goes back to the lounge when it's done. Underneath, a list shows what each is doing, how far along it is,
how long it's taken and what it cost.

### Refine · `/structure`, `/polish` · on by default
Long brain dump? Refine turns it into a clear brief before Claude starts, so you get what you meant, not what you
typed. It can also clean up the wording of short prompts; that part is off by default.

### Handoff · `/refresh` · on by default
When a chat gets close to full, it writes a handoff note and carries on in a fresh chat. Nothing gets lost, and your
old chat stays where it was.

### Lessons · `/rules` · on by default
When you correct Claude, it offers to save that as a rule so you don't have to say it twice. You decide what goes
into its memory.

### Cache Clock · `/cacheclock`, `/keepwarm` · on by default
Claude's cache makes a chat cheaper, but it goes cold after a while. The clock counts down so you know when. Keep warm
holds it for you, and stops when that would cost more than letting it go.

### Think · `/think` · off by default
For real decisions, Claude runs your question through one thinking lens, like Munger, Popper or Bayes, instead of
giving you the first answer that comes to mind.

### Phone Alerts · `/ping` · off by default
Start a long job and walk away. It pings your phone on Telegram when it's done or when Claude needs you. You set up
your own bot; `/ping setup` walks you through it.

### Screen Share · `/screenshare` · on by default
Recording or sharing your screen? It covers emails, phone numbers, amounts and names, so nothing private leaks.

### Updates · `/kitupdate` · on by default
The kit keeps itself current. It asks first or updates by itself, your call, and tells you what's new.

### Mods · `/kit`
One pane to turn each mod on or off, or choose whether it runs by itself or only when you call it. You can also build
your own mod just by describing it, and share it. If it gets accepted, everyone gets it, with your name on it.

Features that call Claude say so in the Mods tab ("Uses a few tokens"), so you always know what costs usage.

## Settings

`/kit` opens the BonnevieLabs pane with three tabs: **Tasks**, **Helpers** and **Mods**. In Mods, each feature folds out
to show its settings:

- **On or off.** Everything is on after install except Think, Phone Alerts and Refine's short-prompt polish.
- **Auto or Manual.** Auto acts by itself; Manual waits for you to run its command.
- **Show or hide.** Hide its line above the prompt and keep it working.
- **Its own options**, like how long Refine waits before it offers a brief, or whether Updates installs by itself.

Settings are saved in `~/.claude/mods/switches.json` and apply in every chat. Under Helpers, **Design your office**
opens a chat that restyles the office with you: floors, furniture, characters.

## Updates

The kit checks GitHub for a new version when a chat starts, at most every few hours.

- **Ask me** (the default): a line above the prompt says a new version is out, what's in it, and offers Update or
  Later.
- **By itself**: the kit installs the new version, which loads in your next chat.

The first chat on a new version shows one line on what changed. To update by hand, or once
if you tried a 0.1 preview build:

```bash
claude plugin marketplace update bonnevielabs
```

```bash
claude plugin update bonnevie-kit@bonnevielabs
```

## Make your own mod

At the bottom of the Mods tab, **Make your own mod** opens a chat that builds a mod with you from a plain description.
Your mods live in your own folder, get an on/off switch in Mods, and survive kit updates.

**Share** sends one to BonnevieLabs™ as a pull request on this repository. Every shared mod is read before it is
accepted: what it does, what it can touch, and whether it follows the house rules (quiet, an off switch, token use
shown). Accepted mods appear for everyone under **Community**, credited to whoever made them. See
[community mods](community/README.md).

## What leaves your machine

- **Update checks** fetch one file, the list of versions, from `raw.githubusercontent.com`.
- **Phone Alerts**, only if you set it up, sends short messages to your own Telegram bot through `api.telegram.org`.
  The bot token is kept in Claude Code's secure storage.
- **Refine, Handoff, Lessons and Think** use your normal Claude usage, the same as any message you send.

- **Share** (only when you press it) opens a pull request on GitHub under your own account.

Nothing else is sent anywhere. No analytics, no sign-up.

## Requirements

- Claude Code 2.1.287 or newer, in the desktop app or the terminal. The pane and the office look best in the desktop
  app; the terminal gets a plain version of the same information.
- Built and tested on macOS. Linux and Windows should work but are not tested yet; reports welcome.

## Credits

Made by BonnevieLabs™. Several ideas (a task bar, a cache clock, handoffs, prompt shaping, rules from corrections,
screen-share masking, a mods switchboard) were inspired by Ben AI's Claude Code mods. This kit is our own code, written
from scratch.

The Helpers office uses the art of [Pixel Agents](https://github.com/pixel-agents-hq/pixel-agents) by Pablo De Lucca
(MIT licence): its six default characters (and Nova, a recolour of one of them), its furniture and floors, laid out after its own office and lounge. The
characters are based on [JIK-A-4's MetroCity](https://jik-a-4.itch.io/metrocity-free-topdown-character-pack) pack,
which its author allows in commercial projects. Thank you to both.

How each part is built and why: [`docs/DESIGN.md`](docs/DESIGN.md) and [`docs/decisions/`](docs/decisions/).

## License

MIT. See [`LICENSE`](LICENSE).
