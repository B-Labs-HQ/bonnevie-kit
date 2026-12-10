# 0014: The Tasks tab copies the Claude app's own task list

Date: 2026-12-10. Decided by: Sir (asked for the fix), Claude (the approach).

## Context

In the Claude desktop app, the app's own prompt tells Claude to keep its to-do list with the app's tool
(`mcp__ccd_turn__update_plan`) and no other. The Kit's prompt says to use the Kit's `plan` tool. Claude
followed the app, so the Kit's Tasks tab stayed empty while the "no plan yet" nudge kept firing. Sir caught
it in an AIBOS session and asked: "potential problem can u fix it pls".

## Options

1. Tell Claude more firmly to call `plan` too. Two lists every step, twice the tool calls, and it still
   loses whenever the app's prompt wins.
2. Copy the app's list into the Tasks tab as it is sent. Claude calls one tool, the one the app asks for.

## Decision

Option 2. A whole list (`items`) replaces the plan; `advance`, `done` and `start` move it; `wrap_up` ticks
off whatever is left. The Kit's prompt now says to use the app's list alone when the app asks, and those
calls count as a plan for the nudge. The `plan` tool stays for the terminal and other surfaces.
