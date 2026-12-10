// Shared drawing helpers for the hub and its tabs: the tab context, the glass card,
// the b. mark, the hairline and the text styles. Owned by the hub builder; any feature
// may import from here. Rules: docs/DESIGN.md ("The look").
import { atom, update } from 'claude-code'
import type { ElementTable, EngineInterface, RenderInput, RenderSurface } from 'claude-code'
import { ACCENT_TEXT, CHIP_BG, GLASS_BG, GLASS_EDGE, INK, MUTED, TRACK, ACCENT_DRAWN, hairlineSvg, hairlineText, markSvg } from './brand'

/** The hub's one pane. */
export const HUB_PANE = 'bonnevie'
export const HUB_TITLE = 'BonnevieLabs'

export type HubTab = 'tasks' | 'helpers' | 'mods'

/** Which tab the hub shows. */
export const hubTab = atom({ plugin: 'bonnevie-kit', key: 'hubTab' } as const, 'tasks' as HubTab)

/**
 * What the hub hands each tab's renderer, beside `$` (the validator refuses `$` inside
 * an object, so renderers take `($, ctx)`).
 */
export type TabCtx = {
  /** The pane's render event. */
  e: RenderInput<'Pane'>
  /** The surface's element table ($.ui.resolve(e)). */
  els: ElementTable
  /** The surface draws Svg and theme colours (desktop, vscode, mobile). */
  isDesk: boolean
  /** Cells across the pane's body. */
  columns: number
  /** The pane is the desktop's small widget form: draw a glance. */
  isWidget: boolean
}

export function makeCtx($: EngineInterface, e: RenderInput<'Pane'>): TabCtx {
  const els = $.ui.resolve(e) as ElementTable
  return {
    e,
    els,
    isDesk: e.surface !== 'terminal',
    columns: Math.max(16, e.props.bodyColumns || 40),
    isWidget: e.props.placement === 'widget',
  }
}

// ---- text styles ------------------------------------------------------------------

/** Primary text: theme colour on desktop, the terminal's own on the terminal. */
export const ink = (isDesk: boolean) => (isDesk ? { color: INK } : {})
/** Muted text: theme grey on desktop, dim on the terminal. */
export const muted = (isDesk: boolean) => (isDesk ? { color: MUTED } : { dimColor: true })
/** The active part: warm silver. */
export const accent = () => ({ color: ACCENT_TEXT })

// ---- the b. mark and the hairline -------------------------------------------------

/** The b. mark where the surface draws Svg; nothing on the terminal. */
export function mark(els: ElementTable, size = 14) {
  if (!('Svg' in els)) return null
  const { Svg } = els
  return <Svg source={markSvg(size)} alt="b." width={size} height={size} />
}

/** A 2px progress hairline: Svg on desktop (px wide), box-drawing on the terminal (cells). */
export function hairline(els: ElementTable, frac: number, desk: { px: number }, term: { cells: number }) {
  const { Box, Text } = els
  if ('Svg' in els) {
    const { Svg } = els
    return <Svg source={hairlineSvg(desk.px, frac)} alt={`${Math.round(frac * 100)}%`} width={desk.px} height={2} />
  }
  const [on, off] = hairlineText(term.cells, frac)
  return (
    <Box flexDirection="row">
      <Text color={ACCENT_TEXT}>{on}</Text>
      <Text dimColor>{off}</Text>
    </Box>
  )
}

/** Pixels for a hairline that spans most of a pane body of `columns` cells. */
export const spanPx = (columns: number, inset = 4) => Math.max(40, (columns - inset) * 7)

// ---- a segmented choice -----------------------------------------------------------

/**
 * Every option of one setting in a row, the current one lit (a glass pill with silver
 * text on desktop, silver text on the terminal), the rest dim. Pressing one picks it.
 * Keys: `${key}:${value}`.
 */
export function segmented(
  ctx: Pick<TabCtx, 'els' | 'isDesk'>,
  key: string,
  options: readonly { value: string; label: string }[],
  current: string,
  pick: (value: string) => unknown,
) {
  const { Box, Button, Text } = ctx.els
  return (
    <Box key={key} flexDirection="row" alignItems="center" gap={1}>
      {options.map(o => {
        const k = `${key}:${o.value}`
        if (o.value !== current) return <Button key={k} label={o.label} plain dimColor onPress={() => pick(o.value)} />
        // Desktop: a tint on the label itself, one text line tall (a Box border costs a row above and below).
        // Desktop: the current option is the surface's own button (rounded, native). Box borders and
        // backgrounds draw square and a border costs a text row above and below (Miggy: "still square").
        if (ctx.isDesk) return <Button key={k} label={o.label} variant="secondary" onPress={() => pick(o.value)} />
        return (
          <Button key={k} label={o.label} plain onPress={() => pick(o.value)}>
            <Text size="footnote" weight="medium" color={ACCENT_TEXT}>
              {o.label}
            </Text>
          </Button>
        )
      })}
    </Box>
  )
}

// ---- the glass card ---------------------------------------------------------------

/**
 * A glass card (desktop): translucent fill, a round soft edge, padding. On the terminal
 * a round dim border stands in. `children` is the card's column.
 */
export function card(ctx: Pick<TabCtx, 'els' | 'isDesk'>, children: unknown, key?: string) {
  const { Box } = ctx.els
  const k = key ? { key } : {}
  if (ctx.isDesk) {
    return (
      <Box {...k} flexDirection="column" backgroundColor={GLASS_BG} borderStyle="round" borderColor={GLASS_EDGE} paddingX={2} paddingY={1}>
        {children as never}
      </Box>
    )
  }
  return (
    <Box {...k} flexDirection="column" borderStyle="round" borderDimColor paddingX={2}>
      {children as never}
    </Box>
  )
}

/** One grey line for an empty state. */
export function emptyLine(ctx: Pick<TabCtx, 'els' | 'isDesk'>, text: string) {
  const { Text } = ctx.els
  return (
    <Text size="footnote" {...muted(ctx.isDesk)}>
      {text}
    </Text>
  )
}

/** Small monochrome line icons (desktop). */
export const ICON = {
  done: `<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 12 12"><path d="M2.6 6.3l2.2 2.2 4.6-4.9" fill="none" stroke="#9C9A94" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  // The step in progress spins: a faint ring with a silver arc going round (Miggy 2026-12-10: "a loading effect
  // going around in circles"). Still for people who ask the system for less motion.
  active: `<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 12 12"><style>.as{stroke:${ACCENT_DRAWN}}.sp{transform-origin:6px 6px;animation:r 0.9s linear infinite}@keyframes r{to{transform:rotate(360deg)}}@media (prefers-reduced-motion:reduce){.sp{animation:none}}</style><circle class="as" cx="6" cy="6" r="4.2" fill="none" stroke-opacity=".25" stroke-width="1.4"/><circle class="as sp" cx="6" cy="6" r="4.2" fill="none" stroke-width="1.4" stroke-linecap="round" stroke-dasharray="8 30"/></svg>`,

  pending: `<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 12 12"><circle cx="6" cy="6" r="3.9" fill="none" stroke="${TRACK}" stroke-width="1.3"/></svg>`,
} as const

export function icon(els: ElementTable, which: keyof typeof ICON, alt: string) {
  if (!('Svg' in els)) return null
  const { Svg } = els
  return <Svg source={ICON[which]} alt={alt} width={12} height={12} />
}

// ---- opening the hub --------------------------------------------------------------

/** Opens (or retitles) the hub on a tab. */
export async function openHub($: EngineInterface, tab: HubTab, focus = false) {
  await update($, hubTab, () => tab)
  await $.ui.open({ id: HUB_PANE, title: HUB_TITLE, ...(focus ? { focus: true as const } : {}) })
}

// A pane opened unasked should be a sidebar, not a block pushed above the prompt.
// The desktop always docks; the terminal docks only in its fullscreen layout, which a
// render event tells us (viewport.isFullscreen). Unknown means no.
let lastFullscreen: boolean | undefined

/** Call from a render hook to remember whether the terminal docks panes. */
export function noteViewport(e: { surface: RenderSurface; viewport?: { isFullscreen?: boolean } }) {
  if (e.surface === 'terminal' && e.viewport?.isFullscreen !== undefined) lastFullscreen = e.viewport.isFullscreen
}

/** Whether a pane opened without being asked would sit beside the chat. */
export async function mayAutoOpen($: EngineInterface) {
  let surfaces: readonly RenderSurface[] = []
  try {
    surfaces = await $.session.surfaces()
  } catch {
    surfaces = []
  }
  if (surfaces.some(s => s !== 'terminal')) return true
  return lastFullscreen === true
}

// ---- small formatters -------------------------------------------------------------

/** 34k, 1.2M. */
export function fmtTokens(n: number) {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 1)}M`
  if (n >= 1000) return `${Math.round(n / 1000)}k`
  return String(Math.round(n))
}

/** 1:05, 12:30, 1:02:03. */
export function fmtTime(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const ss = String(s % 60).padStart(2, '0')
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`
}

/** $0.42, $1.20, <$0.01. */
export function fmtCost(usd: number) {
  if (usd > 0 && usd < 0.01) return '<$0.01'
  return `~$${usd.toFixed(2)}`
}

