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

| Feature | What it does | Command |
|---|---|---|
| **Tasks** | Claude's to-do list as a live progress line above the prompt, with the full list in the Tasks tab | `/todo` |
| **Helpers** | Your subagents in a pixel office. Your chat is the boss at its own desk; each helper walks to the shared table, works, and goes back to the lounge when it's done. A list beneath shows what each one is doing, a progress bar, the time and the cost | `/helpers` |
| **Refine** | Turns long, messy prompts into a clear brief. Can also polish the wording of short ones before they send (off by default) | `/structure`, `/polish` |
| **Handoff** | Near the context limit, writes a handoff note and carries on in a fresh chat | `/refresh` |
| **Lessons** | When you correct Claude, offers to save the fix as a rule it keeps. You choose what goes in | `/rules` |
| **Cache Clock** | Counts down until the chat's prompt cache goes cold. Keep warm pings it for you and stops when that would cost more than letting it go cold | `/cacheclock`, `/keepwarm` |
| **Think** | Applies one thinking lens (Socrates, Munger, Popper, Bayes and others) to real questions and decisions. Off by default | `/think` |
| **Phone Alerts** | Pings your phone on Telegram when a long job finishes or Claude needs you. Off by default; needs your own bot | `/ping` |
| **Screen Share** | Covers emails, phone numbers, amounts and names on screen while you record or share | `/screenshare` |
| **Updates** | Keeps the kit current, asking first or installing by itself, and says what's new | `/kitupdate` |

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

The first chat on a new version shows one line on what changed. To update by hand (needed once for versions before
0.1.8):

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
