# 0012: Make your own mod, share it, and BonnevieLabs™ accepts it

Date: 2026-12-10. Decided by Miggy, built with Claude.

## Why

Miggy: *"since Bonnevie Labs supports collaboration, integration, and use by people, there should also be an option in
the mods section that helps the user create their own mod."* Then: *"This specific session could be notified when
someone decides to share a mod, and then we could decide whether to include it and give credit to whoever made it."*
And: *"Please send it to Tars ... so I can simply accept or decline from there."*

## The forks

- **Where a person's mods live.** In their own local marketplace (`~/.claude/mods/workshop`, named `my-mods`), not
  inside the kit, so a kit update never wipes them and a broken one never breaks the kit. Claude's call.
- **How a mod is built.** The button opens a new chat in that folder with a guide (the same way "Design your office"
  works), using the `plugin-authoring` skill. Claude's call: the kit cannot write code itself, and a chat lets the
  person say what they want in plain words.
- **The off switch.** The kit stores `"user:<slug>": 0` in the shared switch file and the guide makes every mod obey
  it. The kit cannot disable another plugin itself.
- **How sharing travels.** A pull request on the public repo, adding `community/<slug>/` and a marketplace entry with
  `author`. Credit comes from the GitHub name. Costs the sharer a free GitHub account; a no-GitHub submit page was
  left for later, only if real users ask.
- **Where the notice goes.** Not to a chat session, which does not last: to Miggy's phone (Miggy chose this). A
  watcher on BonnevieLabs™' side checks for new pull requests every few minutes, has Claude review each one in three
  lines (what it does, what it touches, house rules) and sends it to Miggy with Accept / Decline. Decline asks for one
  of three polite stock reasons. The watcher is not part of this repository.
- **Installing someone else's mod** opens a chat that reads it and says what it can touch before installing, since a
  mod runs code on the person's machine.

## Known edges

- Accept merges on GitHub. While the maintainer's local main has unpushed work, the next push needs a pull first.
- Accepted mods reach people when their marketplace updates (`claude plugin marketplace update bonnevielabs`).
