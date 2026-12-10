// The one band above the prompt. Every kit feature exports its segment (a label, a detail,
// quiet buttons, drawn without the b. mark) as <feature>Band; this hook stacks them, one row
// each, in a fixed order (each called by name: the engine refuses $ passed through a variable),
// (the b. mark beside it was removed 2026-12-10: grainy at that size). Miggy, 2026-12-09: "if there are multiple mods on then
// there should just be one b logo", then "it should be on top of each other". Spec: docs/DESIGN.md ("The band").
import type { EngineInterface, RenderElement, RenderInput } from 'claude-code'
import type { On } from './on'
import { handoffBand } from '../features/handoff'
import { cacheclockBand } from '../features/cacheclock'
import { tasksBand, tasksSteps } from '../features/tasks'
import { rulesBand } from '../features/rules'
import { pingBand } from '../features/ping'
import { thinkBand } from '../features/think'
import { screenshareBand } from '../features/screenshare'
import { updatesBand } from '../features/updates'

type Ctor = (p: Record<string, unknown>) => RenderElement
type Table = { Box: Ctor; Text: Ctor; Svg?: Ctor }
type Node = { type?: string; props?: Record<string, unknown>; children?: unknown[] }

/** Desktop: every band Button gets a faint rounded outline with room inside, so it reads as a button.
 *  Walks the segment's tree; the terminal keeps plain buttons (a border there costs two rows). */
function outline(n: unknown, Box: Ctor, Text: Ctor): unknown {
  const el = n as Node
  if (!el || typeof el !== 'object') return n
  if (el.type === 'Button') {
    // Desktop: the surface's own rounded button, at its own size (Miggy 2026-12-10: boxes "still square";
    // a Box border costs a text row above and below, a Box background draws square).
    const { plain: _plain, dimColor: _dim, ...rest } = (el.props ?? {}) as Record<string, unknown>
    // The label at footnote size, as the row's text: the button sizes to it (at full size it was too roomy).
    const label = String(rest.label ?? '')
    return { ...el, props: { ...rest, variant: 'secondary' }, children: label ? [<Text size="footnote">{label}</Text>] : undefined }
  }
  if (Array.isArray(el.children)) return { ...el, children: el.children.map(c => outline(c, Box, Text)) }
  return n
}

export function registerBand(on: On) {
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.plugin !== undefined && e.plugin !== $.plugin.name) return next(e)
    const segs: { key: string; el: RenderElement }[] = []
    const add = (key: string, el: RenderElement | null | undefined) => {
      if (el) segs.push({ key, el })
    }
    // Left to right: what needs a decision or shows the chat's state first.
    add('updates', await updatesBand($, e).catch(() => null))
    add('handoff', await handoffBand($, e).catch(() => null))
    add('cacheclock', await cacheclockBand($, e).catch(() => null))
    add('tasks', await tasksBand($, e).catch(() => null))
    add('rules', await rulesBand($, e).catch(() => null))
    add('ping', await pingBand($, e).catch(() => null))
    add('think', await thinkBand($, e).catch(() => null))
    add('screenshare', await screenshareBand($, e).catch(() => null))
    const list = await tasksSteps($, e).catch(() => null)
    const below = await next(e)
    if (!segs.length) return below
    const { Box, Text, Svg } = $.ui.resolve(e) as unknown as Table
    const desk = e.surface !== 'terminal' && Svg !== undefined
    const chips = (el: RenderElement) => (desk ? (outline(el, Box, Text) as RenderElement) : el)
    // One row per feature, stacked; one b. mark beside the rows, centred against the rows alone.
    const rows = (
      <Box key="bonnevie-rows" flexDirection="row" alignItems="center" gap={1}>
        {/* Room between rows: the rounded buttons are taller than a line of text, and with no gap they touched. */}
        <Box flexDirection="column" gap={desk ? 'sm' : 0}>
          {segs.map(s => (
            <Box key={`band-${s.key}`} flexDirection="row" alignItems="center">
              {chips(s.el)}
            </Box>
          ))}
        </Box>
      </Box>
    )
    // The open Steps list hangs under the rows, in line with them, so the mark stays level with the rows.
    const row = list ? (
      <Box key="bonnevie-band" flexDirection="column">
        {rows}
        <Box key="bonnevie-list" flexDirection="row" gap={1}>
          {list}
        </Box>
      </Box>
    ) : (
      <Box key="bonnevie-band" flexDirection="column">
        {rows}
      </Box>
    )
    if (!below) return row
    return (
      <Box flexDirection="column">
        {row}
        {below}
      </Box>
    )
  })
}
