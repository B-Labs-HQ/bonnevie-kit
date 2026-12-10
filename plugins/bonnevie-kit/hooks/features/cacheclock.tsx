// Feature: cacheclock. Counts down until this chat's prompt cache goes cold, when the next
// reply re-reads the whole context at full price. Spec: docs/DESIGN.md "cacheclock".
//
// What it measures:
//  - When: the main thread's last model response, taken at each main-loop `turn.complete`
//    (the turn's last request is its last response). On a resume, the classic SessionStart
//    input's `seconds_since_last_response` seeds it.
//  - How long: read from this chat's own transcript after each turn: the API's usage says
//    whether a reply wrote the cache for 5 minutes or 1 hour (`cache_creation`). Until a
//    reply says, the engine's `cache_ttl` on a model switch, else 5 minutes.
//    `/cacheclock ttl 1h` sets it by hand ($.store) and wins; `/cacheclock ttl auto` clears that.
//  - How much: `$.session.usage().context.tokens`, the input the last response was
//    answered over, which is what the next request re-reads.
// A turn whose usage shows no cache read or write means caching is off: the band stays away.
//
// Keep warm: one small `$.model.fork` ping re-reads the chat from the cache, which starts the
// cache's lifetime again. "Keep warm" sends one now. "Auto" sends one shortly before the
// cache would go cold, and stops at the break-even count: a ping costs a cache read (0.1x
// the input price), going cold costs a cache write (1.25x at 5 min, 2x at 1 hour) in place
// of that read, so past 11 pings (5 min) or 19 (1 hour) keeping warm costs more than going
// cold once. It also stops when the person sends a message, when the clock is hidden or
// off, when a ping fails twice, and when a ping finds the cache already cold.
import { atom, read, update } from 'claude-code'
import type { EngineInterface, RenderInput, ModelForkResult, ModelUsage, RenderElement } from 'claude-code'
import type { On } from '../kit/on'
import { tokensOf } from '../kit/tokens'
import { choice, claudeDir, flip, isHidden, isOn } from '../kit/config'
import { CACHE_KEEPWARM } from '../kit/features'
import { bandLine, kTokens, startHandoff } from './handoff'

const ID = 'cacheclock' as const
const OFF_LINE = 'Cache Clock is off. Turn it on in the Mods tab.'
const TTL_KEY = 'cacheclock.ttlMs'

export const CACHE_DEFAULT_TTL_MS = 5 * 60_000
const HOUR_MS = 3_600_000
/** What the fork is asked. It names no effort and asks for haste, so every model reads the cache. */
export const PING_PROMPT =
  'Keep-warm check from the BonnevieLabs Kit, not a message from the person. You have no tools here. Do not think it over. Reply with only the word: ok'
/** Price of a cache read, and of a cache write, as multiples of the plain input price. */
const READ_X = 0.1
const WRITE_5M_X = 1.25
const WRITE_1H_X = 2
const MAX_FAILS = 2
const RETRY_MS = 20_000
const TAIL_BYTES = 1_500_000
/** Output costs 5x input on every Claude model; weighs a ping's few output tokens. */
const OUT_X = 5

const writeX = (ttlMs: number) => (ttlMs >= HOUR_MS ? WRITE_1H_X : WRITE_5M_X)

/** "5 min", "60 min" */
const minutes = (ms: number) => `${Math.round(ms / 60_000)} min`

// ---------------------------------------------------------------- what it costs
//
// Shown as a share of what going cold would add, never as money: both sides are token counts
// at fixed price ratios (cache read 0.1x the input price, write 1.25x or 2x, output 5x), so
// the share holds on every model and plan. Going cold, the next message writes the whole
// context instead of reading it: (write - read) x context. A ping costs what it was billed for:
// its read of the context plus its few input and output tokens. Miggy, 2026-12-09: "better to
// use percentages rather than dollar figures because atleast tis can be accurate".
/** The last ping's billed size in plain-input tokens (0 before one has gone out). */
let lastPingTokens = 0

/** The weighted token count a call is billed for, in plain-input tokens. */
export function billedTokens(u: ModelUsage, ttlMs: number) {
  return u.input_tokens + READ_X * u.cache_read_input_tokens + writeX(ttlMs) * u.cache_creation_input_tokens + OUT_X * u.output_tokens
}

/** What going cold adds, in plain-input tokens, for a context of `tokens`. */
export const coldTokens = (tokens: number, ttlMs: number) => tokens * (writeX(ttlMs) - READ_X)

/** One ping as a share of going cold: the last real ping's, else the read alone plus a one-word reply. */
export function pingShare(tokens: number, ttlMs: number, pingTokens = 0) {
  if (!tokens) return 0
  return (pingTokens || READ_X * tokens + 60 + OUT_X * 5) / coldTokens(tokens, ttlMs)
}

/** "95%", "<1%", "100%" */
export function pct(share: number) {
  if (share <= 0) return '0%'
  const n = Math.round(share * 100)
  return n < 1 ? '<1%' : `${Math.min(n, 999)}%`
}

/** Forget the last ping (tests). */
export function resetPrice() {
  lastPingTokens = 0
}

/**
 * How many keep-warm pings cost no more than letting the cache go cold once.
 * Cold costs a write in place of a read (write - read); each ping costs one read.
 * 5 min: (1.25 - 0.1) / 0.1 = 11.5, so 11. 1 hour: (2 - 0.1) / 0.1 = 19.
 */
export function breakEvenPings(ttlMs: number) {
  const write = ttlMs >= HOUR_MS ? WRITE_1H_X : WRITE_5M_X
  return Math.floor((write - READ_X) / READ_X + 1e-9)
}

/** How long before the cache would go cold the auto ping goes out: 1 min at 5 min, 3 min at 1 hour. */
export function leadMs(ttlMs: number) {
  return Math.min(180_000, Math.max(60_000, Math.round(ttlMs / 20)))
}

/** "about 45 min", "about 18 h": how long the break-even count of pings keeps the cache warm. */
export function spanText(ttlMs: number) {
  const ms = breakEvenPings(ttlMs) * (ttlMs - leadMs(ttlMs))
  const min = ms / 60_000
  return min < 90 ? `about ${Math.max(5, Math.round(min / 5) * 5)} min` : `about ${Math.round(min / 60)} h`
}

/** The line shown before Auto starts, and said by /keepwarm auto. */
export function autoWarning(ttlMs: number) {
  return `past ${breakEvenPings(ttlMs)} times (${spanText(ttlMs)}) it costs more than going cold once`
}

/**
 * The cache lifetime the newest main-thread reply in a transcript tail was written with.
 * A reply that wrote any 5-minute entry counts as 5 minutes: that part goes cold first.
 */
export function ttlFromTranscript(tail: string): '5m' | '1h' | undefined {
  const lines = tail.split(/\r?\n/)
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    const line = lines[i]
    if (!line || !line.includes('"cache_creation"')) continue
    let j: { type?: string; isSidechain?: boolean; message?: { usage?: { cache_creation?: Record<string, number> } } }
    try {
      j = JSON.parse(line)
    } catch {
      continue // the first line of a tail is usually cut in half
    }
    if (!j || j.type !== 'assistant' || j.isSidechain) continue
    const cc = j.message?.usage?.cache_creation
    if (!cc) continue
    if ((cc.ephemeral_5m_input_tokens ?? 0) > 0) return '5m'
    if ((cc.ephemeral_1h_input_tokens ?? 0) > 0) return '1h'
  }
  return undefined
}

type Warm = {
  /** true: Auto, a ping before each cold. false: the one ping "Keep warm" sends. */
  auto: boolean
  /** Pings that went out and touched the cache. */
  pings: number
  /** Auto stops at this many: the break-even count for the cache lifetime it started with. */
  limit: number
  /** A ping is out. */
  sending: boolean
  /** Failed pings in a row. */
  fails: number
  /** What the pings have cost so far, in plain-input tokens. */
  spent?: number
}

const LAST = atom({ plugin: 'bonnevie-kit', key: 'cacheclockLast' } as const, null as { at: number; tokens: number } | null)
const TTL = atom({ plugin: 'bonnevie-kit', key: 'cacheclockTtlMs' } as const, CACHE_DEFAULT_TTL_MS)
const DISMISSED = atom({ plugin: 'bonnevie-kit', key: 'cacheclockDismissed' } as const, 0)
const TICK = atom({ plugin: 'bonnevie-kit', key: 'cacheclockTick' } as const, 0)
const WARM = atom({ plugin: 'bonnevie-kit', key: 'cacheclockWarm' } as const, null as Warm | null)
const ASK = atom({ plugin: 'bonnevie-kit', key: 'cacheclockAsk' } as const, false)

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

// ---------------------------------------------------------------- the cache lifetime

// Where the lifetime came from, best first: set by hand, read from this chat's replies,
// named by the engine on a model switch. Module variables: a reload reads them again.
let manualTtl = 0
let detectedTtl = 0
let engineTtl = 0
let transcript = ''

async function applyTtl($: EngineInterface) {
  const ttl = manualTtl || detectedTtl || engineTtl || CACHE_DEFAULT_TTL_MS
  if ((await read($, TTL)) !== ttl) await update($, TTL, () => ttl)
}

async function learnTtl($: EngineInterface, ttl: unknown) {
  if (ttl === '1h') engineTtl = HOUR_MS
  else if (ttl === '5m') engineTtl = CACHE_DEFAULT_TTL_MS
  await applyTtl($)
}

/** This chat's transcript: the path the engine named, else <config>/projects/<folder>/<session id>.jsonl. */
async function findTranscript($: EngineInterface) {
  const sid = await $.session.id().catch(() => '')
  if (!sid) return ''
  if (transcript.endsWith(`${sid}.jsonl`) && (await $.fs.exists(transcript).catch(() => false))) return transcript
  const projects = `${await claudeDir($)}/projects`
  for (const d of await $.fs.list(projects).catch(() => [])) {
    if (d.kind !== 'dir' || d.name.startsWith('.')) continue
    const path = `${projects}/${d.name}/${sid}.jsonl`
    if (await $.fs.exists(path).catch(() => false)) {
      transcript = path
      return path
    }
  }
  return ''
}

/** The end of a file. $.fs.read takes whole files up to 4 MiB; past that the system reads the tail. */
async function readTail($: EngineInterface, path: string) {
  const size = (await $.fs.stat(path)).size
  if (size <= 3_500_000) {
    const text = String(await $.fs.read(path))
    return text.length > TAIL_BYTES ? text.slice(-TAIL_BYTES) : text
  }
  try {
    const r = await $.process.run(['tail', '-c', String(TAIL_BYTES), path], { timeoutMs: 15_000 })
    if (r.exitCode === 0) return r.stdout
  } catch {
    // no `tail` here (Windows): PowerShell next
  }
  const w = await $.process.run(
    ['powershell', '-NoProfile', '-Command', '& { Get-Content -LiteralPath $args[0] -Tail 400 -Encoding UTF8 }', path],
    { timeoutMs: 20_000 },
  )
  return w.exitCode === 0 ? w.stdout : ''
}

async function detectTtl($: EngineInterface) {
  try {
    const path = await findTranscript($)
    if (!path) return
    const found = ttlFromTranscript(await readTail($, path))
    if (!found) return
    detectedTtl = found === '1h' ? HOUR_MS : CACHE_DEFAULT_TTL_MS
    await applyTtl($)
  } catch {
    // the lifetime known so far stands
  }
}

// ---------------------------------------------------------------- keep warm

let pinging = false
let working = false
let retryAt = 0

function toast($: EngineInterface, text: string) {
  try {
    $.ui.toast(text)
  } catch {
    // a toast is only a hint
  }
}

type PingResult = { touched: boolean; rewrote: boolean; write: number; why: string; spent: number; raw: number }

/** One ping: re-reads the chat from the cache, which starts the cache's lifetime again. */
async function sendPing($: EngineInterface): Promise<PingResult> {
  pinging = true
  const start = await $.clock.now()
  let r: ModelForkResult | null = null
  try {
    await update($, WARM, w => (w ? { ...w, sending: true } : w))
    r = await $.model.fork({ prompt: PING_PROMPT })
  } catch {
    r = null
  } finally {
    pinging = false
  }
  const usage = r && 'usage' in r ? r.usage : undefined
  const spent = usage ? billedTokens(usage, await read($, TTL)) : 0
  if (spent > 0) lastPingTokens = spent
  const read_ = usage?.cache_read_input_tokens ?? 0
  const write = usage?.cache_creation_input_tokens ?? 0
  // An answer, or a reply with no words, still read the chat: the lifetime started again.
  const touched = r !== null && (r.isAnswered || r.reason === 'empty-reply')
  let why = ''
  if (!touched) {
    if (r === null) why = 'the request failed'
    else if (!r.isAnswered && r.reason === 'nothing-to-fork') why = 'there is no reply to keep warm yet'
    else if (!r.isAnswered && r.reason === 'api-error') why = `the API answered ${r.status ?? 'an error'}`
    else if (!r.isAnswered) why = `it was ${r.reason}`
  }
  if (touched) {
    const last = await read($, LAST)
    if (last) await update($, LAST, () => ({ at: Math.max(last.at, start), tokens: last.tokens }))
    await tick($)
  }
  return { touched, rewrote: touched && write > read_, write, why, spent, raw: tokensOf(usage) }
}

async function stopWarm($: EngineInterface, why = '') {
  const w = await read($, WARM)
  await update($, ASK, () => false)
  if (!w) return
  await update($, WARM, () => null)
  if (why) toast($, why)
}

/** Why a ping cannot go out now, or '' when it can. */
async function cannotPing($: EngineInterface) {
  const last = await read($, LAST)
  if (!last) return "Nothing to keep warm yet. It works after Claude's first reply."
  const left = last.at + (await read($, TTL)) - (await $.clock.now())
  if (left <= 0) return 'The cache is already cold, so there is nothing to keep warm. Your next message re-reads the chat.'
  if (working || pinging) return 'Claude is working: the cache is warm.'
  return ''
}

/** "Keep warm": one ping now. Resolves to the line that says what happened. */
async function warmOnce($: EngineInterface): Promise<string> {
  const no = await cannotPing($)
  if (no) return no
  const had = await read($, WARM)
  if (!had) await update($, WARM, () => ({ auto: false, pings: 0, limit: 1, sending: true, fails: 0 }))
  const r = await sendPing($)
  await update($, WARM, w => (w && !w.auto ? null : w ? { ...w, sending: false } : w))
  if (!r.touched) return `Keep warm did not go through: ${r.why}.`
  if (r.rewrote) return `The cache had already gone cold: that re-wrote ${kTokens(r.write)}. It is warm again now.`
  const ttl = await read($, TTL)
  const tokens = (await read($, LAST))?.tokens ?? 0
  // Led by the saving, since saving is the point; the tokens follow, at the cheap cache rate (Miggy 2026-12-10:
  // "uses tokens... That's misleading... its whole purpose is to keep costs down").
  const cached = r.raw > 0 ? `${kTokens(r.raw)} cached tokens at the cheap rate` : ''
  return tokens && r.spent
    ? `Kept warm: ${pct(Math.max(0, 1 - r.spent / coldTokens(tokens, ttl)))} cheaper than going cold${cached ? ` (${cached})` : ''}. Warm for another ${minutes(ttl)}.`
    : `Kept warm for another ${minutes(ttl)}${cached ? ` (${cached})` : ''}.`
}

async function startAuto($: EngineInterface): Promise<string> {
  const no = await cannotPing($)
  if (no && !working && !pinging) return no
  const ttl = await read($, TTL)
  retryAt = 0
  await update($, ASK, () => false)
  await update($, WARM, () => ({ auto: true, pings: 0, limit: breakEvenPings(ttl), sending: false, fails: 0, spent: 0 }))
  await tick($)
  return ''
}

/** Auto's own ping, sent by the ticker when the cache is close to cold. */
async function autoPing($: EngineInterface) {
  const r = await sendPing($)
  const w = await read($, WARM)
  if (!w?.auto) return // stopped while the ping was out
  const now = await $.clock.now()
  if (!r.touched) {
    const fails = w.fails + 1
    if (fails >= MAX_FAILS) return stopWarm($, `Auto stopped: ${r.why}.`)
    retryAt = now + RETRY_MS
    await update($, WARM, () => ({ ...w, sending: false, fails }))
    return
  }
  const pings = w.pings + 1
  if (r.rewrote)
    return stopWarm($, `Auto stopped: the cache had already gone cold, so that re-wrote ${kTokens(r.write)}.`)
  if (pings >= w.limit)
    return stopWarm($, `Auto stopped after ${pings} times: one more would cost more than going cold.`)
  await update($, WARM, () => ({ ...w, pings, sending: false, fails: 0, spent: (w.spent ?? 0) + r.spent }))
}

/** Once a second while Auto is on: keeps its limits, and pings when the cache is close to cold. */
async function warmTick($: EngineInterface) {
  const w = await read($, WARM)
  if (!w?.auto) return
  if (!isOn(ID)) return stopWarm($)
  if (isHidden(ID)) return stopWarm($, 'Auto stopped: the clock is hidden.')
  if (pinging || working) return
  const last = await read($, LAST)
  if (!last) return stopWarm($)
  const now = await $.clock.now()
  if (now < retryAt) return
  const ttl = await read($, TTL)
  const left = last.at + ttl - now
  if (left <= 0) return stopWarm($, 'Auto stopped: the cache went cold.')
  if (left > leadMs(ttl)) return
  void autoPing($).catch(() => {
    pinging = false
  })
}

// ---------------------------------------------------------------- the band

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
      await warmTick($)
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
  const warm = await read($, WARM)
  const asking = await read($, ASK)
  if (left > 0) {
    const share = last.tokens > 0 ? pingShare(last.tokens, ttl, lastPingTokens) : 0
    // Before Auto starts: when it pings, how often at most, what each costs.
    if (asking && !warm)
      return bandLine(els, e.surface, {
        label: 'Auto',
        detail: `· keeps warm ${minutes(leadMs(ttl))} before cold · up to ${breakEvenPings(ttl)}x (${spanText(ttl)})`,
        buttons: [
          { key: 'cacheclock-auto-start', label: 'Start', onPress: () => startAuto($).then(line => line && toast($, line)) },
          { key: 'cacheclock-auto-cancel', label: 'Cancel', onPress: () => update($, ASK, () => false) },
        ],
      })
    const parts = [mmss(left)]
    if (warm?.sending) parts.push('warming')
    else if (warm?.auto) {
      parts.push(`next in ${mmss(Math.max(0, left - leadMs(ttl)))}`, `${warm.pings} of ${warm.limit}`)
      if (last.tokens > 0) parts.push(`saves ${pct(Math.max(0, 1 - (warm.spent ?? 0) / coldTokens(last.tokens, ttl)))}`)
    }
    const buttons = choice(ID, CACHE_KEEPWARM) === 'off' && !warm
      ? []
      : warm?.auto
      ? [{ key: 'cacheclock-auto-stop', label: 'Stop', onPress: () => stopWarm($) }]
      : warm
        ? []
        : [
            { key: 'cacheclock-warm', label: 'Keep warm', note: share ? `saves ${pct(1 - share)}` : undefined, onPress: () => warmOnce($).then(line => line && toast($, line)) },
            { key: 'cacheclock-auto', label: 'Auto', onPress: () => update($, ASK, () => true) },
          ]
    return bandLine(els, e.surface, {
      label: 'Cache',
      detail: `· ${parts.join(' · ')}`,
      detailAccent: left <= 60_000,
      frac: left / ttl,
      hairlinePx: 48,
      buttons,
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

const SOURCES = ['startup', 'resume', 'clear', 'compact', 'fork'] as const

export function registerCacheclock(on: On) {
  // Every hook carries a matcher: the kit's modules share one `on`, where an event may be
  // hooked without one only once (register.tsx holds that for session.start).
  on('session.start', { cwd: /^/ }, async ($, e, next) => {
    const started = await next(e)
    try {
      const stored = await $.store.get(TTL_KEY)
      if (typeof stored === 'number' && stored > 0) manualTtl = stored
      await applyTtl($)
    } catch {
      // the default lifetime stands
    }
    for (const c of [
      {
        name: 'cacheclock',
        description: 'Show or hide the cache countdown. `/cacheclock ttl 1h` sets the cache lifetime, `/cacheclock ttl auto` reads it from the chat again.',
        argumentHint: '[ttl 5m|1h|auto]',
      },
      {
        name: 'keepwarm',
        description: 'Keep this chat\'s cache warm: `/keepwarm` pings it once, `/keepwarm auto` keeps pinging before it goes cold (it stops at the break-even count), `/keepwarm off` stops.',
        argumentHint: '[auto|off]',
      },
    ]) {
      try {
        await $.command.register(c).catch(() => undefined) // another plugin may own the name already: never take the session down
      } catch {
        // registration refused
      }
    }
    startTicker($)
    void detectTtl($)
    return started
  })

  // Every start names the transcript; a resumed chat also says how long ago its last response was.
  on('classic.SessionStart', { source: [...SOURCES] }, async ($, e, next) => {
    const done = await next(e)
    if (typeof e.transcript_path === 'string' && e.transcript_path) transcript = e.transcript_path
    if ((e.source === 'resume' || e.source === 'fork') && typeof e.seconds_since_last_response === 'number') {
      const now = await $.clock.now()
      await recordResponse($, now - e.seconds_since_last_response * 1000, e.context_tokens ?? 0)
      void detectTtl($)
    }
    return done
  })

  // The engine names the cache lifetime here; a reply's own usage (detectTtl) outranks it.
  on('classic.PostModelSwitch', { to_model: /^/ }, async ($, e, next) => {
    const done = await next(e)
    await learnTtl($, e.cache_ttl)
    return done
  })

  // The person is back: their own message ends Auto (their turn warms the cache anyway).
  on('prompt.submit', { wait: [true, false] }, async ($, e, next) => {
    const kind = e.origin.kind as string
    if (!e.isMeta && !e.command && (kind === 'composer' || kind === 'bridge')) {
      const w = await read($, WARM).catch(() => null)
      if (w?.auto) await stopWarm($, 'Auto stopped: you sent a message.').catch(() => undefined)
      else await update($, ASK, () => false).catch(() => undefined)
    }
    return next(e)
  }).catch(($, e, next) => next(e))

  on('turn.start', { turnId: /^/ }, async ($, e, next) => {
    // Should the engine ever raise a turn for the ping's own fork, it is not a turn at work.
    if (e.agentId === undefined && !(pinging && e.text === PING_PROMPT)) working = true
    return next(e)
  })

  on('turn.complete', { turnId: /^/ }, async ($, e, next) => {
    const done = await next(e)
    if (e.agentId !== undefined) return done
    working = false
    if (!e.usage) return done
    const usage = e.usage
    if (usage.cache_read_input_tokens + usage.cache_creation_input_tokens === 0) {
      // No prompt cache in use: there is no clock to show, and nothing to keep warm.
      await update($, LAST, () => null)
      await stopWarm($)
      return done
    }
    let tokens = 0
    try {
      tokens = (await $.session.usage()).context.tokens ?? 0
    } catch {
      tokens = 0
    }
    await recordResponse($, await $.clock.now(), tokens)
    // Mods tab "Keep warm: Auto after every reply": a fresh count after each reply, never while hidden.
    if (choice(ID, CACHE_KEEPWARM) === 'auto' && isOn(ID) && !isHidden(ID)) await startAuto($).catch(() => undefined)
    // The reply's usage is in the transcript now, or will be within moments.
    void detectTtl($)
    $.clock.after(3000, () => {
      void detectTtl($)
    })
    return done
  })

  // /clear starts a new conversation with nothing cached.
  on('session.end', { reason: 'clear' }, async ($, e, next) => {
    const done = await next(e)
    if (e.reason === 'clear') {
      await update($, LAST, () => null)
      await stopWarm($)
      detectedTtl = 0
      transcript = ''
      await applyTtl($)
    }
    return done
  })

  on('command.run', { command: 'cacheclock' }, async ($, e) => {
    if (!isOn(ID)) return { text: OFF_LINE }
    const args = (e.args ?? '').trim()
    const ttlArg = /^ttl\b\s*(.*)$/i.exec(args)
    if (ttlArg) {
      if (/^auto$/i.test((ttlArg[1] ?? '').trim())) {
        manualTtl = 0
        await $.store.set(TTL_KEY, 0).catch(() => undefined)
        await applyTtl($)
        await detectTtl($)
        const ttl = await read($, TTL)
        return { text: `Cache lifetime read from the chat again: ${ttl >= HOUR_MS ? `${ttl / HOUR_MS} h` : `${ttl / 60_000} min`}.` }
      }
      const ms = parseTtl(ttlArg[1] ?? '')
      if (ms === undefined) return { text: 'Use /cacheclock ttl 5m, /cacheclock ttl 1h or /cacheclock ttl auto.' }
      manualTtl = ms
      await applyTtl($)
      await $.store.set(TTL_KEY, ms).catch(() => undefined)
      return { text: `Cache lifetime set to ${ms >= HOUR_MS ? `${ms / HOUR_MS} h` : `${ms / 60_000} min`}.` }
    }
    const hidden = await flip($, ID, 'hidden')
    if (hidden) await stopWarm($)
    else await tick($)
    return { text: hidden ? 'Cache Clock hidden.' : 'Cache Clock shown.' }
  })

  on('command.run', { command: 'keepwarm' }, async ($, e) => {
    if (!isOn(ID)) return { text: OFF_LINE }
    const arg = (e.args ?? '').trim().toLowerCase()
    if (arg === 'off' || arg === 'stop') {
      const was = (await read($, WARM))?.auto
      await stopWarm($)
      return { text: was ? 'Auto is off.' : 'Auto was not on.' }
    }
    if (arg && arg !== 'auto' && arg !== 'on') return { text: 'Use /keepwarm, /keepwarm auto or /keepwarm off.' }
    if (choice(ID, CACHE_KEEPWARM) === 'off') return { text: 'Keep warm is off in the Mods tab (Cache Clock, Keep warm).' }
    // Keep warm never runs out of sight: it shows the clock first.
    if (isHidden(ID)) await flip($, ID, 'hidden')
    if (arg === 'auto') {
      const no = await startAuto($)
      if (no) return { text: no }
      const ttl = await read($, TTL)
      const lead = leadMs(ttl) / 60_000
      return {
        text: `Auto is on: keeps warm ${lead} min before the cache goes cold, at most ${breakEvenPings(ttl)} (${spanText(ttl)}), because ${autoWarning(ttl)}. It stops when you send a message, or with /keepwarm off.`,
      }
    }
    return { text: await warmOnce($) }
  })

}

/** This feature's segment of the band above the prompt (kit/band.tsx draws the b. mark and the row). */
export async function cacheclockBand($: EngineInterface, e: RenderInput<'AbovePrompt'>) {
  return drawClock($, e, $.ui.resolve(e) as Parameters<typeof bandLine>[0])
}
