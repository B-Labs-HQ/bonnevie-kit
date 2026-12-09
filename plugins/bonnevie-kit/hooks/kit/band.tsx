// The one band above the prompt. Every kit feature exports its segment (a label, a detail,
// quiet buttons, drawn without the b. mark) as <feature>Band; this hook stacks them, one row
// each, in a fixed order (each called by name: the engine refuses $ passed through a variable),
// with one b. mark beside the stack. Miggy, 2026-12-09: "if there are multiple mods on then
// there should just be one b logo", then "it should be on top of each other". Spec: docs/DESIGN.md ("The band").
import type { EngineInterface, RenderElement, RenderInput } from 'claude-code'
import type { On } from './on'
import { CHIP_BG, CHIP_BG_HOVER, markSvg, pad } from './brand'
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
    const key = String(el.props?.key ?? 'btn')
    // The label at footnote size with a faint tint one text line tall. A Box border would cost a whole
    // row above and below on desktop: Miggy 2026-12-10, "too big and its a little too airy".
    const label = String(el.props?.label ?? '')
    const small = label ? { ...el, props: { ...el.props, label }, children: [<Text size="footnote" backgroundColor={CHIP_BG} hover={{ backgroundColor: CHIP_BG_HOVER }}>{pad(label)}</Text>] } : el
    return (
      <Box key={`${key}:chip`} flexDirection="row">
        {small as RenderElement}
      </Box>
    )
  }
  if (Array.isArray(el.children)) return { ...el, children: el.children.map(c => outline(c, Box, Text)) }
  return n
}
// Empty spacer the mark's width, so the open Steps list lines up with the rows above it.
const SPACER = (w: number) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="1" viewBox="0 0 ${w} 1"></svg>`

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
        {desk && Svg ? <Svg source={markSvg(14)} alt="b." width={14} height={14} /> : null}
        <Box flexDirection="column">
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
          {desk && Svg ? <Svg source={SPACER(14)} alt="" width={14} height={1} /> : null}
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
