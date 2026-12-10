// Feature: the mod workshop. "Make your own mod" opens a new chat set up to build one; your mods are listed in the
// Mods tab with an off switch and Share; shared mods that BonnevieLabs™ accepted show under Community, credited.
// Spec: docs/decisions/0012-community-mods.md.
import type { EngineInterface } from 'claude-code'
import { claudeDir, homeDir, numberSetting, setNumber } from '../kit/config'
import { newChatLink, openAppLink } from './handoff'

export type ModEntry = { slug: string; name: string; description: string; author: string }

/** The local marketplace that holds the person's own mods. */
export const WORKSHOP_MARKET = 'my-mods'
export const COMMUNITY_REPO = 'JMB-Labs/bonnevie-kit'

export async function workshopDir($: EngineInterface) {
  return `${await claudeDir($)}/mods/workshop`
}

/** A person's mod is on unless its switch is stored as 0 (the mod itself reads the same file). */
export const userKey = (slug: string) => `user:${slug}`
export const userModOn = (slug: string) => numberSetting(userKey(slug), 1, 0, 1) === 1
export function setUserMod($: EngineInterface, slug: string, on: boolean) {
  return setNumber($, userKey(slug), on ? 1 : 0, 1, 0, 1)
}

function entriesOf(raw: string, skip: string): ModEntry[] {
  try {
    const j = JSON.parse(raw) as { plugins?: { name?: string; description?: string; author?: { name?: string } | string }[] }
    return (j.plugins ?? [])
      .filter(p => typeof p.name === 'string' && p.name && p.name !== skip)
      .map(p => ({
        slug: p.name!,
        name: titleOf(p.name!),
        description: typeof p.description === 'string' ? p.description : '',
        author: typeof p.author === 'string' ? p.author : (p.author?.name ?? ''),
      }))
  } catch {
    return []
  }
}

const titleOf = (slug: string) => slug.split(/[-_]/).filter(Boolean).map(w => w[0]!.toUpperCase() + w.slice(1)).join(' ')

let cache: { at: number; mine: ModEntry[]; community: ModEntry[] } | undefined
const CACHE_MS = 5000

/** Your mods (the workshop's marketplace) and the accepted community mods (the kit's own marketplace). */
export async function modLists($: EngineInterface, now = Date.now()) {
  if (cache && now - cache.at < CACHE_MS) return cache
  const read = async (path: string) => String(await $.fs.read(path))
  const dir = await workshopDir($)
  const mine = entriesOf(await read(`${dir}/.claude-plugin/marketplace.json`).catch(() => ''), '')
  // Installed from the marketplace, the kit's copy sits in a cache folder; the marketplace file is in its clone.
  const config = await claudeDir($)
  let community: ModEntry[] = []
  for (const path of [`${config}/plugins/marketplaces/bonnevielabs/.claude-plugin/marketplace.json`, `${$.plugin.root}/../../.claude-plugin/marketplace.json`]) {
    const raw = await read(path).catch(() => '')
    if (raw) {
      community = entriesOf(raw, 'bonnevie-kit')
      break
    }
  }
  cache = { at: now, mine, community }
  return cache
}

export const resetModLists = () => {
  cache = undefined
}

async function openChat($: EngineInterface, prompt: string, folder: string, surface: string | undefined, ready: string) {
  const opened = await openAppLink($, surface, newChatLink(prompt, folder))
  if (opened) $.ui.toast(ready)
  else {
    const copied = await $.ui.copy({ text: prompt, surface: surface as never }).catch(() => ({ isCopied: false }))
    $.ui.toast(`Start a new chat in ${folder}${copied.isCopied ? ' and paste (the prompt is copied).' : `: ${prompt}`}`)
  }
  return { opened }
}

const EMPTY_MARKET = `${JSON.stringify({ name: WORKSHOP_MARKET, owner: { name: 'Me' }, plugins: [] }, null, 2)}\n`

/** Writes the guide (and an empty marketplace the first time), then opens the building chat. */
export async function makeMod($: EngineInterface, surface?: string) {
  const dir = await workshopDir($)
  try {
    await $.fs.write(`${dir}/GUIDE.md`, guide(dir))
    const has = await $.fs.read(`${dir}/.claude-plugin/marketplace.json`).then(() => true, () => false)
    if (!has) await $.fs.write(`${dir}/.claude-plugin/marketplace.json`, EMPTY_MARKET)
  } catch {
    $.ui.toast(`Could not write ${dir}. Check that the folder can be written.`)
    return { opened: false }
  }
  resetModLists()
  return openChat($, MAKE_PROMPT, dir, surface, 'A new chat is ready to build your mod: press Return there.')
}

export async function shareMod($: EngineInterface, m: ModEntry, surface?: string) {
  const dir = await workshopDir($)
  await $.fs.write(`${dir}/GUIDE.md`, guide(dir)).catch(() => undefined)
  return openChat($, sharePrompt(m), dir, surface, `A new chat is ready to share ${m.name}: press Return there.`)
}

export async function installMod($: EngineInterface, m: ModEntry, surface?: string) {
  return openChat($, installPrompt(m), await homeDir($), surface, `A new chat is ready to install ${m.name}: press Return there.`)
}

export const MAKE_PROMPT = 'I want to make my own mod for Claude Code. Read GUIDE.md in this folder first, then ask me what the mod should do.'

export const sharePrompt = (m: ModEntry) =>
  `Share my mod "${m.slug}" with the BonnevieLabs community. Follow the "Sharing" section of GUIDE.md in this folder exactly: show me everything that will be published and wait for my OK before anything leaves this Mac.`

export const installPrompt = (m: ModEntry) =>
  `Install the community mod "${m.slug}"${m.author ? ` by @${m.author}` : ''} from the bonnevielabs marketplace. First read its files (claude plugin marketplace update bonnevielabs, then look in the marketplace's community/${m.slug} folder) and tell me in two or three plain lines what it does and what it can touch. Wait for my OK, then run: claude plugin install ${m.slug}@bonnevielabs, and tell me to run /reload-plugins.`

export function guide(dir: string) {
  return `# Making a mod with BonnevieLabs™ Kit

You are helping someone make their own mod: a small change to Claude Code's own interface or behaviour (a band
above the prompt, a pane, a toast, a slash command, a hook on tool calls). Load the \`plugin-authoring\` skill and
follow it for the engine's API. This guide adds where the mod lives and the kit's house rules.

## First: ask, then build

Ask what the mod should do and when, in plain words. Propose the smallest version, in two or three lines, and
build it once the person agrees. They may not be technical: no jargon, explain each step in one line.

## Where it lives

This folder (\`${dir}\`) is a local plugin marketplace named \`${WORKSHOP_MARKET}\`. Each mod is one plugin:

- \`plugins/<slug>/\`, with \`.claude-plugin/plugin.json\` (\`name\` = the slug, \`description\` one plain line,
  \`version\` "0.1.0", \`author\` { "name": the person's name or handle }).
- One entry for it in \`.claude-plugin/marketplace.json\`:
  \`{ "name": "<slug>", "source": "./plugins/<slug>", "description": "...", "version": "0.1.0" }\`.
- The slug is lowercase words joined by hyphens: \`focus-timer\`.

The kit's Mods tab lists every entry of that marketplace under "Your mods".

## House rules (the kit's look and manners)

- Quiet by default: it never competes with the conversation. Short, calm toasts. No emoji.
- If it calls a model or an API, it says so after each run, with the tokens it used.
- It must obey its off switch. The kit stores it in \`~/.claude/mods/switches.json\` as \`"user:<slug>": 0\` when the
  person turns it off in the Mods tab. Read that file at session start and every few seconds (a missing file or
  key means on); while it is 0 the mod draws nothing and changes nothing.
- It never sends data off the Mac unless that is the point of the mod and the person asked for it.

## Install and test

1. \`claude plugin validate plugins/<slug>\` and \`claude plugin test plugins/<slug>\` (write at least one test).
2. The first time only: \`claude plugin marketplace add "${dir}"\`.
3. \`claude plugin install <slug>@${WORKSHOP_MARKET}\` (after a change: \`claude plugin marketplace update ${WORKSHOP_MARKET}\`).
4. Tell the person to type \`/reload-plugins\`, then check it with them.

## Sharing

Used when the person presses Share in the Mods tab. Nothing leaves the Mac before step 3.

1. Read every file in \`plugins/<slug>/\`. Remove anything personal: names other than their chosen handle, paths
   with their user name, emails, tokens, keys, private links. If you find a secret, stop and tell them.
2. Check \`gh auth status\`. If they are not signed in, tell them to run \`gh auth login\` themselves (a free GitHub
   account is needed; their GitHub name is the credit shown on the mod). Never type their password or code.
3. Show them: the list of files, the description, the credit line "by @<their GitHub name>", and that it will be
   public on GitHub at ${COMMUNITY_REPO}. Ask for a clear yes.
4. Then: fork ${COMMUNITY_REPO} (\`gh repo fork ${COMMUNITY_REPO} --clone\`), make a branch \`mod/<slug>\`, copy the mod to
   \`community/<slug>/\`, set \`author.name\` in its plugin.json to their GitHub name, and add this entry to the
   repo's \`.claude-plugin/marketplace.json\` plugins list:
   \`{ "name": "<slug>", "source": "./community/<slug>", "description": "...", "version": "...", "author": { "name": "<GitHub name>" } }\`.
5. Commit, push, and open a pull request to ${COMMUNITY_REPO} titled \`Mod: <Name>\`, its body: what the mod does in two
   lines, what it can touch, and "Made by @<GitHub name>".
6. Tell them it was sent: BonnevieLabs™ reviews every shared mod, and if it is accepted it appears for everyone under
   Community in the Mods tab, credited to them. They will see the answer on the pull request.
`
}
