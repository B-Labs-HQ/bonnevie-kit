// Feature: hub. The one pane (id `bonnevie`, title `BonnevieLabs`) with three tabs,
// Tasks · Helpers · Mods, in the glass look; the Mods tab; /kit /tasks /helpers /mods.
// Spec: docs/DESIGN.md ("How it works", "The look").
import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'
import type { On } from '../kit/on'
import { FEATURES } from '../kit/features'
import type { Feature } from '../kit/features'
import { choice, isHidden, isManual, isOn, refreshSwitches, setChoice, setNumber, setSwitch } from '../kit/config'
import { ACCENT_TEXT, CHIP_BG, hairlineText, pad, sliderSvg } from '../kit/brand'
import { WORDS_DEFAULT, WORDS_KEY, WORDS_MAX, briefWords } from './brief'
import { HUB_PANE, card, ink, makeCtx, mark, mayAutoOpen, muted, noteViewport, openHub, segmented } from '../kit/ui'
import type { HubTab, TabCtx } from '../kit/ui'
import { renderTasksTab } from './tasks'
import { renderHelpersTab } from './helpers'

// The validator reads state sources bound in this file, so the hub binds its own refs.
const hubTab = atom({ plugin: 'bonnevie-kit', key: 'hubTab' } as const, 'tasks' as HubTab)
const tasksSummoned = atom({ plugin: 'bonnevie-kit', key: 'tasksSummoned' } as const, false)
/** The Shape bar takes the mouse wheel while this is on (its Adjust button). */
const sliding = atom({ plugin: 'bonnevie-kit', key: 'briefSliding' } as const, false)
const STEP = 10
const setWords = ($: EngineInterface, v: number) => setNumber($, WORDS_KEY, v, WORDS_DEFAULT, 0, WORDS_MAX)

const TABS: readonly { id: HubTab; label: string }[] = [
  { id: 'tasks', label: 'Tasks' },
  { id: 'helpers', label: 'Helpers' },
  { id: 'mods', label: 'Mods' },
]

const COMMANDS = [
  { name: 'kit', description: 'Open the BonnevieLabs pane' },
  { name: 'todo', description: "Show Claude's to-do list" },
  { name: 'helpers', description: 'Show the subagents of this chat' },
  { name: 'mods', description: 'Turn the kit’s features on, off, manual or hidden' },
] as const

export const offLine = (title: string) => `${title} is off. Turn it on in the Mods tab.`

// ---- the tab strip ----------------------------------------------------------------

function tabStrip($: EngineInterface, ctx: TabCtx, current: HubTab) {
  const { Box, Button, Text } = ctx.els
  return (
    <Box flexDirection="row" alignItems="center" justifyContent="space-between" gap={1}>
     <Box flexDirection="row" alignItems="center" gap={1}>
      {TABS.map(t => {
        const press = () => update($, hubTab, () => t.id)
        if (t.id !== current) {
          return <Button key={`tab:${t.id}`} label={t.label} plain dimColor onPress={press} />
        }
        // The current tab: a tint on its label on desktop (one line tall); on the terminal, silver text.
        return (
          <Button key={`tab:${t.id}`} label={t.label} plain onPress={press}>
            <Text size="footnote" weight="medium" color={ACCENT_TEXT} {...(ctx.isDesk ? { backgroundColor: CHIP_BG } : {})}>
              {ctx.isDesk ? pad(t.label) : t.label}
            </Text>
          </Button>
        )
      })}
     </Box>
     {mark(ctx.els, 24)}
    </Box>
  )
}

// ---- the Mods tab -----------------------------------------------------------------

const ON_OFF = [
  { value: 'on', label: 'On' },
  { value: 'off', label: 'Off' },
] as const
const AUTO_MANUAL = [
  { value: 'auto', label: 'Auto' },
  { value: 'manual', label: 'Manual' },
] as const
const SHOWN_HIDDEN = [
  { value: 'shown', label: 'Shown' },
  { value: 'hidden', label: 'Hidden' },
] as const

/** One setting under a feature: a muted label, then every option with the current one lit. */
function settingRow(ctx: TabCtx, key: string, title: string, seg: unknown, note?: string) {
  const { Box, Text } = ctx.els
  return (
    <Box key={key} flexDirection="column" gap={0}>
      <Box flexDirection="row" alignItems="center" gap={1}>
        <Box width={11}>
          <Text size="footnote" {...muted(ctx.isDesk)}>
            {title}
          </Text>
        </Box>
        {seg as never}
      </Box>
      {note ? (
        <Box flexDirection="row" gap={1}>
          <Box width={11} />
          <Text size="caption" wrap="wrap" {...muted(ctx.isDesk)}>
            {note}
          </Text>
        </Box>
      ) : null}
    </Box>
  )
}

/**
 * One feature: its name, command and On/Off on the first line, one short line on what it
 * does, then its settings (only while it is on). Every setting shows all its options, so
 * nothing reads as a state that is really a choice.
 */
function modRow($: EngineInterface, ctx: TabCtx, f: Feature, slidingNow = false) {
  const { Box, Text } = ctx.els
  const on = isOn(f.id)
  const settings: unknown[] = []
  if (on && f.hasMode)
    settings.push(
      settingRow(ctx, `${f.id}:mode`, 'Runs', segmented(ctx, `${f.id}:mode`, AUTO_MANUAL, isManual(f.id) ? 'manual' : 'auto', v => setSwitch($, f.id, 'mode', v === 'manual'))),
    )
  if (on && f.hasHide)
    settings.push(
      settingRow(ctx, `${f.id}:hidden`, 'Display', segmented(ctx, `${f.id}:hidden`, SHOWN_HIDDEN, isHidden(f.id) ? 'hidden' : 'shown', v => setSwitch($, f.id, 'hidden', v === 'hidden'))),
    )
  if (on)
    for (const c of f.choices ?? []) {
      const now = choice(f.id, c)
      settings.push(
        settingRow(
          ctx,
          `${f.id}:${c.key}`,
          c.title,
          segmented(ctx, `${f.id}:${c.key}`, c.values, now, v => setChoice($, f.id, c, v)),
          c.values.find(x => x.value === now)?.note,
        ),
      )
    }
  if (on && f.id === 'brief') settings.push(settingRow(ctx, 'brief:words', 'Starts at', wordsBar($, ctx, slidingNow)))
  return (
    <Box key={`mod-${f.id}`} flexDirection="column" gap={0}>
      <Box flexDirection="row" alignItems="center" justifyContent="space-between" gap={1}>
        <Box flexDirection="row" alignItems="center" gap={1}>
          <Text size="footnote" weight="medium" {...(on ? ink(ctx.isDesk) : muted(ctx.isDesk))}>
            {f.title}
          </Text>
          <Text size="caption" {...muted(ctx.isDesk)}>
            {f.command}
          </Text>
        </Box>
        {segmented(ctx, `${f.id}:on`, ON_OFF, on ? 'on' : 'off', v => setSwitch($, f.id, 'on', v === 'on'))}
      </Box>
      <Text size="caption" wrap="wrap" {...muted(ctx.isDesk)}>
        {f.what}
      </Text>
      {settings.length ? (
        <Box flexDirection="column" gap={0} marginTop={ctx.isDesk ? 1 : 0}>
          {settings as never}
        </Box>
      ) : null}
    </Box>
  )
}

/**
 * Shape's length bar, 0 to 500 words: − and + step 10, and Adjust hands the mouse wheel to the
 * bar (10 words a tick, up = longer) until Done. The engine has no drag slider; the pane does get
 * the wheel, so this is the closest to "a smooth bar that I can scroll".
 */
function wordsBar($: EngineInterface, ctx: TabCtx, slidingNow: boolean) {
  type C = (p: Record<string, unknown>) => never
  const { Box, Text, Button, Svg } = ctx.els as unknown as { Box: C; Text: C; Button: C; Svg?: C }
  const v = briefWords()
  const frac = v / WORDS_MAX
  const track = ctx.isDesk && Svg ? (
    <Svg key="brief-words-track" source={sliderSvg(140, frac)} alt={`${v} words`} width={140} height={12} />
  ) : (
    (() => {
      const [a, b] = hairlineText(20, frac)
      return (
        <Text key="brief-words-track">
          <Text color={ACCENT_TEXT}>{a}</Text>
          <Text dimColor>{b}</Text>
        </Text>
      )
    })()
  )
  return (
    <Box flexDirection="row" alignItems="center" gap={1}>
      <Button key="brief-words-down" plain dimColor label="−" onPress={() => setWords($, v - STEP)} />
      {track}
      <Button key="brief-words-up" plain dimColor label="+" onPress={() => setWords($, v + STEP)} />
      <Text size="footnote" tabular {...(slidingNow ? { color: ACCENT_TEXT } : muted(ctx.isDesk))}>
        {v === 0 ? 'every prompt' : `${v} words`}
      </Text>
      <Button key="brief-words-adjust" plain dimColor={!slidingNow} label={slidingNow ? 'Done' : 'Adjust'} onPress={() => update($, sliding, x => !x)} />
    </Box>
  )
}

/** The Mods tab: every feature with its settings. */
export function renderModsTab($: EngineInterface, ctx: TabCtx, slidingNow = false) {
  const { Box, Text } = ctx.els
  if (ctx.isWidget) {
    const live = FEATURES.filter(f => isOn(f.id)).length
    return card(
      ctx,
      <Text size="footnote" {...muted(ctx.isDesk)}>
        {live} of {FEATURES.length} on
      </Text>,
      'mods-card',
    )
  }
  return card(
    ctx,
    <Box flexDirection="column" gap={2}>
      <Text key="mods-hint" size="caption" {...muted(ctx.isDesk)}>
        Auto acts by itself. Manual waits for its command.
      </Text>
      {FEATURES.map(f => modRow($, ctx, f, slidingNow))}
    </Box>,
    'mods-card',
  )
}

// ---- register ---------------------------------------------------------------------

export function registerHub(on: On) {
  on('session.start', { cwd: /.?/ }, async ($, e, next) => {
    const r = await next(e)
    // Open the kit beside the chat at the start, unless the Mods tab says not to.
    try {
      await refreshSwitches($)
      if (isOn('autoopen') && (await mayAutoOpen($))) await openHub($, await read($, hubTab))
    } catch {
      // A pane that will not open must not stop the commands registering.
    }
    for (const c of COMMANDS) {
      try {
        await $.command.register({ name: c.name, description: c.description })
      } catch {
        // One missing command leaves the others.
      }
    }
    return r
  })

  on('command.run', { command: 'kit' }, async $ => {
    await openHub($, await read($, hubTab))
    return { text: 'BonnevieLabs pane open.' }
  })

  on('command.run', { command: 'todo' }, async $ => {
    if (!isOn('tasks')) return { text: offLine('Tasks') }
    await update($, tasksSummoned, () => true)
    await openHub($, 'tasks')
    return { text: 'Tasks open.' }
  })

  on('command.run', { command: 'helpers' }, async $ => {
    if (!isOn('helpers')) return { text: offLine('Helpers') }
    await openHub($, 'helpers')
    return { text: 'Helpers open.' }
  })

  on('command.run', { command: 'mods' }, async $ => {
    await openHub($, 'mods')
    return { text: 'Mods open.' }
  })

  // While Adjust is on, the wheel over the pane moves the Shape bar instead of the page.
  on('ui.scroll', { requestId: HUB_PANE }, async ($, e, next) => {
    if (!(await read($, sliding)) || (await read($, hubTab)) !== 'mods' || e.origin.kind !== 'person') return next(e)
    await setWords($, briefWords() - Math.sign(e.by) * Math.max(1, Math.round(Math.abs(e.by))) * STEP)
    return {}
  })

  on('ui.render', { component: 'Pane', requestId: HUB_PANE }, async ($, e) => {
    noteViewport(e)
    const ctx = makeCtx($, e)
    const { Box } = ctx.els
    const tab = await read($, hubTab)
    const body = tab === 'helpers' ? await renderHelpersTab($, ctx) : tab === 'mods' ? renderModsTab($, ctx, await read($, sliding)) : await renderTasksTab($, ctx)
    if (ctx.isWidget) return body
    const paint = ctx.isDesk ? { minHeight: '100%', paddingX: 1, paddingY: 1 } : {}
    return (
      <Box flexDirection="column" gap={1} {...paint}>
        {tabStrip($, ctx, tab)}
        {body}
      </Box>
    )
  })
}
