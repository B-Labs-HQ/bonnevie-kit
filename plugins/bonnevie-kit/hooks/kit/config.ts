// The config folder and the shared switch file. Every feature reads its switches
// through here so a flip in the Mods tab reaches every open chat within POLL_MS.
import type { EngineInterface } from 'claude-code'
import { FEATURES, type Choice, type FeatureId } from './features'

export const POLL_MS = 3000

let configDir = ''
let home = ''
let lastRaw: string | null = null
let cached: Record<string, unknown> = {}

const clean = (v: string | undefined | null) => (v ?? '').trim().replace(/\\/g, '/').replace(/\/+$/, '')

/** The person's home folder ('' when unknown). */
export async function homeDir($: EngineInterface) {
  if (home) return home
  home = clean(await $.env.get('HOME').catch(() => undefined)) || clean(await $.env.get('USERPROFILE').catch(() => undefined))
  return home
}

/** CLAUDE_CONFIG_DIR, else <home>/.claude. */
export async function claudeDir($: EngineInterface) {
  if (configDir) return configDir
  const h = await homeDir($)
  const set = clean(await $.env.get('CLAUDE_CONFIG_DIR').catch(() => undefined))
  const dir = set ? (set === '~' ? h : set.startsWith('~/') ? `${h}${set.slice(1)}` : set) : `${h}/.claude`
  if (h || set) configDir = dir
  return dir
}

export async function switchesPath($: EngineInterface) {
  return `${await claudeDir($)}/mods/switches.json`
}

function parse(raw: string): Record<string, unknown> {
  try {
    const j = JSON.parse(raw) as unknown
    return j && typeof j === 'object' && !Array.isArray(j) ? (j as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

/** Reads the switch file; returns true when it changed since the last read. */
export async function refreshSwitches($: EngineInterface) {
  let raw = ''
  try {
    const p = await switchesPath($)
    raw = (await $.fs.exists(p)) ? String(await $.fs.read(p)) : ''
  } catch {
    raw = ''
  }
  if (raw === lastRaw) return false
  lastRaw = raw
  cached = parse(raw)
  return true
}

export const switches = () => cached

const feature = (id: FeatureId) => FEATURES.find(f => f.id === id)

/** Absent means the feature's default: on, unless it is marked offByDefault (Miggy's defaults, 2026-12-10). */
export function isOn(id: FeatureId) {
  const v = cached[id]
  return v === undefined ? !feature(id)?.offByDefault : v !== false
}
export const isManual = (id: FeatureId) => cached[`${id}:mode`] === 'manual'
export function isHidden(id: FeatureId) {
  const v = cached[`${id}:hidden`]
  return v === undefined ? !!feature(id)?.hiddenByDefault : v === true
}

async function write($: EngineInterface, next: Record<string, unknown>) {
  // $.fs.write creates missing folders itself.
  const text = `${JSON.stringify(next, null, 2)}\n`
  await $.fs.write(await switchesPath($), text)
  lastRaw = text
  cached = next
}

/** Flip one switch and save. kind: 'on' | 'hidden' | 'mode'. Returns the new value. */
export async function flip($: EngineInterface, id: FeatureId, kind: 'on' | 'hidden' | 'mode') {
  await refreshSwitches($)
  const next = { ...cached }
  if (kind === 'on') {
    // Only a choice that differs from the default is stored.
    const want = !isOn(id)
    if (want === !feature(id)?.offByDefault) delete next[id]
    else next[id] = want
  } else if (kind === 'hidden') {
    next[`${id}:hidden`] = !isHidden(id)
  } else {
    if (isManual(id)) delete next[`${id}:mode`]
    else next[`${id}:mode`] = 'manual'
  }
  await write($, next)
  $.ui.invalidate('ui.render')
  return kind === 'on' ? isOn(id) : kind === 'hidden' ? isHidden(id) : isManual(id)
}

/** Call once from session.start: reads the file now and polls it. */
export async function startSwitchPolling($: EngineInterface) {
  await refreshSwitches($)
  $.clock.every(POLL_MS, () => {
    void refreshSwitches($)
      .then(changed => {
        // Features read isOn/isManual/isHidden when they draw or act, so a redraw is enough.
        if (changed) $.ui.invalidate('ui.render')
      })
      .catch(() => undefined)
  })
}

/** The chosen value of a feature's choice; the first value when unset or unknown. */
export function choice(id: FeatureId, c: Choice) {
  const v = cached[`${id}:${c.key}`]
  return c.values.some(x => x.value === v) ? (v as string) : (c.values[0]?.value ?? '')
}

/** Steps a choice to its next value and saves. Returns the new value. */
export async function stepChoice($: EngineInterface, id: FeatureId, c: Choice) {
  await refreshSwitches($)
  const i = c.values.findIndex(x => x.value === choice(id, c))
  const nextValue = c.values[(i + 1) % c.values.length]?.value ?? ''
  const next = { ...cached }
  if (nextValue === c.values[0]?.value) delete next[`${id}:${c.key}`]
  else next[`${id}:${c.key}`] = nextValue
  await write($, next)
  $.ui.invalidate('ui.render')
  return nextValue
}

/** Sets one switch to a value (does nothing when it already has it). */
export async function setSwitch($: EngineInterface, id: FeatureId, kind: 'on' | 'hidden' | 'mode', value: boolean) {
  await refreshSwitches($)
  const now = kind === 'on' ? isOn(id) : kind === 'hidden' ? isHidden(id) : isManual(id)
  if (now !== value) await flip($, id, kind)
}

/** A whole-number setting, clamped to [min, max]; def when unset or not a number. */
export function numberSetting(key: string, def: number, min: number, max: number) {
  const v = cached[key]
  return typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, Math.round(v))) : def
}

/** Saves a whole-number setting (clamped); the default is stored as no entry. Returns the saved value. */
export async function setNumber($: EngineInterface, key: string, value: number, def: number, min: number, max: number) {
  await refreshSwitches($)
  const v = Math.max(min, Math.min(max, Math.round(value)))
  if (numberSetting(key, def, min, max) === v) return v
  const next = { ...cached }
  if (v === def) delete next[key]
  else next[key] = v
  await write($, next)
  $.ui.invalidate('ui.render')
  return v
}

/** Sets a choice to one of its values and saves. */
export async function setChoice($: EngineInterface, id: FeatureId, c: Choice, value: string) {
  await refreshSwitches($)
  if (!c.values.some(x => x.value === value) || choice(id, c) === value) return
  const next = { ...cached }
  if (value === c.values[0]?.value) delete next[`${id}:${c.key}`]
  else next[`${id}:${c.key}`] = value
  await write($, next)
  $.ui.invalidate('ui.render')
}
