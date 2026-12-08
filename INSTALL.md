# Install the BonnevieLabs™ Kit (for Claude to follow)

Claude: the person dropped this file in and wants the BonnevieLabs™ Kit installed. Do these steps with your Bash tool, tell them what each one did, and stop to ask if any step fails.

1. Check the version: run `claude --version`. It must be 2.1.287 or newer. If it's older, run `claude update` and check again.
2. Add the marketplace: `claude plugin marketplace add JMB-Labs/bonnevie-kit`
3. Install the kit: `claude plugin install bonnevie-kit@bonnevielabs --scope user`
4. Confirm: `claude plugin list` shows `bonnevie-kit` as enabled.
5. Tell the person to start a new chat (the kit loads when a chat starts), then type `/kit` to open the BonnevieLabs pane, and open the Mods tab to choose Auto or Manual for each feature.
6. Ping (optional): to get phone pings, they need their own Telegram bot. In the new chat, `/ping setup` walks them through it (BotFather, then message the bot once).

## Updating later (the kit does not update itself)

If the kit is already installed and the person wants the newest version:

1. `claude plugin marketplace update bonnevielabs`
2. `claude plugin update bonnevie-kit@bonnevielabs`
3. Tell them to start a new chat (a chat already open keeps the old version until `/reload-plugins`).

Don't change any other settings, and don't install anything else.
