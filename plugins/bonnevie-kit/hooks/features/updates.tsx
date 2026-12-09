// Feature: updates. Keeps the kit current and says what is new. Spec: docs/DESIGN.md
// ("updates"), decision 0007.
//
// When a chat starts (at most every CHECK_MS), the kit reads its own version and the newest
// one on GitHub (CHANGES.json, newest first, one plain line per version). If GitHub is ahead:
//   install "auto": it runs Claude Code's own update commands and says the new version
//                   loads in the next chat;
//   install "ask":  the band offers Update / Later (Later skips that version).
// The first chat on a new version shows one "Updated to X · <what's new>" line until OK.
// Before the person has chosen, the band asks once: "Keep the kit up to date by itself?"
import { atom, read, update } from 'claude-code'
import type { EngineInterface, RenderInput } from 'claude-code'
import type { On } from '../kit/on'
import { INK, MUTED } from '../kit/brand'
import { homeDir, isOn, refreshSwitches, setChoice, switches } from '../kit/config'
import { FEATURES, UPDATES_INSTALL } from '../kit/features'

const ID = 'updates' as const
const TITLE = FEATURES.find(f => f.id === ID)?.title ?? 'Updates'

export const MARKETPLACE = 'bonnevielabs'
export const PLUGIN_ID = `bonnevie-kit@${MARKETPLACE}`
export const CHANGES_URL = 'https://raw.githubusercontent.com/JMB-Labs/bonnevie-kit/main/plugins/bonnevie-kit/CHANGES.json'
/** How often a chat start looks at GitHub. */
export const CHECK_MS = 6 * 60 * 60 * 1000
const RUN_MS = 3 * 60 * 1000

export type Change = { version: string; line: string }
export type UpdatesBand =
  | { kind: 'choose' }
  | { kind: 'available'; version: string; line: string }
  | { kind: 'running'; version: string }
  | { kind: 'downloaded'; version: string; line: string }
  | { kind: 'failed'; version: string }
  | { kind: 'new'; version: string; line: string }

const BAND = atom({ plugin: 'bonnevie-kit', key: 'updatesBand' } as const, null)

// ---- pure parts, exported for the tests -----------------------------------------------

/** -1, 0 or 1 for two dotted versions ("0.1.10" > "0.1.9"). */
export function compareVersions(a: string, b: string) {
  const pa = a.split('.').map(n => parseInt(n, 10) || 0)
  const pb = b.split('.').map(n => parseInt(n, 10) || 0)
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0)
    if (d) return d > 0 ? 1 : -1
  }
  return 0
}

export function parseChanges(text: string): Change[] {
  try {
    const j = JSON.parse(text) as unknown
    if (!Array.isArray(j)) return []
    return j
      .filter((c): c is Change => !!c && typeof c === 'object' && typeof (c as Change).version === 'string' && typeof (c as Change).line === 'string')
      .sort((x, y) => compareVersions(y.version, x.version))
  } catch {
    return []
  }
}

/** What changed after `from` up to and including `to`, newest first, as one line. */
export function linesBetween(changes: Change[], from: string, to: string) {
  return changes
    .filter(c => compareVersions(c.version, from) > 0 && compareVersions(c.version, to) <= 0)
    .map(c => c.line)
    .join(' · ')
}

/**
 * The person's choice: 'auto', 'ask', or '' before they have chosen. "Ask me" is the Mods
 * tab's default, which the switch file leaves out, so having answered is remembered in the
 * store ('updates:asked'); INSTALL.md may also write "ask" into the switch file.
 */
export async function installChoice($: EngineInterface) {
  const v = switches()[`${ID}:${UPDATES_INSTALL.key}`]
  if (v === 'auto' || v === 'ask') return v
  return (await $.store.get('updates:asked').catch(() => undefined)) ? 'ask' : ''
}

// ---- reading versions -----------------------------------------------------------------

async function localVersion($: EngineInterface) {
  try {
    const j = JSON.parse(String(await $.fs.read(`${$.plugin.root}/.claude-plugin/plugin.json`))) as { version?: string }
    return j.version ?? ''
  } catch {
    return ''
  }
}

async function localChanges($: EngineInterface) {
  try {
    return parseChanges(String(await $.fs.read(`${$.plugin.root}/CHANGES.json`)))
  } catch {
    return []
  }
}

async function remoteChanges($: EngineInterface) {
  try {
    const r = await $.http.fetch(CHANGES_URL)
    return r.ok ? parseChanges(r.text) : []
  } catch {
    return []
  }
}

// ---- running the update ---------------------------------------------------------------

/** The `claude` command: on PATH, else where the installers put it. */
async function claudeBin($: EngineInterface) {
  const h = await homeDir($)
  for (const p of [`${h}/.local/bin/claude`, `${h}/.claude/local/claude`, '/opt/homebrew/bin/claude', '/usr/local/bin/claude']) {
    if (await $.fs.exists(p).catch(() => false)) return p
  }
  return 'claude'
}

/** Claude Code's own two update commands. True when both succeed. */
export async function runUpdate($: EngineInterface) {
  const bin = await claudeBin($)
  for (const argv of [
    [bin, 'plugin', 'marketplace', 'update', MARKETPLACE],
    [bin, 'plugin', 'update', PLUGIN_ID],
  ]) {
    const r = await $.process.run(argv, { timeoutMs: RUN_MS }).catch(() => ({ exitCode: 1 }))
    if (r.exitCode !== 0) return false
  }
  return true
}

async function install($: EngineInterface, version: string, line: string) {
  await update($, BAND, () => ({ kind: 'running' as const, version }))
  const ok = await runUpdate($)
  await update($, BAND, () => (ok ? { kind: 'downloaded' as const, version, line } : { kind: 'failed' as const, version }))
}

// ---- the check at chat start ----------------------------------------------------------

export async function checkUpdates($: EngineInterface, force = false) {
  if (!isOn(ID)) return
  const local = await localVersion($)
  if (!local) return
  // 1. What is new since the last version this person saw.
  const seen = String((await $.store.get('updates:seen').catch(() => undefined)) ?? '')
  if (!seen) await $.store.set('updates:seen', local).catch(() => undefined)
  else if (compareVersions(local, seen) > 0) {
    const line = linesBetween(await localChanges($), seen, local)
    await update($, BAND, () => ({ kind: 'new' as const, version: local, line }))
  }
  // 2. Not chosen yet: ask once, before anything else happens.
  const mode = await installChoice($)
  if (!mode) {
    if (!(await read($, BAND))) await update($, BAND, () => ({ kind: 'choose' as const }))
    return
  }
  // 3. Is GitHub ahead?
  const now = Date.now()
  const last = Number((await $.store.get('updates:checkedAt').catch(() => 0)) ?? 0)
  if (!force && now - last < CHECK_MS) return
  await $.store.set('updates:checkedAt', now).catch(() => undefined)
  const remote = await remoteChanges($)
  const newest = remote[0]
  if (!newest || compareVersions(newest.version, local) <= 0) return
  const line = linesBetween(remote, local, newest.version)
  if (mode === 'auto') {
    await install($, newest.version, line)
    return
  }
  const later = String((await $.store.get('updates:later').catch(() => undefined)) ?? '')
  if (!force && later === newest.version) return
  // The what's-new line, if any, waits for its OK first.
  const shown = await read($, BAND)
  if (!shown || shown.kind === 'choose') await update($, BAND, () => ({ kind: 'available' as const, version: newest.version, line }))
}

// ---- the band ------------------------------------------------------------------------

type Row = { label: string; detail: string; buttons: Array<{ key: string; label: string; onPress: () => void }> }

async function choose($: EngineInterface, value: 'auto' | 'ask') {
  await $.store.set('updates:asked', true).catch(() => undefined)
  await setChoice($, ID, UPDATES_INSTALL, value)
  await update($, BAND, () => null)
  void checkUpdates($, true).catch(() => undefined)
}

async function acknowledge($: EngineInterface, version: string) {
  await $.store.set('updates:seen', version).catch(() => undefined)
  await update($, BAND, () => null)
}

export async function updatesBand($: EngineInterface, e: RenderInput<'AbovePrompt'>) {
  if (e.props.hasSurvey || !isOn(ID)) return null
  const b = await read($, BAND)
  if (!b) return null
  let row: Row
  if (b.kind === 'choose')
    row = {
      label: 'Kit updates',
      detail: 'install new versions by itself?',
      buttons: [
        { key: 'updates-auto', label: 'By itself', onPress: () => void choose($, 'auto') },
        { key: 'updates-ask', label: 'Ask me', onPress: () => void choose($, 'ask') },
      ],
    }
  else if (b.kind === 'available')
    row = {
      label: `Kit ${b.version} is out`,
      detail: b.line || 'new version',
      buttons: [
        { key: 'updates-install', label: 'Update', onPress: () => void install($, b.version, b.line) },
        {
          key: 'updates-later',
          label: 'Later',
          onPress: () => void $.store.set('updates:later', b.version).then(() => update($, BAND, () => null)),
        },
      ],
    }
  else if (b.kind === 'running') row = { label: `Updating to ${b.version}`, detail: 'a few seconds', buttons: [] }
  else if (b.kind === 'downloaded')
    row = {
      label: `Kit ${b.version} downloaded`,
      detail: b.line ? `${b.line} · loads in your next chat` : 'loads in your next chat',
      buttons: [{ key: 'updates-ok', label: 'OK', onPress: () => void update($, BAND, () => null) }],
    }
  else if (b.kind === 'failed')
    row = {
      label: 'Update did not finish',
      detail: `run /plugin and update ${PLUGIN_ID}`,
      buttons: [
        { key: 'updates-retry', label: 'Retry', onPress: () => void install($, b.version, '') },
        { key: 'updates-close', label: 'Close', onPress: () => void update($, BAND, () => null) },
      ],
    }
  else
    row = {
      label: `Updated to ${b.version}`,
      detail: b.line || "see what's new in the README",
      buttons: [{ key: 'updates-seen', label: 'OK', onPress: () => void acknowledge($, b.version) }],
    }
  const desk = e.surface !== 'terminal'
  const { Box, Text, Button } = $.ui.resolve(e)
  return (
    <Box key="updates-band" flexDirection="row" alignItems="center" gap={1}>
      <Text size="footnote" weight="medium" {...(desk ? { color: INK } : {})}>
        {row.label}
      </Text>
      <Text size="footnote" wrap="truncate-end" {...(desk ? { color: MUTED } : { dimColor: true })}>{`· ${row.detail}`}</Text>
      {row.buttons.map(x => (
        <Button key={x.key} plain label={x.label} onPress={x.onPress} />
      ))}
    </Box>
  )
}

// ---- hooks ---------------------------------------------------------------------------

export function registerUpdates(on: On) {
  on('session.start', { isInteractive: [true] }, async ($, e, next) => {
    const r = await next(e)
    try {
      await $.command.register({
        name: 'kitupdate',
        description: `${TITLE}: check GitHub for a newer BonnevieLabs Kit now.`,
        immediate: true,
      }).catch(() => undefined)
    } catch {
      // The check still runs without the command.
    }
    // Never hold up the chat: the check runs once it is open.
    $.clock.after(0, () => {
      void refreshSwitches($)
        .then(() => checkUpdates($))
        .catch(() => undefined)
    })
    return r
  })

  on('command.run', { command: 'kitupdate' }, async ($, e) => {
    if (!isOn(ID)) return { text: `${TITLE} is off. Turn it on in the Mods tab.` }
    const local = await localVersion($)
    const remote = (await remoteChanges($))[0]
    if (!remote) return { text: `You have ${local || 'the kit'}. GitHub did not answer; try again later.` }
    if (compareVersions(remote.version, local) <= 0) return { text: `You have ${local}, the newest.` }
    if (e.args.trim() === 'now' || (await installChoice($)) === 'auto') {
      void install($, remote.version, remote.line).catch(() => undefined)
      return { text: `Updating to ${remote.version}. It loads in your next chat.` }
    }
    await update($, BAND, () => ({ kind: 'available' as const, version: remote.version, line: remote.line }))
    return { text: `${remote.version} is out: ${remote.line}. Press Update above the prompt, or run /kitupdate now.` }
  })
}
