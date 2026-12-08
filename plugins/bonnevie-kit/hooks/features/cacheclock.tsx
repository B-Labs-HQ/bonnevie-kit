// Feature: cacheclock. Counts down until this chat's prompt cache goes cold, when the next
// reply re-reads the whole context at full price. Spec: docs/DESIGN.md "cacheclock".
//
// What it measures:
//  - When: the main thread's last model response, taken at each main-loop `turn.complete`
//    (the turn's last request is its last response). On a resume, the classic SessionStart
//    input's `seconds_since_last_response` seeds it.
//  - How long: 5 minutes, the prompt cache's default lifetime. The engine states the
//    lifetime only on a model switch (`cache_ttl` on classic Pre/PostModelSwitch), so that
//    is read when it fires; `/cacheclock ttl 1h` sets it by hand ($.store).
//  - How much: `$.session.usage().context.tokens`, the input the last response was
//    answered over, which is what the next request re-reads.
// A turn whose usage shows no cache read or write means caching is off: the band stays away.
import { atom, read, update } from 'claude-code'
import type { EngineInterface, RenderElement } from 'claude-code'
import type { On } from '../kit/on'
import { flip, isHidden, isOn } from '../kit/config'
import { bandLine, kTokens, stackBand, startHandoff } from './handoff'

const ID = 'cacheclock' as const
const OFF_LINE = 'Cache Clock is off. Turn it on in the Mods tab.'
const TTL_KEY = 'cacheclock.ttlMs'

export const CACHE_DEFAULT_TTL_MS = 5 * 60_000

const LAST = atom({ plugin: 'bonnevie-kit', key: 'cacheclockLast' } as const, null as { at: number; tokens: number } | null)
const TTL = atom({ plugin: 'bonnevie-kit', key: 'cacheclockTtlMs' } as const, CACHE_DEFAULT_TTL_MS)
const DISMISSED = atom({ plugin: 'bonnevie-kit', key: 'cacheclockDismissed' } as const, 0)
const TICK = atom({ plugin: 'bonnevie-kit', key: 'cacheclockTick' } as const, 0)

/** "4:30" */
export function mmss(ms: number) {
  const s = Math.max(0, Math.ceil(ms / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/** "cold 3 min ago", "cold just now", "cold 2 h ago" */
export function coldAgo(ms: number) {
  const m = Math.floor(ms / 60_000)
  if (m < 1) return 'cold just now'
  if (m < 120) return `cold ${m} min ago`
  return `cold ${Math.floor(m / 60)} h ago`
}

function parseTtl(arg: string): number | undefined {
  const m = /^(\d+)\s*(m|min|h|hr)?$/i.exec(arg.trim())
  if (!m) return undefined
  const n = Number(m[1])
  const ms = /^h/i.test(m[2] ?? 'm') ? n * 3_600_000 : n * 60_000
  return ms >= 60_000 && ms <= 24 * 3_600_000 ? ms : undefined
}

// The band needs a per-second redraw while warm, a slow one while cold, none while away.
// One ticker per module; it writes TICK, which only this band reads.
let ticking = false
async function tick($: EngineInterface) {
  const now = await $.clock.now()
  await update($, TICK, () => now)
}
function startTicker($: EngineInterface) {
  if (ticking) return
  ticking = true
  let lastCold = 0
  $.clock.every(1000, () => {
    void (async () => {
      if (!isOn(ID) || isHidden(ID)) return
      const last = await read($, LAST)
      if (!last) return
      const now = await $.clock.now()
      const ttl = await read($, TTL)
      const left = last.at + ttl - now
      // Warm: every second. Cold: every 30 s is enough for "3 min ago".
      if (left > -1000 || now - lastCold >= 30_000) {
        if (left <= -1000) lastCold = now
        await tick($)
      }
    })().catch(() => undefined)
  })
}

async function learnTtl($: EngineInterface, ttl: unknown) {
  if (ttl === '1h') await update($, TTL, () => 3_600_000)
  else if (ttl === '5m') await update($, TTL, () => CACHE_DEFAULT_TTL_MS)
}

async function recordResponse($: EngineInterface, at: number, tokens: number) {
  await update($, LAST, () => ({ at, tokens }))
  await update($, DISMISSED, () => 0)
  await tick($)
}

async function drawClock(
  $: EngineInterface,
  e: { surface: string; props: { isWorking: boolean; hasSurvey: boolean } },
  els: Parameters<typeof bandLine>[0],
): Promise<RenderElement | null> {
  if (!isOn(ID) || isHidden(ID) || e.props.isWorking || e.props.hasSurvey) return null
  const last = await read($, LAST)
  if (!last) return null
  await read($, TICK) // subscribe to the ticker
  const now = await $.clock.now()
  const ttl = await read($, TTL)
  const left = last.at + ttl - now
  if (left > 0) {
    return bandLine(els, e.surface, {
      label: 'Cache',
      detail: `· ${mmss(left)}`,
      detailAccent: left <= 60_000,
      frac: left / ttl,
      hairlinePx: 48,
    })
  }
  const dismissed = await read($, DISMISSED)
  if (dismissed === last.at) return null
  const parts = [coldAgo(-left)]
  if (last.tokens > 0) parts.push(`${kTokens(last.tokens)} to re-read`)
  const buttons: { key: string; label: string; onPress: () => unknown }[] = []
  if (isOn('handoff')) buttons.push({ key: 'cacheclock-handoff', label: 'Hand off', onPress: () => startHandoff($) })
  buttons.push({ key: 'cacheclock-hide', label: 'Hide', onPress: () => update($, DISMISSED, () => last.at) })
  return bandLine(els, e.surface, { label: 'Cache', detail: `· ${parts.join(' · ')}`, buttons })
}

export function registerCacheclock(on: On) {
  // Every hook carries a matcher: the kit's modules share one `on`, where an event may be
  // hooked without one only once (register.tsx holds that for session.start).
  on('session.start', { cwd: /^/ }, async ($, e, next) => {
    const started = await next(e)
    try {
      const stored = await $.store.get(TTL_KEY)
      if (typeof stored === 'number' && stored > 0) await update($, TTL, () => stored)
    } catch {
      // the default lifetime stands
    }
    try {
      await $.command.register({
        name: 'cacheclock',
        description: 'Show or hide the cache countdown. `/cacheclock ttl 1h` sets the cache lifetime.',
        argumentHint: '[ttl 5m|1h]',
      }).catch(() => undefined) // another plugin may own the name already: never take the session down
    } catch {
      // registration refused
    }
    startTicker($)
    return started
  })

  // A resumed chat: the engine says how long ago its last response was.
  on('classic.SessionStart', { source: ['resume', 'fork'] }, async ($, e, next) => {
    const done = await next(e)
    if ((e.source === 'resume' || e.source === 'fork') && typeof e.seconds_since_last_response === 'number') {
      const now = await $.clock.now()
      await recordResponse($, now - e.seconds_since_last_response * 1000, e.context_tokens ?? 0)
    }
    return done
  })

  // The only place the engine names the cache lifetime.
  on('classic.PostModelSwitch', { to_model: /^/ }, async ($, e, next) => {
    const done = await next(e)
    await learnTtl($, e.cache_ttl)
    return done
  })

  on('turn.complete', { turnId: /^/ }, async ($, e, next) => {
    const done = await next(e)
    if (e.agentId !== undefined || !e.usage) return done
    const usage = e.usage
    if (usage.cache_read_input_tokens + usage.cache_creation_input_tokens === 0) {
      // No prompt cache in use: there is no clock to show.
      await update($, LAST, () => null)
      return done
    }
    let tokens = 0
    try {
      tokens = (await $.session.usage()).context.tokens ?? 0
    } catch {
      tokens = 0
    }
    await recordResponse($, await $.clock.now(), tokens)
    return done
  })

  // /clear starts a new conversation with nothing cached.
  on('session.end', { reason: 'clear' }, async ($, e, next) => {
    const done = await next(e)
    if (e.reason === 'clear') await update($, LAST, () => null)
    return done
  })

  on('command.run', { command: 'cacheclock' }, async ($, e) => {
    if (!isOn(ID)) return { text: OFF_LINE }
    const args = (e.args ?? '').trim()
    const ttlArg = /^ttl\b\s*(.*)$/i.exec(args)
    if (ttlArg) {
      const ms = parseTtl(ttlArg[1] ?? '')
      if (ms === undefined) return { text: 'Use /cacheclock ttl 5m or /cacheclock ttl 1h.' }
      await update($, TTL, () => ms)
      await $.store.set(TTL_KEY, ms).catch(() => undefined)
      return { text: `Cache lifetime set to ${ms >= 3_600_000 ? `${ms / 3_600_000} h` : `${ms / 60_000} min`}.` }
    }
    const hidden = await flip($, ID, 'hidden')
    if (!hidden) await tick($)
    return { text: hidden ? 'Cache Clock hidden.' : 'Cache Clock shown.' }
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.plugin !== $.plugin.name) return next(e)
    const els = $.ui.resolve(e) as Parameters<typeof bandLine>[0]
    const mine = await drawClock($, e, els)
    return stackBand(els, mine, next(e))
  })
}
