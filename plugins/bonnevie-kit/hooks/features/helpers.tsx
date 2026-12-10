// Feature: helpers. One pixel-art office (desktop) where each subagent works at its own desk,
// and beneath it a plain line per subagent: what it is on, what it is doing now, a loading
// bar, its time and (estimated) cost. "Design your office" (Mods) opens a chat that restyles
// the room through the person's own office.json. Spec: docs/DESIGN.md ("helpers"), 0010.
import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'
import type { On } from '../kit/on'
import { claudeDir, isHidden, isManual, isOn } from '../kit/config'
import { ACTIVITY_WORDS, CREW, DEFAULT_OFFICE, activityOf, castOf, officeConfig, officeRoom, seatsOf } from '../kit/office'
import type { Figure, OfficeConfig, RoomHelper } from '../kit/office'
import { CHARACTERS, CHARACTER_NAMES } from '../kit/officeArt'
import { newChatLink, openAppLink } from './handoff'
import { OFFICE_GUIDE, OFFICE_PROMPT } from '../kit/officeGuide'
import { ACCENT_DRAWN } from '../kit/brand'
import { ICON, accent, card, emptyLine, fmtCost, fmtTime, fmtTokens, ink, mayAutoOpen, muted, openHub } from '../kit/ui'
import type { TabCtx } from '../kit/ui'

const ID = 'helpers' as const

/** stopped: the chat closed or restarted while it ran, so how it ended is unknown. */
export type HelperStatus = 'running' | 'done' | 'failed' | 'stopped'
export type Helper = {
  id: string
  description: string
  type: string
  model: string
  status: HelperStatus
  startedAt: number
  durationMs: number
  tokens: number
  costUsd: number
  steps: string[]
  stepCount: number
}

export const helpersList = atom({ plugin: 'bonnevie-kit', key: 'helpersList' } as const, [] as Helper[], { shape: 'helpers-1' })
const helpersNow = atom({ plugin: 'bonnevie-kit', key: 'helpersNow' } as const, 0)

/** Cards kept per chat; the oldest finished ones go first. */
const KEEP = 40
/** How often live cards redraw their clock. */
const TICK_MS = 1000
/** How often the room is redrawn when everyone has finished. */
const IDLE_TICK_MS = 30_000

// ---- plain words for a step -------------------------------------------------------

const base = (p: unknown) => {
  const s = String(p ?? '')
  return s.split(/[\\/]/).filter(Boolean).pop() ?? s
}
const clip = (s: unknown, n = 48) => {
  const t = String(s ?? '').replace(/\s+/g, ' ').trim()
  return t.length > n ? `${t.slice(0, n - 1)}…` : t
}

/** One tool call in a few plain words: "Read config.ts", "Ran npm test". */
export function stepWords(tool: string, a: Record<string, unknown>): string {
  switch (tool) {
    case 'Read':
      return `Read ${base(a.file_path)}`
    case 'Edit':
    case 'MultiEdit':
    case 'NotebookEdit':
      return `Edited ${base(a.file_path ?? a.notebook_path)}`
    case 'Write':
      return `Wrote ${base(a.file_path)}`
    case 'Bash':
      return `Ran ${clip(a.description || a.command, 40)}`
    case 'Grep':
      return `Searched for ${clip(a.pattern, 32)}`
    case 'Glob':
      return `Listed ${clip(a.pattern, 32)}`
    case 'WebFetch': {
      const m = /^https?:\/\/([^/]+)/.exec(String(a.url ?? ''))
      return `Fetched ${m?.[1] ?? 'a page'}`
    }
    case 'WebSearch':
      return `Searched the web for ${clip(a.query, 32)}`
    case 'Agent':
      return `Started a helper: ${clip(a.description, 32)}`
    case 'TodoWrite':
      return 'Updated its to-do list'
    default: {
      const m = /^mcp__[^_].*?__(.+)$/.exec(tool)
      return `Used ${(m?.[1] ?? tool).replace(/_/g, ' ')}`
    }
  }
}

// ---- cost estimate ----------------------------------------------------------------

type Usage = { input_tokens?: number | null; output_tokens?: number | null; cache_read_input_tokens?: number | null; cache_creation_input_tokens?: number | null }

/** Dollars per million tokens (input, output) by model family; an estimate, list prices. */
function price(model: string): [number, number] {
  const m = model.toLowerCase()
  if (m.includes('haiku')) return [1, 5]
  if (m.includes('opus')) return [5, 25]
  return [3, 15]
}

export function costOf(model: string, u: Usage | undefined): number {
  if (!u) return 0
  const [pin, pout] = price(model)
  const n = (v: number | null | undefined) => Number(v ?? 0) || 0
  const usd = (n(u.input_tokens) * pin + n(u.cache_creation_input_tokens) * pin * 1.25 + n(u.cache_read_input_tokens) * pin * 0.1 + n(u.output_tokens) * pout) / 1_000_000
  return usd
}

const tokensOf = (u: Usage | undefined) =>
  u ? Number(u.input_tokens ?? 0) + Number(u.output_tokens ?? 0) + Number(u.cache_read_input_tokens ?? 0) + Number(u.cache_creation_input_tokens ?? 0) : 0

/** "claude-opus-4-5-20251101" -> "Opus 4.5". */
export function modelName(id: string) {
  const m = /(opus|sonnet|haiku|fable)[-_ ]?(\d+)?(?:[-_.](\d+))?/i.exec(id)
  if (!m) return id
  const fam = m[1]!.charAt(0).toUpperCase() + m[1]!.slice(1).toLowerCase()
  const ver = m[2] ? (m[3] && m[3].length <= 2 ? `${m[2]}.${m[3]}` : m[2]) : ''
  return ver ? `${fam} ${ver}` : fam
}

// ---- state changes ----------------------------------------------------------------

async function change($: EngineInterface, id: string, fn: (hp: Helper) => Helper) {
  await update($, helpersList, list => list.map(hp => (hp.id === id ? fn(hp) : hp)))
}

async function addCard($: EngineInterface, hp: Helper) {
  await update($, helpersList, list => {
    const rest = list.filter(x => x.id !== hp.id)
    const next = [...rest, hp]
    // Keep the newest; drop finished ones first.
    while (next.length > KEEP) {
      const i = next.findIndex(x => x.status !== 'running')
      next.splice(i >= 0 ? i : 0, 1)
    }
    return next
  })
}

// ---- the Helpers tab --------------------------------------------------------------

/** The person's office design, re-read at most every few seconds. A draft wins while it exists. */
let officeCache = { at: -1e15, cfg: DEFAULT_OFFICE, draft: false, raw: '' }
const OFFICE_READ_MS = 3000

export async function officeDir($: EngineInterface) {
  return `${await claudeDir($)}/mods/office`
}

async function readOffice($: EngineInterface) {
  const now = await $.clock.now().catch(() => 0)
  if (now - officeCache.at < OFFICE_READ_MS) return officeCache
  const dir = await officeDir($)
  const load = async (name: string) => {
    try {
      const p = `${dir}/${name}`
      return (await $.fs.exists(p)) ? String(await $.fs.read(p)) : ''
    } catch {
      return ''
    }
  }
  const draft = await load('office.draft.json')
  const raw = draft || (await load('office.json'))
  officeCache = { at: now, cfg: officeConfig(raw), draft: !!draft, raw }
  return officeCache
}

/** Forget the cached design (tests, and after Design your office writes its files). */
export function resetOfficeCache() {
  officeCache = { at: -1e15, cfg: DEFAULT_OFFICE, draft: false, raw: '' }
}

/** Who sits at each desk: working helpers first, then finished ones, newest first. */
export function deskOrder(list: readonly Helper[]) {
  return [...list.filter(hp => hp.status === 'running'), ...list.filter(hp => hp.status !== 'running').reverse()].slice(0, LIST_MAX)
}
/** How many helpers the list under the office shows (working first, then the latest done). */
const LIST_MAX = 10
/** The room's own width in the SVG: large, so the pane draws it at the full width of its slot. */
const ROOM_PX = 1600

/** Is the main chat working (the boss types) or waiting on its person (the boss sits back)? */
const bossBusy = atom({ plugin: 'bonnevie-kit', key: 'helpersBoss' } as const, false)

/**
 * The room's SVG, drawn fresh on every redraw. Its moves are CSS animations timed from the moment
 * it is drawn, and the plan is pure (positions follow from the clock), so a fresh picture always
 * shows everyone where they are now. (A cached picture went stale: whenever the pane reloaded it,
 * its animations restarted from when it was made, and people jumped back in time.)
 */
async function roomSource($: EngineInterface, list: readonly Helper[], crew: readonly number[], bossChar: number, office: { cfg: OfficeConfig; raw: string }) {
  const now = await $.clock.now()
  const busy = await read($, bossBusy)
  const helpers: RoomHelper[] = list.map(hp => ({
    id: hp.id,
    act: activityOf(hp.status, hp.steps[hp.steps.length - 1]),
    startedAt: hp.startedAt,
    ...(hp.status === 'running' ? {} : { endedAt: hp.startedAt + hp.durationMs }),
  }))
  const boss: Figure = { character: bossChar, act: busy ? 'typing' : 'thinking', at: 'boss' }
  return officeRoom(helpers, boss, now, ROOM_PX, office.cfg, crew)
}

/** A failed helper's mark: a small cross, in the grey of a done tick. */
/**
 * A working helper's loading bar, full width (no width: it fills the row): a faint track, a silver
 * fill that grows with its steps (no known end, so it never quite fills) and a soft glint running
 * along it so it reads as alive between steps. Still for reduced motion.
 */
function loadingBar(frac: number) {
  const w = Math.round(800 * Math.min(0.97, Math.max(0.04, frac)))
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="5" viewBox="0 0 800 5" preserveAspectRatio="none">` +
    `<style>.g{animation:m 1.6s linear infinite}@keyframes m{from{transform:translateX(-120px)}to{transform:translateX(${w}px)}}@media (prefers-reduced-motion:reduce){.g{animation:none;opacity:0}}</style>` +
    `<defs><linearGradient id="gl" x1="0" x2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".55"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient><clipPath id="cf"><rect width="${w}" height="5" rx="2.5"/></clipPath></defs>` +
    `<rect width="800" height="5" rx="2.5" fill="${ACCENT_DRAWN}" fill-opacity=".16"/>` +
    `<rect width="${w}" height="5" rx="2.5" fill="${ACCENT_DRAWN}"/>` +
    `<g clip-path="url(#cf)"><rect class="g" width="120" height="5" fill="url(#gl)"/></g></svg>`
  )
}

const FAILED_ICON = `<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 12 12"><path d="M3.6 3.6l4.8 4.8M8.4 3.6l-4.8 4.8" fill="none" stroke="#b0605a" stroke-width="1.4" stroke-linecap="round"/></svg>`

/**
 * One helper in the list, in the Tasks tab's style: a status mark (the spinning ring while it
 * works, a tick when done, a cross when it failed), who and what in one line with its time and
 * cost on the right, and, while it works, what it is doing right now beneath.
 */
function helperRow(ctx: TabCtx, hp: Helper, name: string, now: number) {
  const { Box, Text } = ctx.els
  const live = hp.status === 'running'
  const failed = hp.status === 'failed' || hp.status === 'stopped'
  const endWord = hp.status === 'stopped' ? 'Stopped' : 'Failed'
  const quiet = muted(ctx.isDesk)
  const last = hp.steps[hp.steps.length - 1]
  const act = activityOf(hp.status, last)
  const elapsed = live ? Math.max(0, now - hp.startedAt) : hp.durationMs
  const meta = [live ? `Running ${fmtTime(elapsed)}` : fmtTime(elapsed), hp.costUsd ? fmtCost(hp.costUsd) : ''].filter(Boolean).join(' · ')
  // Live progress has no known end: the bar fills as steps come, never quite full.
  const frac = 1 - 1 / (1 + hp.stepCount / 8)
  const what = hp.description || hp.type
  let mark: unknown = null
  if (ctx.isDesk && 'Svg' in ctx.els) {
    const { Svg } = ctx.els
    const src = live ? ICON.active : failed ? FAILED_ICON : ICON.done
    mark = <Svg source={src} alt={live ? 'working' : failed ? endWord.toLowerCase() : 'done'} width={12} height={12} />
  } else mark = <Text {...(live ? accent() : { dimColor: true })}>{live ? '◎' : failed ? '✕' : '✓'}</Text>
  return (
    <Box key={`helper-${hp.id}`} flexDirection="column" gap={0}>
      <Box flexDirection="row" alignItems="center" justifyContent="space-between" gap={1}>
        <Box flexDirection="row" alignItems="center" gap={1} flexShrink={1} flexGrow={1} minWidth={0}>
          {mark as never}
          <Text size="footnote" wrap="truncate-end" {...(live ? { ...accent(), weight: 'medium' as const } : quiet)}>
            {what}
          </Text>
        </Box>
        <Box flexShrink={0}>
          <Text size="caption" tabular {...quiet}>
            {meta}
          </Text>
        </Box>
      </Box>
      <Box flexDirection="row" gap={1} paddingLeft={ctx.isDesk ? 3 : 2} minWidth={0}>
        <Text size="caption" wrap="truncate-end" {...quiet}>
          {live ? `${name} · ${last ?? `${ACTIVITY_WORDS[act]}…`}` : `${name} · ${failed ? `${endWord} · ` : ''}${hp.stepCount} ${hp.stepCount === 1 ? 'step' : 'steps'}`}
        </Text>
      </Box>
      {live ? (
        ctx.isDesk && 'Svg' in ctx.els ? (
          <Box paddingLeft={3} marginTop={1}>
            <ctx.els.Svg source={loadingBar(frac)} alt={`${Math.round(frac * 100)}% of the way`} />
          </Box>
        ) : (
          <Box paddingLeft={2}>
            <Text {...accent()}>{'━'.repeat(Math.max(1, Math.round(frac * Math.max(8, ctx.columns - 8))))}</Text>
            <Text dimColor>{'─'.repeat(Math.max(0, Math.max(8, ctx.columns - 8) - Math.max(1, Math.round(frac * Math.max(8, ctx.columns - 8)))))}</Text>
          </Box>
        )
      ) : null}
    </Box>
  )
}

/** The hub's Helpers tab: the office across the pane (desktop), then the helpers in a glass card. */
export async function renderHelpersTab($: EngineInterface, ctx: TabCtx) {
  const { Box, Text } = ctx.els
  if (!isOn(ID)) return emptyLine(ctx, 'Helpers is off. Turn it on in the Mods tab.')
  const list = await read($, helpersList)
  // Always read the clock, so the idle half-minute tick redraws the lounge even before the first helper.
  const ticked = await read($, helpersNow)
  const now = list.length ? Math.max(ticked, ...list.map(hp => hp.startedAt)) : ticked
  const shown = deskOrder(list)
  const office = await readOffice($)
  const cast = castOf(office.cfg)
  // The boss is their own first character if they made one, else Nova (the last built-in); the crew of six are the
  // next six, one per seat, so a helper is named for the person at its seat (Miguel, Dress, Arby, Aura, Santino, Bob).
  const bossChar = office.cfg.characters.length ? 0 : cast.sheets.length - 1
  const crew = Array.from({ length: CREW }, (_, m) => (bossChar + 1 + m) % cast.sheets.length)
  const seat = seatsOf(list.map(hp => ({ id: hp.id, startedAt: hp.startedAt, ...(hp.status === 'running' ? {} : { endedAt: hp.startedAt + hp.durationMs }) })))
  const nameOf = (hp: Helper) => {
    const m = seat.get(hp.id)
    return m === undefined ? 'Helper' : (cast.names[crew[m]!] ?? 'Helper')
  }
  const quiet = muted(ctx.isDesk)
  const running = list.filter(hp => hp.status === 'running')

  let room = null
  if (ctx.isDesk && 'Svg' in ctx.els && !ctx.isWidget) {
    const { Svg } = ctx.els
    const source = await roomSource($, list, crew, bossChar, office)
    // No width: the room fills the pane's width and keeps its shape.
    room = <Svg key="office" source={source} alt={`The office: ${running.length} working, ${CREW - Math.min(CREW, running.length)} in the lounge`} />
  }
  const draftLine = office.draft ? (
    <Text size="caption" {...quiet}>
      Preview of your office draft
    </Text>
  ) : null

  if (list.length === 0) return <Box flexDirection="column" gap={1}>{room}{draftLine}{card(ctx, emptyLine(ctx, 'No helpers yet. The crew is in the lounge.'), 'helpers-card')}</Box>

  const cost = list.reduce((a, hp) => a + hp.costUsd, 0)
  const tokens = list.reduce((a, hp) => a + hp.tokens, 0)
  const time = list.reduce((a, hp) => a + (hp.status === 'running' ? Math.max(0, now - hp.startedAt) : hp.durationMs), 0)
  const stats = [cost ? fmtCost(cost) : '', tokens ? `${fmtTokens(tokens)} tokens` : '', fmtTime(time)].filter(Boolean).join(' · ')
  const header = (
    <Box flexDirection="row" alignItems="center" justifyContent="space-between" gap={1}>
      <Text size="footnote" weight="medium" wrap="truncate-end" {...ink(ctx.isDesk)}>
        Helpers
      </Text>
      <Text size="footnote" tabular {...quiet}>
        {running.length ? `${running.length} working · ` : ''}
        {list.length - running.length} done
      </Text>
    </Box>
  )
  const statLine = (
    <Text size="caption" tabular wrap="truncate-end" {...quiet}>
      {stats}
    </Text>
  )
  if (ctx.isWidget) return card(ctx, [header, statLine], 'helpers-card')
  return (
    <Box flexDirection="column" gap={1}>
      {room}
      {draftLine}
      {card(
        ctx,
        [
          header,
          statLine,
          <Box key="helpers-rows" flexDirection="column" gap={1} marginTop={ctx.isDesk ? 1 : 0}>
            {shown.map(hp => helperRow(ctx, hp, nameOf(hp), now))}
            {list.length > shown.length ? (
              <Text size="caption" {...quiet}>
                {list.length - shown.length} older not shown
              </Text>
            ) : null}
          </Box>,
        ],
        'helpers-card',
      )}
    </Box>
  )
}

// ---- Design your office ---------------------------------------------------------------

/**
 * Mods, Helpers: "Design your office". Writes the brief (GUIDE.md) and the built-in cast into
 * <config>/mods/office, then opens a new chat there that starts from the brief. Where no new
 * chat opens (the terminal), the prompt is copied and the folder named.
 */
export async function designOffice($: EngineInterface, surface?: string) {
  const dir = await officeDir($)
  try {
    await $.fs.write(`${dir}/GUIDE.md`, OFFICE_GUIDE)
    for (const [i, name] of CHARACTER_NAMES.entries()) await $.fs.write(`${dir}/cast/${name}.png.b64`, CHARACTERS[i]!)
  } catch {
    $.ui.toast(`Could not write ${dir}. Check that the folder can be written.`)
    return { opened: false }
  }
  resetOfficeCache()
  const prompt = OFFICE_PROMPT
  const opened = await openAppLink($, surface, newChatLink(prompt, dir))
  if (opened) $.ui.toast('A new chat is ready to design your office: press Return there.')
  else {
    const copied = await $.ui.copy({ text: prompt, surface: surface as never }).catch(() => ({ isCopied: false }))
    $.ui.toast(`Start a new chat in ${dir}${copied.isCopied ? ' and paste (the prompt is copied).' : `: ${prompt}`}`)
  }
  return { opened }
}

// ---- register ---------------------------------------------------------------------

export function registerHelpers(on: On) {
  // Which Agent call started which subagent, to close its card when the call ends.
  const byCall = new Map<string, string>()
  let openedThisTurn = false

  on('session.start', { cwd: /[\s\S]*/ }, async ($, e, next) => {
    const r = await next(e)
    // A helper still marked working from before this session started cannot still be running
    // (the chat closed or restarted under it): mark it stopped, or it would work forever.
    try {
      if (isOn(ID)) {
        const last = await read($, helpersNow)
        await update($, helpersList, list =>
          list.some(hp => hp.status === 'running')
            ? list.map(hp => (hp.status === 'running' ? { ...hp, status: 'stopped' as const, durationMs: Math.max(hp.durationMs, last > hp.startedAt ? last - hp.startedAt : 0) } : hp))
            : list,
        )
      }
    } catch {
      // Nothing stored yet.
    }
    try {
      // Live cards redraw their clock; nothing ticks while none runs.
      $.clock.every(TICK_MS, () => {
        void (async () => {
          if (!isOn(ID)) return
          const list = await read($, helpersList)
          // The crew lounges even with no helpers, so the room still redraws every half minute.
          const now = await $.clock.now()
          // Working helpers redraw their clock each second; with only the lounge left, the
          // room is redrawn every half minute so its people keep wandering.
          if (!list.some(hp => hp.status === 'running') && now - (await read($, helpersNow)) < IDLE_TICK_MS) return
          await update($, helpersNow, () => now)
        })().catch(() => undefined)
      })
    } catch {
      // No clock: cards show their time at each step.
    }
    return r
  })

  on('turn.start', { turnId: /.?/ }, async ($, e, next) => {
    if (e.agentId === undefined) {
      openedThisTurn = false
      await update($, bossBusy, () => true).catch(() => undefined)
    }
    return next(e)
  })

  on('agent.spawn', { subagentType: /.*/ }, async ($, e, next) => {
    const r = await next(e)
    if (!isOn(ID) || r.deny !== undefined || !r.agentId) return r
    const now = await $.clock.now()
    if (e.resume) {
      await change($, r.agentId, hp => ({ ...hp, status: 'running', startedAt: now - hp.durationMs }))
    } else {
      await addCard($, {
        id: r.agentId,
        description: e.description || e.subagentType,
        type: e.subagentType,
        model: r.model || e.model || '',
        status: 'running',
        startedAt: now,
        durationMs: 0,
        tokens: 0,
        costUsd: 0,
        steps: [],
        stepCount: 0,
      })
    }
    if (e.tool_use_id) byCall.set(e.tool_use_id, r.agentId)
    await update($, helpersNow, () => now)
    if (e.parentAgentId === undefined && !openedThisTurn && !isManual(ID) && !isHidden(ID) && (await mayAutoOpen($))) {
      openedThisTurn = true
      await openHub($, 'helpers').catch(() => undefined)
    }
    return r
  })

  // Steps and endings are recorded even while Helpers is off, so a helper that started before it was switched off
  // still finishes; only new helpers and drawing wait for the switch.
  on('tool.call', { tool: /.*/ }, async ($, e, next) => {
    // A subagent's own step.
    if (e.agentId !== undefined) {
      const words = stepWords(String(e.tool), e as unknown as Record<string, unknown>)
      const list = await read($, helpersList)
      if (list.some(hp => hp.id === e.agentId)) {
        const now = await $.clock.now()
        await change($, e.agentId, hp => ({ ...hp, steps: [...hp.steps, words].slice(-3), stepCount: hp.stepCount + 1 }))
        await update($, helpersNow, () => now)
      }
    }
    const ran = await next(e)
    // The Agent call that ran a subagent in the foreground has its totals.
    if (e.tool === 'Agent') {
      const res = (ran.result ?? {}) as {
        agentId?: string
        status?: string
        totalTokens?: number
        totalDurationMs?: number
        totalToolUseCount?: number
        resolvedModel?: string
        usage?: Usage
      }
      const id = res.agentId ?? byCall.get(e.tool_use_id)
      if (id) {
        if (ran.deny !== undefined || ran.isError === true) {
          const now = await $.clock.now()
          await change($, id, hp => (hp.status === 'running' ? { ...hp, status: 'failed', durationMs: Math.max(0, now - hp.startedAt) } : hp))
        } else if (res.status === 'completed') {
          await change($, id, hp => {
            const model = res.resolvedModel || hp.model
            return {
              ...hp,
              status: hp.status === 'failed' ? 'failed' : 'done',
              model,
              durationMs: res.totalDurationMs ?? hp.durationMs,
              tokens: res.totalTokens ?? hp.tokens,
              costUsd: res.usage ? costOf(model, res.usage) : hp.costUsd,
              stepCount: Math.max(hp.stepCount, res.totalToolUseCount ?? 0),
            }
          })
        }
        byCall.delete(e.tool_use_id)
      }
    }
    return ran
  })

  // A background subagent's run ends here (and a foreground one's just before its call does).
  on('turn.complete', { turnId: /.*/ }, async ($, e, next) => {
    if (e.agentId === undefined) await update($, bossBusy, () => false).catch(() => undefined)
    if (e.agentId === undefined) return next(e)
    const list = await read($, helpersList)
    const id = e.agentId
    if (list.some(hp => hp.id === id && hp.status === 'running')) {
      const now = await $.clock.now()
      const failed = e.reason === 'error' || e.reason === 'refusal' || e.isAborted
      await change($, id, hp => ({
        ...hp,
        status: failed ? 'failed' : 'done',
        durationMs: Math.max(hp.durationMs, now - hp.startedAt),
        model: hp.model || e.usage?.model || '',
        tokens: hp.tokens || tokensOf(e.usage),
        costUsd: hp.costUsd || costOf(e.usage?.model || hp.model, e.usage),
      }))
    }
    return next(e)
  })
}
