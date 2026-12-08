# 0005: Handoff keeps the old chat by default; replacing it is a named choice

Date: 2026-12-08. Decided by: Miggy. Status: accepted, pending Miggy's look

## Context
When a handoff was ready, the band's New chat button ran `/clear` and sent the handoff as the first prompt of the same chat. In the Claude desktop app that takes the old conversation out of the list. A person using the kit reported it as the kit deleting their chat. Miggy: "it automatically deleted the previous chat instead of just archiving it. There should be options where they can select what it does, with the default being the current chat being archived and not deleted and replaced."

The engine gives a mod no call to open a new session or to archive one. The Claude desktop app has its own link, `claude://code/new`, which opens a new Claude Code chat with a prompt filled in and a folder set (it is what the app's own "New Claude Code Session" actions use).

## Options
1. Keep `/clear` and warn first. The chat still leaves the list.
2. Copy only: put the handoff on the clipboard and tell the person to start a new chat. Loses nothing, but it is three steps by hand.
3. A choice in the Mods tab, "After a handoff": Keep this chat (the default) makes New chat open a separate chat through the app's link and leave this one untouched; Replace this chat makes it do the old `/clear`. The band shows the one button the choice picks.

## Decision
Option 3, as Miggy asked: "options where they can select what it does, with the default being the current chat being archived and not deleted". The default never destroys anything: on the desktop it opens the app's link, and where that cannot work (the terminal, no desktop app) it falls back to option 2. Replacing the chat is still there for people who want one chat: they pick it once in the Mods tab, and the band's button then reads "Replace this chat".

## Consequences
The old chat stays in the app's list, not archived: a mod cannot archive a chat, so that part of the ask is left to the person or to the app's auto-archive setting. New chat needs one press of Return in the new chat, where Replace needed none. A replaced chat is not gone: `claude --resume <session id>` reopens it, and each handoff file and `handoff.log` now say so. If the app changes its link, New chat falls back to copying, and the test `New chat where the app link does not open` covers that path.
