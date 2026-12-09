# 0007: The kit updates itself, asks first by default, and says what's new

Date: 2026-12-10. Asked for by: Miggy. Designed by: Tars (Claude). Status: accepted

## Context
A user said his kit updated by itself. It doesn't, unless he turned on Claude Code's marketplace auto-update in `/plugin`, which is off for marketplaces like ours. Miggy: *"can we make auto update a part of the steps? so it asks the users if it wants to auto update? then everytime theres a new feautre the user gets notified somehow while using it in his sessions"*. People who get the kit at a seminar won't run update commands.

## Options
1. Have INSTALL.md turn on Claude Code's own marketplace auto-update. Claude Code has no command for it: only the `/plugin` screen, or editing its internal `known_marketplaces.json`. It also says nothing about what changed.
2. The kit checks GitHub itself, asks or installs, and shows what's new: works whatever Claude Code's setting is, and the same line that offers an update can say what's in it.

## Decision
Option 2. INSTALL.md asks "By itself or Ask me" and writes the answer to the kit's switch file. Anyone who skipped that is asked once in the band. Updates run Claude Code's own two update commands. `CHANGES.json` in the plugin holds one line per version, which the band shows before and after an update. Ask me is the default because an update the person didn't see coming should never change their tools mid-week.

## Consequences
Every release must add its line to `CHANGES.json`, with the top entry equal to `plugin.json`'s version. Users on 0.1.7 or older have no checker, so they update by hand once to get it. The kit fetches one small file from GitHub at most every 6 hours per chat start.
