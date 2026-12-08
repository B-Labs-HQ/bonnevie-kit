# 0001: Rebuild our own, as one plugin

Date: 2026-12-08. Decided by: Miggy. Status: accepted

## Context
Miggy wanted every mod he uses, plus the design, packaged as one BonnevieLabs™ product to give away on the website and at seminars. Eight of the ten mods came from Ben AI's pack, which isn't published under an open-source licence, so its code can't be redistributed. Ping and Think are ours. Replay Theater (Apache 2.0) had been uninstalled.

## Options
1. Ask Ben AI for written permission to redistribute modified versions: quick if they say yes, but the kit depends on their answer and their code.
2. Rebuild our own from the ideas in a clean room, as one plugin with one hub pane: more work, but we own all of it, and the merge into one plugin rewrites most of it anyway.

## Decision
Option 2. Miggy: *"yes rebuild our own boom"*. Name: BonnevieLabs™ Kit (plugin `bonnevie-kit`), picked by Claude.

## Consequences
Builders never open Ben AI's source. The README credits Ben AI for the ideas. Behaviour may differ from the old mods where we choose differently. 
