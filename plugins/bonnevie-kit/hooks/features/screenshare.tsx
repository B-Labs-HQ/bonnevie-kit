// Feature: screenshare (Screen Share). See docs/DESIGN.md, "screenshare".
//
// `/screenshare` toggles masking for this chat. While it is on, what the transcript DRAWS
// has emails, phone numbers, money amounts and personal names covered with neutral bars of
// the same length. Masking happens only at the drawing layer (ui.render rewrites of the
// rows' props): the stored conversation and what Claude reads are never touched.
import { atom, read, update } from 'claude-code'
import type { EngineInterface, RenderInput } from 'claude-code'
import type { On } from '../kit/on'
import { ACCENT_TEXT, MUTED, markSvg } from '../kit/brand'
import { isOn } from '../kit/config'
import { FEATURES } from '../kit/features'

const ID = 'screenshare' as const
const TITLE = FEATURES.find(f => f.id === ID)?.title ?? 'Screen Share'
const OFF_LINE = `${TITLE} is off. Turn it on in the Mods tab.`
const STORE_NAMES = 'screenshareNames'

const MASKING = atom({ plugin: 'bonnevie-kit', key: 'screenshareOn' } as const, false)
const NAMES = atom({ plugin: 'bonnevie-kit', key: 'screenshareNames' } as const, [] as string[])

/** One cell of a bar. A medium shade reads as neutral grey on light and dark themes. */
export const BAR = '▒'

// ---------------------------------------------------------------------------------------
// Detection. Pure functions, exported for the tests.

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g
// Candidates only; phoneLooksReal() decides, so dates, versions, ids and ports stay visible.
const PHONE = /(?<![\w@.])(?:\+\d{1,3}[ .-]?)?(?:\(\d{1,4}\)[ .-]?)?\d{2,4}(?:[ .-]?\d{2,4}){1,4}(?![\w@]|\.\d)/g
const MONEY = [
  /[$€£¥₱₹]\s?\d[\d,]*(?:\.\d+)?(?:\s?(?:[kKmMbB]n?|million|billion|thousand)\b)?/g,
  /\b(?:USD|PHP|Php|EUR|GBP|JPY|AUD|CAD|SGD|HKD|INR|CHF|CNY)\s?\d[\d,]*(?:\.\d+)?(?:\s?(?:[kKmM]|million|billion|thousand)\b)?/g,
  /\b\d[\d,]*(?:\.\d+)?\s?(?:[kKmM]\s)?(?:USD|PHP|EUR|GBP|JPY|AUD|CAD|SGD|dollars?|pesos?|euros?|bucks)\b/g,
]
const CAP = "[A-Z][a-z]+(?:[-'][A-Z]?[a-z]+)?"
// "Mr Smith", "Dear Ana Cruz": one or two capitalised words after an honorific or greeting.
const HONORIFIC = new RegExp(`\\b(?:Mr|Mrs|Ms|Mx|Dr|Prof|Sir|Madam|Dear|Hi|Hello)\\.?\\s+(${CAP}(?:\\s+${CAP})?)`, 'g')
// "from Maria Santos", "with Jane Roe": two capitalised words after a cue word.
const CUE = new RegExp(`\\b(?:[Ff]rom|[Tt]o|[Ww]ith|[Cc]c|[Bb]y)\\s+(${CAP}\\s+${CAP})\\b`, 'g')

function phoneLooksReal(m: string) {
  const digits = m.replace(/\D/g, '')
  if (digits.length < 7 || digits.length > 15) return false
  if (/^\d{4}-\d{2}-\d{2}/.test(m)) return false
  if (m.startsWith('+') || m.startsWith('(')) return true
  if (/^\d+$/.test(m)) return /^0\d{9,10}$/.test(m) // a bare local mobile number
  if (m.includes('.') && !/^\d{3}\.\d{3}\.\d{4}$/.test(m)) return false // versions, IPs
  const groups = m.split(/[ .-]/)
  if (groups.length < 2) return false
  return digits.length >= 9 || groups[0]?.length === 3
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** The text with every sensitive run replaced by a bar of the same length. */
export function maskText(text: string, names: readonly string[] = []): string {
  if (!text) return text
  const spans: Array<[number, number]> = []
  const add = (start: number, end: number) => spans.push([start, end])
  for (const m of text.matchAll(EMAIL)) add(m.index ?? 0, (m.index ?? 0) + m[0].length)
  for (const re of MONEY) for (const m of text.matchAll(re)) add(m.index ?? 0, (m.index ?? 0) + m[0].length)
  for (const m of text.matchAll(PHONE)) if (phoneLooksReal(m[0])) add(m.index ?? 0, (m.index ?? 0) + m[0].length)
  for (const re of [HONORIFIC, CUE]) {
    for (const m of text.matchAll(re)) {
      const name = m[1] ?? ''
      const start = (m.index ?? 0) + m[0].lastIndexOf(name)
      add(start, start + name.length)
    }
  }
  for (const name of names) {
    const n = name.trim()
    if (n.length < 2) continue
    const re = new RegExp(`(?<![\\w])${escapeRe(n).replace(/\s+/g, '\\s+')}(?![\\w])`, 'gi')
    for (const m of text.matchAll(re)) add(m.index ?? 0, (m.index ?? 0) + m[0].length)
  }
  if (!spans.length) return text
  const out = text.split('')
  for (const [s, e] of spans) for (let i = s; i < e; i++) if (text[i] !== '\n') out[i] = BAR
  return out.join('')
}

/** Masks every string inside plain objects and arrays, keeping the shape. */
export function maskDeep(value: unknown, names: readonly string[], depth = 0): unknown {
  if (typeof value === 'string') return maskText(value, names)
  if (depth > 24 || value === null || typeof value !== 'object') return value
  if (Array.isArray(value)) {
    let changed = false
    const next = value.map(v => {
      const m = maskDeep(v, names, depth + 1)
      if (m !== v) changed = true
      return m
    })
    return changed ? next : value
  }
  const proto = Object.getPrototypeOf(value)
  if (proto !== Object.prototype && proto !== null) return value
  let changed = false
  const next: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    const m = maskDeep(v, names, depth + 1)
    if (m !== v) changed = true
    next[k] = m
  }
  return changed ? next : value
}

// ---------------------------------------------------------------------------------------

async function maskingNow($: EngineInterface) {
  if (!isOn(ID)) return null
  if (!(await read($, MASKING))) return null
  return await read($, NAMES)
}

async function loadNames($: EngineInterface) {
  try {
    const stored = await $.store.get(STORE_NAMES)
    const list = Array.isArray(stored) ? stored.filter((n): n is string => typeof n === 'string') : []
    await update($, NAMES, () => list)
  } catch {
    // No store: the list stays empty for this chat.
  }
}

async function saveNames($: EngineInterface, list: string[]) {
  await update($, NAMES, () => list)
  try {
    await $.store.set(STORE_NAMES, list)
  } catch {
    // Kept for this chat only.
  }
}

/** What `/screenshare <args>` does; returns the line it prints. */
async function runCommand($: EngineInterface, rawArgs: string): Promise<string> {
  if (!isOn(ID)) return OFF_LINE
  const args = rawArgs.trim()
  const m = /^(add|remove)\s+(.+)$/i.exec(args)
  if (m && m[1] && m[2]) {
    const name = m[2].trim().replace(/\s+/g, ' ')
    const list = [...(await read($, NAMES))]
    const has = list.findIndex(n => n.toLowerCase() === name.toLowerCase())
    if (m[1].toLowerCase() === 'add') {
      if (has < 0) list.push(name)
      await saveNames($, list)
      return `Added. ${list.length} ${list.length === 1 ? 'name' : 'names'} on your list.`
    }
    if (has >= 0) list.splice(has, 1)
    await saveNames($, list)
    return has >= 0 ? `Removed. ${list.length} ${list.length === 1 ? 'name' : 'names'} on your list.` : 'That name is not on your list.'
  }
  if (args && !/^(on|off|toggle)$/i.test(args)) return 'Usage: /screenshare, /screenshare add <name>, /screenshare remove <name>'
  // Names saved in another chat: make sure they are in before anything is drawn masked.
  if (!(await read($, NAMES)).length) await loadNames($)
  const now = await update($, MASKING, v => (/^on$/i.test(args) ? true : /^off$/i.test(args) ? false : !v))
  return now
    ? 'Screen share is on. Emails, phone numbers, amounts and names are covered on screen. Claude still reads the real text.'
    : 'Screen share is off.'
}

/** Band above the prompt while masking is on. Composes with the kit's other band rows. */
function band($: EngineInterface, e: RenderInput<'AbovePrompt'>, below: unknown) {
  const turnOff = () => void update($, MASKING, () => false)
  let row
  if (e.surface === 'desktop') {
    const { Box, Text, Button, Svg } = $.ui.resolve(e)
    row = (
      <Box key="screenshare-band" flexDirection="row" alignItems="center" gap={1}>
        <Svg source={markSvg(14)} alt="b." width={14} height={14} />
        <Text size="footnote" color={MUTED}>Screen share</Text>
        <Text size="footnote" color={ACCENT_TEXT}>on</Text>
        <Button key="screenshare-off" plain label="Turn off" onPress={turnOff} />
      </Box>
    )
  } else {
    const { Box, Text, Button } = $.ui.resolve(e)
    row = (
      <Box key="screenshare-band" flexDirection="row" gap={1}>
        <Text dimColor>Screen share</Text>
        <Text color={ACCENT_TEXT}>on</Text>
        <Button key="screenshare-off" plain label="Turn off" onPress={turnOff} />
      </Box>
    )
  }
  if (!below) return row
  const { Box } = $.ui.resolve(e)
  return (
    <Box flexDirection="column">
      {row}
      {below as never}
    </Box>
  )
}

export function registerScreenshare(on: On) {
  // Matched (any session) so it does not collide with the kit's other session.start hooks.
  on('session.start', { isInteractive: [true, false] }, async ($, e, next) => {
    const r = await next(e)
    try {
      await $.command.register({
        name: 'screenshare',
        description: 'Cover emails, phone numbers, amounts and names on screen while you record.',
        argumentHint: '[add <name> | remove <name>]',
        immediate: true,
      }).catch(() => undefined) // another plugin may own the name already: never take the session down
    } catch {
      // The command is a convenience; masking still follows the state.
    }
    await loadNames($)
    return r
  })

  // A name typed after "add" would show in the command's echo row; mask it there before the
  // command runs, then the next hook answers with the real name it kept.
  let pendingArgs: string | null = null
  on('command.run', { command: 'screenshare' }, async ($, e, next) => {
    pendingArgs = e.args
    const m = /^(\s*(?:add|remove)\s+)(.+)$/i.exec(e.args)
    if (!m || !m[1] || !m[2]) return next(e)
    return next({ ...e, args: m[1] + BAR.repeat(m[2].length) })
  })
  on('command.run', { command: 'screenshare' }, async ($, e) => {
    const args = pendingArgs ?? e.args
    pendingArgs = null
    return { text: await runCommand($, args) }
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey || !isOn(ID) || !(await read($, MASKING))) return next(e)
    return band($, e, await next(e))
  })

  on('ui.render', { component: 'UserMessage' }, async ($, e, next) => {
    const names = await maskingNow($)
    if (!names) return next(e)
    const text = maskText(e.props.text, names)
    return text === e.props.text ? next(e) : next({ ...e, props: { ...e.props, text } })
  })

  on('ui.render', { component: 'AssistantMessage' }, async ($, e, next) => {
    const names = await maskingNow($)
    if (!names) return next(e)
    const text = maskText(e.props.text, names)
    return text === e.props.text ? next(e) : next({ ...e, props: { ...e.props, text } })
  })

  on('ui.render', { component: 'CommandOutput' }, async ($, e, next) => {
    const names = await maskingNow($)
    if (!names) return next(e)
    const text = maskText(e.props.text, names)
    return text === e.props.text ? next(e) : next({ ...e, props: { ...e.props, text } })
  })

  on('ui.render', { component: 'ToolUse' }, async ($, e, next) => {
    const names = await maskingNow($)
    if (!names) return next(e)
    const input = maskDeep(e.props.input, names)
    const output = maskDeep(e.props.output, names)
    if (input === e.props.input && output === e.props.output) return next(e)
    return next({ ...e, props: { ...e.props, input, output } })
  })

  on('ui.render', { component: 'ToolResult' }, async ($, e, next) => {
    const names = await maskingNow($)
    if (!names) return next(e)
    const output = maskDeep(e.props.output, names)
    return output === e.props.output ? next(e) : next({ ...e, props: { ...e.props, output } })
  })
}
