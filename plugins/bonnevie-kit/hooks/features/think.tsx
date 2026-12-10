// Feature: think. The person picks how Claude reasons. A thinker is a method attached
// to each prompt as a note only the model reads; the prompt the person typed is never
// changed. Ported from jmb-mods/think; spec in docs/DESIGN.md ("think").
//
// Why a note per prompt and not the system prompt: a system-prompt change only takes
// hold in a new chat or after a compaction, so switching thinkers mid-chat would do
// nothing. A note rides with the next message and costs nothing when off.
//
// Auto never adds a lens by itself (Miggy 2026-12-10: "I don't want it to run automatically on a prompt"). When a
// prompt reads as a real problem (thinkers.ts, suggestFor: deliberately not sensitive) it asks first: "Use a thinker
// for this problem?" with the best fit first, two more, and No. A pick rides with that message only; No sends it
// as typed. At most one suggestion every few prompts.
//
// Switches (kit/config.ts): off = no note, no row, /think refuses. Manual = no suggestions; a pinned or
// one-message thinker picked with /think still applies.
import { atom, read, update } from 'claude-code'
import type { ElementTable, EngineInterface, RenderInput } from 'claude-code'

import { INK, MUTED } from '../kit/brand'
import { isManual, isOn } from '../kit/config'
import type { On } from '../kit/on'
import { THINKERS, byId, match, noteTokens, pinnedNote, suggestFor } from './thinkers'
import { ownText } from './polish'
import { willStructure } from './brief'

const ID = 'think'
const OFF_TEXT = 'Think is off. Turn it on in the Mods tab.'

// The b. mark where the surface draws Svg; the terminal has none.

const mode = atom({ plugin: 'bonnevie-kit', key: 'thinkMode' } as const, 'auto')
const once = atom({ plugin: 'bonnevie-kit', key: 'thinkOnce' } as const, '')
const isPicking = atom({ plugin: 'bonnevie-kit', key: 'thinkIsPicking' } as const, false)

/** After a suggestion, this many prompts go by before the next one. */
const QUIET_PROMPTS = 5
let quiet = 0
export const ASK = 'Use a thinker for this problem?'
const NO = 'No thanks'
/** A pinned thinker skips only the shortest replies. */
const PIN_MIN_WORDS = 3
const FALLBACK = 'auto'

// The plugin store is shared by every feature of the kit: keys carry the feature id.
const DEFAULT_KEY = 'think:default'
const modeKey = (sid: string) => `think:mode:${sid}`

let sid = ''

// One module holds every feature, and the engine refuses a second matcher-less hook on
// the same event (register.tsx already holds session.start). A matcher that every
// input passes keeps each feature's hook its own.
const ANY_START = { isInteractive: [true, false] } as const
const ANY_PROMPT = { wait: [true, false] } as const

const valid = (m: unknown): m is string => m === 'off' || m === 'auto' || (typeof m === 'string' && byId(m) !== undefined)
const label = (m: string) => (m === 'off' ? 'Off' : m === 'auto' ? 'Auto' : (byId(m)?.name ?? m))

async function setMode($: EngineInterface, m: string, opts: { isDefault?: boolean } = {}) {
  await update($, mode, () => m)
  await update($, once, () => '')
  await update($, isPicking, () => false)
  if (sid) await $.store.set(modeKey(sid), m).catch(() => undefined)
  if (opts.isDefault) await $.store.set(DEFAULT_KEY, m).catch(() => undefined)
}

function describe(m: string) {
  if (m === 'off') return 'Thinking lens off for this chat.'
  if (m === 'auto')
    return isManual(ID)
      ? 'Thinking lens: auto, but Think is set to Manual in the Mods tab, so no lens is added until you pick one with /think <name>.'
      : 'Thinking lens: auto. When a message reads as a real problem, Think asks first which thinker to use.'
  const t = byId(m)
  return t ? `Thinking lens: ${t.name}, ${t.gist}. Applies to every message in this chat until you change it.` : 'Thinking lens set.'
}

const roster = () =>
  [
    '/think            open the picker',
    '/think auto       suggests a thinker on real problems (the default)',
    '/think off        no lens in this chat',
    ...THINKERS.map(t => `/think ${t.id.padEnd(10)} ${t.name}: ${t.gist}`),
    '/think <name> <question>   that thinker for one message only',
    '/think default <auto|off|name>   what new chats start with',
  ].join('\n')

export function registerThink(on: On) {
  on('session.start', ANY_START, async ($, e, next) => {
    sid = await $.session.id().catch(() => '')
    const saved = sid ? await $.store.get(modeKey(sid)).catch(() => undefined) : undefined
    const def = await $.store.get(DEFAULT_KEY).catch(() => undefined)
    await update($, mode, () => (valid(saved) ? saved : valid(def) ? def : FALLBACK))
    await $.command.register({
      name: 'think',
      description:
        'Pick how Claude reasons in this chat: "/think" opens the picker, "/think auto", "/think off", "/think socrates" (or feynman, munger, popper, bayes, aristotle, taleb, suntzu), "/think socrates <question>" for one message, "/think list"',
      argumentHint: '[auto|off|list|<thinker>] [question]',
      immediate: true,
    }).catch(() => undefined) // another plugin may own the name already: never take the session down
    return next(e)
  })

  on('prompt.submit', ANY_PROMPT, async ($, e, next) => {
    if (!isOn(ID) || e.isMeta || e.command) return next(e)
    const kind = e.origin.kind as string
    if (kind !== 'composer' && kind !== 'bridge') return next(e)
    const words = e.text.trim().split(/\s+/).filter(Boolean).length
    const onceId = await read($, once)
    const m = await read($, mode)
    let note = ''
    if (onceId) {
      const t = byId(onceId)
      if (t) note = pinnedNote(t, true)
      await update($, once, () => '')
    } else if (m === 'auto') {
      // Suggest, never apply by itself. Not on a prompt Structure offered on (one question at a time); Polish
      // runs before this hook (register.tsx), so a prompt it holds never gets here.
      if (quiet > 0) quiet -= 1
      else if (!isManual(ID) && kind === 'composer' && !willStructure(e.text)) {
        const fits = suggestFor(ownText(e.text))
        if (fits.length) {
          quiet = QUIET_PROMPTS
          const options = [...fits.slice(0, 3).map(t => t.name), NO]
          let answer = ''
          try {
            answer = await $.ui.ask(ASK, { options, header: 'Think' })
          } catch {
            answer = ''
          }
          const t = answer && answer !== NO ? match(answer) : undefined
          if (t) {
            note = pinnedNote(t, true)
            $.ui.toast(`${t.name} adds about ${noteTokens(t)} tokens to this message.`)
          }
        }
      }
    } else if (m !== 'off') {
      const t = byId(m)
      if (t && words >= PIN_MIN_WORDS) note = pinnedNote(t, false)
    }
    if (!note) return next(e)
    return next({ ...e, context: [...(e.context ?? []), note] })
  }).catch(($, e, next) => next(e))

  on('command.run', { command: 'think' }, async ($, e) => {
    if (!isOn(ID)) return { text: OFF_TEXT }
    const raw = e.args.trim()
    const low = raw.toLowerCase()
    if (!raw) {
      const open = !(await read($, isPicking))
      await update($, isPicking, () => open)
      return { text: open ? `Pick a thinker in the row above the prompt. Now: ${label(await read($, mode))}.` : 'Picker closed.' }
    }
    if (low === 'list' || low === 'help') return { text: roster() }
    if (low === 'auto' || low === 'off') {
      await setMode($, low)
      return { text: describe(low) }
    }
    if (low.startsWith('default')) {
      const want = low.slice('default'.length).trim()
      const m = want === 'auto' || want === 'off' ? want : match(want)?.id
      if (!m) return { text: 'Say which: /think default auto, /think default off, or /think default <thinker>.' }
      await setMode($, m, { isDefault: true })
      return { text: `New chats now start with: ${label(m)}. This chat too.` }
    }
    // "<name>" pins it; "<name> <question>" uses it once. "sun tzu" is two words.
    const parts = raw.split(/\s+/)
    const two = parts.length >= 2 ? match(`${parts[0]}${parts[1]}`) : undefined
    const t = two ?? match(parts[0] ?? '')
    if (!t) return { text: `No thinker called "${parts[0]}".\n${roster()}` }
    const question = parts.slice(two ? 2 : 1).join(' ').trim()
    if (!question) {
      await setMode($, t.id)
      return { text: describe(t.id) }
    }
    await update($, once, () => t.id)
    await update($, isPicking, () => false)
    const filled = await $.prompt.fill({ text: question, mode: 'replace' }).catch(() => undefined)
    return {
      text: filled?.isFilled
        ? `${t.name} for this one message. It's in the prompt box: press Enter.`
        : `${t.name} for your next message only. Type the question and send it.`,
    }
  })

}

/** This feature's segment of the band above the prompt (kit/band.tsx draws the b. mark and the row). */
export async function thinkBand($: EngineInterface, e: RenderInput<'AbovePrompt'>) {
  if (!isOn(ID) || e.props.hasSurvey) return null
  const m = await read($, mode)
  const o = await read($, once)
  const picking = await read($, isPicking)
  const els = $.ui.resolve(e)
  const { Box, Button, Text } = els
  const desk = e.surface !== 'terminal'
  const ink = desk ? { color: INK } : {}
  const muted = desk ? { color: MUTED } : { dimColor: true }
  // One quiet segment: the label, muted detail, quiet text buttons (the band adds the b. mark).
  const row = (children: JSX.Element[]) => (
    <Box flexDirection="row" alignItems="center" gap={1}>
      {children}
    </Box>
  )
  const name = (key: string, text: string) => (
    <Text key={key} size="footnote" weight="medium" wrap="truncate-end" {...ink}>
      {text}
    </Text>
  )
  const note = (key: string, text: string) => (
    <Text key={key} size="footnote" wrap="truncate-end" {...muted}>
      {text}
    </Text>
  )

  if (picking) {
    // The current choice is drawn at full strength, the rest dim.
    return row([
      name('l', 'Think like'),
      <Button key="pick-auto" label="Auto" plain dimColor={m !== 'auto'} onPress={() => setMode($, 'auto')} />,
      ...THINKERS.map(t => (
        <Button key={`pick-${t.id}`} label={t.name} plain dimColor={m !== t.id} onPress={() => setMode($, t.id)} />
      )),
      <Button key="pick-off" label="Off" plain dimColor={m !== 'off'} onPress={() => setMode($, 'off')} />,
      <Button key="pick-close" label="Close" plain dimColor onPress={() => update($, isPicking, () => false)} />,
    ])
  }
  const onceT = o ? byId(o) : undefined
  if (onceT) {
    return row([
      name('l', onceT.name),
      note('n', 'next message only'),
      <Button key="once-cancel" label="Cancel" plain dimColor onPress={() => update($, once, () => '')} />,
    ])
  }
  const pinned = byId(m)
  if (pinned) {
    return row([
      name('l', pinned.name),
      note('n', 'thinking lens'),
      <Button key="change" label="Change" plain dimColor onPress={() => update($, isPicking, () => true)} />,
      <Button key="to-auto" label="Auto" plain dimColor onPress={() => setMode($, 'auto')} />,
    ])
  }
  // Auto and off draw nothing: auto shows itself in the reply, when it is used.
  return null
}
