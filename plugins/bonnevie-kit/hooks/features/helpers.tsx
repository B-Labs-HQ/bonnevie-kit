// Feature: helpers. Live glass cards for subagents: what each is doing, its last steps,
// its time, tokens and (estimated) cost. Spec: docs/DESIGN.md ("helpers").
import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'
import type { On } from '../kit/on'
import { isHidden, isManual, isOn } from '../kit/config'
import { accent, card, emptyLine, fmtCost, fmtTime, fmtTokens, hairline, ink, mark, mayAutoOpen, muted, openHub, spanPx } from '../kit/ui'
import type { TabCtx } from '../kit/ui'
import { MASCOT_ALT, mascotSvg } from '../kit/mascot'

const ID = 'helpers' as const

export type HelperStatus = 'running' | 'done' | 'failed'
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

/** The mascot at the left of a card's title row (desktop only; the terminal has no Svg). */
export function helpersMascotSlot(ctx: TabCtx, status: HelperStatus = 'running') {
  if (!ctx.isDesk || !('Svg' in ctx.els)) return null
  const { Svg } = ctx.els
  return <Svg key={`mascot-${status}`} source={mascotSvg(status)} alt={MASCOT_ALT[status]} width={16} height={16} />
}

function helperCard(ctx: TabCtx, hp: Helper, now: number) {
  const { Box, Text } = ctx.els
  const live = hp.status === 'running'
  const elapsed = live ? Math.max(0, now - hp.startedAt) : hp.durationMs
  const quiet = muted(ctx.isDesk)
  const meta = [hp.type, hp.model ? modelName(hp.model) : '', hp.tokens ? `${fmtTokens(hp.tokens)} tokens` : '', hp.costUsd ? fmtCost(hp.costUsd) : '']
    .filter(Boolean)
    .join(' · ')
  const count = `${hp.stepCount} ${hp.stepCount === 1 ? 'step' : 'steps'}`
  const foot = hp.status === 'failed' ? `Failed · ${count}` : hp.status === 'done' ? `Done · ${count}` : count
  // Live progress has no known end: the line fills as steps come, never quite full.
  const frac = 1 - 1 / (1 + hp.stepCount / 8)
  return card(
    ctx,
    [
      <Box flexDirection="row" alignItems="center" justifyContent="space-between" gap={1}>
        <Box flexDirection="row" alignItems="center" gap={1} flexShrink={1}>
          {helpersMascotSlot(ctx, hp.status)}
          <Text size="footnote" weight="medium" wrap="truncate-end" {...(live ? accent() : quiet)}>
            {hp.description || hp.type}
          </Text>
        </Box>
        <Text size="caption" tabular {...quiet}>
          {fmtTime(elapsed)}
        </Text>
      </Box>,
      meta ? (
        <Text size="caption" wrap="truncate-end" {...quiet}>
          {meta}
        </Text>
      ) : null,
      live ? hairline(ctx.els, frac, { px: spanPx(ctx.columns, 6) }, { cells: Math.max(8, ctx.columns - 6) }) : null,
      ...(ctx.isWidget
        ? []
        : hp.steps.slice(-3).map(s => (
            <Text size="footnote" wrap="truncate-end" {...(live ? ink(ctx.isDesk) : quiet)}>
              {s}
            </Text>
          ))),
      <Text size="caption" {...quiet}>
        {foot}
      </Text>,
    ].filter(Boolean),
    `helper-${hp.id}`,
  )
}

/** The hub's Helpers tab: a summary line, then Running and Finished groups of cards. */
export async function renderHelpersTab($: EngineInterface, ctx: TabCtx) {
  const { Box, Text } = ctx.els
  if (!isOn(ID)) return card(ctx, emptyLine(ctx, 'Helpers is off. Turn it on in the Mods tab.'), 'helpers-card')
  const list = await read($, helpersList)
  if (list.length === 0) return card(ctx, emptyLine(ctx, 'No helpers yet.'), 'helpers-card')
  const now = Math.max(await read($, helpersNow), ...list.map(hp => hp.startedAt))
  const running = list.filter(hp => hp.status === 'running')
  const finished = list.filter(hp => hp.status !== 'running').reverse()
  const quiet = muted(ctx.isDesk)
  const cost = list.reduce((a, hp) => a + hp.costUsd, 0)
  const tokens = list.reduce((a, hp) => a + hp.tokens, 0)
  const time = list.reduce((a, hp) => a + (hp.status === 'running' ? Math.max(0, now - hp.startedAt) : hp.durationMs), 0)
  const stats = [cost ? `Cost ${fmtCost(cost)}` : '', tokens ? `Tokens ${fmtTokens(tokens)}` : '', `Time ${fmtTime(time)}`].filter(Boolean).join(' · ')
  const header = (
    <Box flexDirection="row" alignItems="center" justifyContent="space-between" gap={1}>
      <Box flexDirection="row" alignItems="center" gap={1}>
        <Text size="footnote" weight="medium" {...ink(ctx.isDesk)}>
          {list.length} {list.length === 1 ? 'subagent' : 'subagents'}
        </Text>
      </Box>
      <Text size="caption" tabular wrap="truncate-start" {...quiet}>
        {stats}
      </Text>
    </Box>
  )
  if (ctx.isWidget) {
    return card(ctx, [header, <Text size="caption" {...quiet}>Running · {running.length}</Text>], 'helpers-card')
  }
  const group = (label: string, hs: Helper[]) =>
    hs.length === 0 ? null : (
      <Box flexDirection="column" gap={1}>
        <Text size="caption" {...quiet}>
          {label} · {hs.length}
        </Text>
        {hs.map(hp => helperCard(ctx, hp, now))}
      </Box>
    )
  return (
    <Box flexDirection="column" gap={1}>
      {header}
      {group('Running', running)}
      {group('Finished', finished)}
    </Box>
  )
}

// ---- register ---------------------------------------------------------------------

export function registerHelpers(on: On) {
  // Which Agent call started which subagent, to close its card when the call ends.
  const byCall = new Map<string, string>()
  let openedThisTurn = false

  on('session.start', { cwd: /[\s\S]*/ }, async ($, e, next) => {
    const r = await next(e)
    try {
      // Live cards redraw their clock; nothing ticks while none runs.
      $.clock.every(TICK_MS, () => {
        void (async () => {
          if (!isOn(ID)) return
          const list = await read($, helpersList)
          if (!list.some(hp => hp.status === 'running')) return
          const now = await $.clock.now()
          await update($, helpersNow, () => now)
        })().catch(() => undefined)
      })
    } catch {
      // No clock: cards show their time at each step.
    }
    return r
  })

  on('turn.start', { turnId: /.?/ }, async ($, e, next) => {
    if (e.agentId === undefined) openedThisTurn = false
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

  on('tool.call', { tool: /.*/ }, async ($, e, next) => {
    if (!isOn(ID)) return next(e)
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
    if (e.agentId === undefined || !isOn(ID)) return next(e)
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
