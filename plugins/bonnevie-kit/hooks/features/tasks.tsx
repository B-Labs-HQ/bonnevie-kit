// Feature: tasks. Claude's to-do list: the `plan` tool, a mirror of TodoWrite and the app's update_plan, quiet
// nudges, a one-line band above the prompt and the hub's Tasks tab. Spec: docs/DESIGN.md.
import { atom, read, update } from 'claude-code'
import type { EngineInterface, RenderInput } from 'claude-code'
import type { On } from '../kit/on'
import { POLL_MS, claudeDir, isHidden, isManual, isOn } from '../kit/config'
import { INK } from '../kit/brand'
import { accent, card, emptyLine, hairline, icon, ink, mark, mayAutoOpen, muted, noteViewport, openHub, spanPx } from '../kit/ui'
import type { TabCtx } from '../kit/ui'

export type StepStatus = 'pending' | 'in_progress' | 'completed'
export type Step = { text: string; status: StepStatus }
export type Plan = { title?: string; steps: Step[]; source: 'plan' | 'todo' | 'app'; updatedAt: number }

const ID = 'tasks' as const
export const PLAN_TOOL = 'plan'
export const PLAN_TOOL_FULL = 'mcp__bonnevie-kit__plan'
export const OFF_LINE = 'Tasks is off. Turn it on in the Mods tab.'
export const NUDGE_NO_PLAN = "Tasks: no plan yet. Call plan (or the app's own task list tool) with every step, so the user sees your progress."
/** The Claude desktop app's own task list tool. Its prompt tells Claude to use only this one, so the Tasks tab
 *  mirrors it (Miggy 2026-12-10: a session filled the app's list and left the Tasks tab empty). */
export const APP_PLAN_TOOL = 'mcp__ccd_turn__update_plan'
/** The app's end-of-turn box; it checks the app's list off, so the mirror does too. */
export const APP_WRAP_TOOL = 'mcp__ccd_turn__wrap_up'
export const NUDGE_STALE = 'Tasks: the plan has not changed in a while. If a step finished, call plan with the full list now.'

export const tasksPlan = atom({ plugin: 'bonnevie-kit', key: 'tasksPlan' } as const, null as Plan | null, { shape: 'plan-1' })
export const tasksSummoned = atom({ plugin: 'bonnevie-kit', key: 'tasksSummoned' } as const, false)
/** The band's step list is open (the Steps button). */
const tasksOpen = atom({ plugin: 'bonnevie-kit', key: 'tasksOpen' } as const, false)
const tasksAutoOpened = atom({ plugin: 'bonnevie-kit', key: 'tasksAutoOpened' } as const, false)

const STATUSES: readonly StepStatus[] = ['pending', 'in_progress', 'completed']

const DESCRIPTION = [
  "Your to-do list, shown to the user as a progress line above the prompt and in the Tasks tab.",
  'Call it first for any task of 2 or more steps, with every step in order and the first one in_progress.',
  'Send the whole list again each time a step finishes (every step, each pending, in_progress or completed), keeping exactly one step in_progress while you work.',
  'Mark the last step completed before you answer.',
  '`title` is optional: a few words naming the job.',
].join(' ')

const SCHEMA = {
  type: 'object',
  properties: {
    title: { type: 'string', description: 'A few words naming the job (optional).' },
    steps: {
      type: 'array',
      description: 'Every step, in order. The whole list is sent each call.',
      items: {
        type: 'object',
        properties: {
          text: { type: 'string', description: 'The step in a few plain words.' },
          status: { type: 'string', enum: STATUSES },
        },
        required: ['text', 'status'],
      },
    },
  },
  required: ['steps'],
} as const

const SECTION = [
  '# To-do list',
  `Your to-do list is the \`${PLAN_TOOL}\` tool (${PLAN_TOOL_FULL}); the user watches it as a progress line.`,
  `For any task of 2 or more steps, call ${PLAN_TOOL} first with every step and the first one in_progress, send the whole list again as each step finishes, and mark the last step completed before you answer.`,
  `If the app tells you to keep its own task list instead (${APP_PLAN_TOOL} or TodoWrite), use that one only: the Tasks tab copies it, so never send the same list twice.`,
].join('\n')

// ---- plan helpers -----------------------------------------------------------------

export const doneCount = (p: Plan | null) => (p ? p.steps.filter(s => s.status === 'completed').length : 0)
export const isUnfinished = (p: Plan | null) => !!p && p.steps.length > 0 && p.steps.some(s => s.status !== 'completed')
const activeStep = (p: Plan | null) => p?.steps.find(s => s.status === 'in_progress')
/** The band's label: the step in progress, else the first open one, else the title. Miggy chose the
 *  step over the title on 2026-12-09: a title like "Repos, sessions, footage" says nothing about what is happening. */
export const planLabel = (p: Plan) => activeStep(p)?.text || p.steps.find(s => s.status !== 'completed')?.text || p.title?.trim() || 'Tasks'

/** Checks the tool's input; returns the steps or why not. */
export function parseSteps(input: unknown): { steps: Step[]; title?: string } | { error: string } {
  const i = (input ?? {}) as { steps?: unknown; title?: unknown }
  if (!Array.isArray(i.steps)) return { error: 'plan needs `steps`: an array of { text, status }.' }
  const steps: Step[] = []
  for (const [n, s] of i.steps.entries()) {
    const one = (s ?? {}) as { text?: unknown; status?: unknown; content?: unknown }
    const text = typeof one.text === 'string' ? one.text.trim() : typeof one.content === 'string' ? one.content.trim() : ''
    if (!text) return { error: `Step ${n + 1} has no text.` }
    if (!STATUSES.includes(one.status as StepStatus)) return { error: `Step ${n + 1} needs status pending, in_progress or completed.` }
    steps.push({ text, status: one.status as StepStatus })
  }
  const title = typeof i.title === 'string' && i.title.trim() ? i.title.trim().slice(0, 80) : undefined
  return { steps, title }
}

/** The app's update_plan call applied to the current plan: a whole new list (`items`), or a move
 *  (`advance`, `done` 1-based, `start` 1-based). Null when the call changes nothing we can show. */
export function applyAppPlan(prev: Plan | null, input: unknown): Step[] | null {
  const i = (input ?? {}) as { items?: unknown; advance?: unknown; done?: unknown; start?: unknown }
  if (Array.isArray(i.items)) {
    const parsed = parseSteps({ steps: i.items })
    return 'error' in parsed ? null : parsed.steps
  }
  if (!prev || prev.steps.length === 0) return null
  const steps = prev.steps.map(s => ({ ...s }))
  if (i.advance === true) {
    const at = steps.findIndex(s => s.status === 'in_progress')
    if (at >= 0) steps[at].status = 'completed'
    const next = steps.findIndex((s, n) => n > at && s.status === 'pending')
    if (next >= 0) steps[next].status = 'in_progress'
  }
  if (Array.isArray(i.done))
    for (const n of i.done) if (typeof n === 'number' && steps[n - 1]) steps[n - 1].status = 'completed'
  if (typeof i.start === 'number' && steps[i.start - 1]) {
    for (const s of steps) if (s.status === 'in_progress') s.status = 'pending'
    steps[i.start - 1].status = 'in_progress'
  }
  return steps
}

async function planPath($: EngineInterface) {
  const sid = await $.session.id()
  return `${await claudeDir($)}/mods-state/plan-${sid.replace(/[^A-Za-z0-9_-]/g, '_')}.json`
}

/** Saves the plan to state and to disk, and opens the hub the first time (auto, shown). */
async function savePlan($: EngineInterface, plan: Plan) {
  await update($, tasksPlan, () => plan)
  try {
    await $.fs.write(await planPath($), `${JSON.stringify(plan, null, 2)}\n`)
  } catch {
    // The chat still has it in state; only a reload would lose it.
  }
  if (plan.steps.length > 0 && !isManual(ID) && !isHidden(ID) && !(await read($, tasksAutoOpened)) && (await mayAutoOpen($))) {
    await update($, tasksAutoOpened, () => true)
    await openHub($, 'tasks').catch(() => undefined)
  }
}

async function loadPlan($: EngineInterface) {
  try {
    const p = await planPath($)
    if (!(await $.fs.exists(p))) return
    const j = JSON.parse(String(await $.fs.read(p))) as Plan
    const parsed = parseSteps(j)
    if ('error' in parsed) return
    await update($, tasksPlan, () => ({ title: parsed.title, steps: parsed.steps, source: (j.source === 'todo' || j.source === 'app' ? j.source : 'plan') as Plan['source'], updatedAt: Number(j.updatedAt) || 0 }))
  } catch {
    // No saved plan, or one we can't read: start empty.
  }
}

// ---- the Tasks tab ----------------------------------------------------------------

function stepRow(ctx: TabCtx, s: Step, n: number) {
  const { Box, Text } = ctx.els
  const which = s.status === 'completed' ? 'done' : s.status === 'in_progress' ? 'active' : 'pending'
  const style =
    s.status === 'completed'
      ? { ...muted(ctx.isDesk), strikethrough: true }
      : s.status === 'in_progress'
        ? { ...accent(), weight: 'medium' as const }
        : ink(ctx.isDesk)
  const glyph = s.status === 'completed' ? '✓' : s.status === 'in_progress' ? '◎' : '○'
  return (
    <Box key={`step-${n}`} flexDirection="row" alignItems="center" gap={1}>
      {ctx.isDesk ? (
        icon(ctx.els, which, s.status.replace('_', ' '))
      ) : (
        <Text {...(s.status === 'in_progress' ? accent() : { dimColor: true })}>{glyph}</Text>
      )}
      <Text size="footnote" wrap="wrap" {...style}>
        {s.text}
      </Text>
    </Box>
  )
}

/** The hub's Tasks tab: one glass card with the plan. */
export async function renderTasksTab($: EngineInterface, ctx: TabCtx) {
  const { Box, Text } = ctx.els
  if (!isOn(ID)) return card(ctx, emptyLine(ctx, OFF_LINE), 'tasks-card')
  const plan = await read($, tasksPlan)
  if (!plan || plan.steps.length === 0) return card(ctx, emptyLine(ctx, 'No to-do list yet.'), 'tasks-card')
  const done = doneCount(plan)
  const total = plan.steps.length
  const header = (
    <Box flexDirection="row" alignItems="center" justifyContent="space-between" gap={1}>
      <Box flexDirection="row" alignItems="center" gap={1} flexShrink={1}>
        <Text size="footnote" weight="medium" wrap="truncate-end" {...ink(ctx.isDesk)}>
          {plan.title?.trim() || 'Tasks'}
        </Text>
      </Box>
      <Text size="footnote" tabular {...muted(ctx.isDesk)}>
        {done} of {total}
      </Text>
    </Box>
  )
  const line = hairline(ctx.els, done / total, { px: spanPx(ctx.columns) }, { cells: Math.max(8, ctx.columns - 4) })
  if (ctx.isWidget) return card(ctx, [header, line], 'tasks-card')
  return card(
    ctx,
    [
      header,
      // No progress line here: the ticks and "3 of 3" already say it (Miggy 2026-12-10). The widget keeps it.
      <Box flexDirection="column" gap={0} marginTop={ctx.isDesk ? 1 : 0}>
        {plan.steps.map((s, n) => stepRow(ctx, s, n))}
      </Box>,
    ],
    'tasks-card',
  )
}

// ---- register ---------------------------------------------------------------------

export function registerTasks(on: On) {
  // Per-turn counters for the nudges (main loop only). Lost on a reload, which only
  // costs a nudge.
  let calls = 0
  let sinceChange = 0
  let touchedThisTurn = false
  let nudgedNoPlan = false
  let nudgedStale = false
  let wasOn = true

  on('session.start', { cwd: /.*/ }, async ($, e, next) => {
    const r = await next(e)
    try {
      await $.tool.register({ name: PLAN_TOOL, description: DESCRIPTION, inputSchema: SCHEMA as unknown as Record<string, unknown>, isDeferred: false })
    } catch {
      // The tool is missing this session; the band still mirrors TodoWrite.
    }
    await loadPlan($)
    wasOn = isOn(ID)
    try {
      // When the Mods tab flips Tasks, the tool list follows at the next turn.
      $.clock.every(POLL_MS, () => {
        const now = isOn(ID)
        if (now !== wasOn) {
          wasOn = now
          $.ui.invalidate('tool.list')
        }
      })
    } catch {
      // No clock: the tool list follows the next time the engine asks.
    }
    return r
  })

  // Off: the tool is not offered at all.
  on('tool.list', async ($, e, next) => {
    const listed = await next(e)
    if (isOn(ID) || listed.value === undefined) return listed
    return { value: listed.value.filter(t => t.name !== PLAN_TOOL_FULL) }
  })

  // The system prompt says the to-do list is this tool (only while on).
  on('prompt.compose', { model: /.*/ }, async ($, e, next) => {
    const r = await next(e)
    if (!isOn(ID)) return r
    return { ...r, sections: [...r.sections, { id: 'bonnevie-kit:tasks', text: SECTION, scope: 'session' as const }] }
  })

  on('turn.start', { turnId: /.*/ }, async ($, e, next) => {
    if (e.agentId === undefined) {
      calls = 0
      touchedThisTurn = false
      nudgedNoPlan = false
      nudgedStale = false
    }
    return next(e)
  })

  // The plan tool itself.
  on('tool.call', { tool: PLAN_TOOL_FULL }, async ($, e) => {
    if (!isOn(ID)) return { deny: OFF_LINE }
    const parsed = parseSteps(e)
    if ('error' in parsed) return { deny: parsed.error }
    const plan: Plan = { title: parsed.title, steps: parsed.steps, source: 'plan', updatedAt: await $.clock.now() }
    await savePlan($, plan)
    if (e.agentId === undefined) {
      touchedThisTurn = true
      sinceChange = 0
    }
    const done = doneCount(plan)
    return { result: `Plan saved: ${done} of ${plan.steps.length} steps done.` }
  }).catch(($, e, next) => (next.called ? next(e) : { deny: 'The plan tool failed; carry on without it.' }))

  // Every other call: mirror TodoWrite, count, and nudge once per kind per turn.
  on('tool.call', { tool: /^(?!mcp__bonnevie-kit__plan$)/ }, async ($, e, next) => {
    if (e.tool === PLAN_TOOL_FULL || e.agentId !== undefined) return next(e)
    const ran = await next(e)
    if (!isOn(ID)) return ran
    if (e.tool === APP_PLAN_TOOL || e.tool === APP_WRAP_TOOL) {
      if (ran.deny === undefined && ran.isError !== true) {
        const prev = await read($, tasksPlan)
        // wrap_up ends the turn's work: whatever was open on the app's list is done.
        const steps =
          e.tool === APP_WRAP_TOOL
            ? prev?.source === 'app' && isUnfinished(prev)
              ? prev.steps.map(s => ({ ...s, status: 'completed' as const }))
              : null
            : applyAppPlan(prev, e)
        if (steps) {
          await savePlan($, { title: prev?.source === 'app' && !Array.isArray((e as { items?: unknown }).items) ? prev.title : undefined, steps, source: 'app', updatedAt: await $.clock.now() })
          touchedThisTurn = true
          sinceChange = 0
        }
      }
      return ran
    }
    if (e.tool === 'TodoWrite') {
      if (ran.deny === undefined && ran.isError !== true) {
        const todos = (e as unknown as { todos?: { content: string; status: StepStatus }[] }).todos ?? []
        const parsed = parseSteps({ steps: todos.map(t => ({ text: t.content, status: t.status })) })
        if (!('error' in parsed)) {
          await savePlan($, { steps: parsed.steps, source: 'todo', updatedAt: await $.clock.now() })
          touchedThisTurn = true
          sinceChange = 0
        }
      }
      return ran
    }
    calls += 1
    sinceChange += 1
    if (isManual(ID) || ran.deny !== undefined) return ran
    const plan = await read($, tasksPlan)
    let nudge: string | undefined
    if (!nudgedNoPlan && calls >= 3 && !touchedThisTurn && !isUnfinished(plan)) {
      nudgedNoPlan = true
      nudge = NUDGE_NO_PLAN
    } else if (!nudgedStale && sinceChange >= 8 && activeStep(plan)) {
      nudgedStale = true
      nudge = NUDGE_STALE
    }
    if (!nudge) return ran
    return { ...ran, context: [...(ran.context ?? []), nudge] } as typeof ran
  })

}

/** This feature's segment of the band above the prompt (kit/band.tsx draws the b. mark and the row). */
export async function tasksBand($: EngineInterface, e: RenderInput<'AbovePrompt'>) {
  noteViewport(e)
  if (!isOn(ID) || isHidden(ID) || e.props.hasSurvey) return null
  if (isManual(ID) && !(await read($, tasksSummoned))) return null
  const plan = await read($, tasksPlan)
  const els = $.ui.resolve(e)
  const { Box, Button, Text } = els
  const desk = e.surface !== 'terminal'
  // On and shown with no open plan: a quiet line saying it is ready, so an on switch always shows something
  // (Miggy 2026-12-10: "it should show something because, you know, it's on").
  if (!plan || !isUnfinished(plan))
    return (
      <Box key="tasks-band" flexDirection="row" alignItems="center" gap={1}>
        <Text size="footnote" weight="medium" {...(desk ? { color: INK } : {})}>
          Tasks
        </Text>
        <Text size="footnote" {...muted(desk)}>
          · ready
        </Text>
      </Box>
    )
  const done = doneCount(plan)
  const total = plan.steps.length
  const open = await read($, tasksOpen)
  return (
    <Box key="tasks-band" flexDirection="row" alignItems="center" gap={1}>
      <Text size="footnote" weight="medium" wrap="truncate-end" {...(desk ? { color: INK } : {})}>
        {planLabel(plan)}
      </Text>
      <Text size="footnote" tabular {...muted(desk)}>
        · {done} of {total}
      </Text>
      {hairline(els, done / total, { px: 48 }, { cells: 8 })}
      <Button key="tasks-steps" plain label={open ? 'Hide' : 'Steps'} onPress={() => update($, tasksOpen, v => !v)} />
    </Box>
  )
}

/** The open Steps list (the Steps button), or null. The band draws it under the whole stack, beside no mark. */
export async function tasksSteps($: EngineInterface, e: RenderInput<'AbovePrompt'>) {
  if (!(await read($, tasksOpen)) || (await tasksBand($, e)) === null) return null
  const plan = await read($, tasksPlan)
  if (!plan || !isUnfinished(plan)) return null
  const els = $.ui.resolve(e)
  const { Box, Text } = els
  const desk = e.surface !== 'terminal'
  // The list: done dim with a tick, the current one lit, the rest grey; the plan's title on top.
  const mark = (st: Step['status']) => (st === 'completed' ? '✓' : st === 'in_progress' ? '●' : '○')
  return (
    <Box key="tasks-steps-list" flexDirection="column">
      {plan.title?.trim() ? (
        <Box key="tasks-title">
          <Text size="caption" wrap="truncate-end" {...muted(desk)}>
            {plan.title.trim()}
          </Text>
        </Box>
      ) : null}
      {plan.steps.map((st, i) => (
        <Box key={`tasks-step-${i}`} flexDirection="row" alignItems="center" gap={1}>
          {desk ? (
            icon(els, st.status === 'completed' ? 'done' : st.status === 'in_progress' ? 'active' : 'pending', st.status.replace('_', ' '))
          ) : (
            <Text dimColor={st.status !== 'in_progress'}>{mark(st.status)}</Text>
          )}
          <Text
            size="footnote"
            wrap="truncate-end"
            {...(st.status === 'in_progress' ? { ...ink(desk), weight: 'medium' as const } : muted(desk))}
          >
            {st.text}
          </Text>
        </Box>
      ))}
    </Box>
  )
}
