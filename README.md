# BonnevieLabs™ Kit for Claude Code

Everything that makes Claude Code nicer to work in, in one plugin and one pane that blends into Claude.

| Feature | What it does for you | Command |
|---|---|---|
| Tasks | Claude's to-do list as a progress line above the prompt and a Tasks tab | `/todo` |
| Helpers | Live cards for subagents: what each is doing, its steps and its cost | `/helpers` |
| Think | Picks one thinking lens (Socrates, Munger, Popper...) for real questions | `/think` |
| Handoff | Near the context limit, writes a handoff and moves the work to a fresh chat | `/refresh` |
| Brief | Turns a long, messy prompt into a clear brief before it is sent | `/shape` |
| Rules | When you correct Claude, saves the fix as a rule it keeps | `/rules` |
| Ping | Pings your phone on Telegram when a long job finishes | `/ping` |
| Cache Clock | Counts down until the chat's cache goes cold; Keep warm and Auto keep it warm, show each ping's cost as a share of going cold, and stop before keeping warm costs more | `/cacheclock`, `/keepwarm` |
| Screen Share | Covers emails, phone numbers, amounts and names while you record | `/screenshare` |
| Updates | Keeps the kit current (asks first, or installs by itself) and says what's new | `/kitupdate` |

`/kit` opens the BonnevieLabs pane: **Tasks · Helpers · Mods**. In Mods you turn each feature on or off, show or hide it, and set it to **Auto** (it acts by itself) or **Manual** (only when you run its command). Settings apply in every chat.

## Install

You need Claude Code 2.1.287 or newer (`claude --version`, update with `claude update`).

```bash
claude plugin marketplace add JMB-Labs/bonnevie-kit
```

```bash
claude plugin install bonnevie-kit@bonnevielabs
```

Then start a new chat. Or drop `INSTALL.md` into any Claude Code chat and say "install this for me".

## Update

The kit keeps itself current. When a chat starts it looks for a newer version on GitHub (every few hours at most):

- **Ask me** (the default): the line above the prompt says "Kit 0.1.9 is out", with what's new, Update and Later.
- **By itself**: it installs the new version and says it loads in your next chat.

The first chat on a new version shows one line on what's new. Choose in the Mods tab under Updates; `/kitupdate` checks now. Versions before 0.1.8 update by hand:

```bash
claude plugin marketplace update bonnevielabs
```

```bash
claude plugin update bonnevie-kit@bonnevielabs
```

## Credits

Made by BonnevieLabs™. Several ideas (a task bar, a cache clock, handoffs, prompt shaping, rules from corrections, screen-share masking, a mods switchboard) were inspired by Ben AI's Claude Code mods. This kit is our own code, written from scratch.

MIT licence. See `LICENSE`.
