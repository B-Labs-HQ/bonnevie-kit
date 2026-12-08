// Feature: hub. The one pane (id `bonnevie`, title `BonnevieLabs`) with three tabs,
// Tasks · Helpers · Mods, in the glass look; the Mods tab; /kit /tasks /helpers /mods.
// Spec: docs/DESIGN.md ("How it works", "The look").
import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'
import type { On } from '../kit/on'
import { FEATURES } from '../kit/features'
import type { Feature } from '../kit/features'
import { choice, flip, isHidden, isManual, isOn, refreshSwitches, stepChoice } from '../kit/config'
import { ACCENT_TEXT, GLASS_BG, GLASS_EDGE } from '../kit/brand'
import { HUB_PANE, card, ink, makeCtx, mark, mayAutoOpen, muted, noteViewport, openHub } from '../kit/ui'
import type { HubTab, TabCtx } from '../kit/ui'
import { renderTasksTab } from './tasks'
import { renderHelpersTab } from './helpers'

// The validator reads state sources bound in this file, so the hub binds its own refs.
const hubTab = atom({ plugin: 'bonnevie-kit', key: 'hubTab' } as const, 'tasks' as HubTab)
const tasksSummoned = atom({ plugin: 'bonnevie-kit', key: 'tasksSummoned' } as const, false)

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
        const label = (
          <Button key={`tab:${t.id}`} plain onPress={press}>
            <Text size="footnote" weight="medium" color={ACCENT_TEXT}>
              {t.label}
            </Text>
          </Button>
        )
        // The current tab is a glass pill on desktop; on the terminal, silver text.
        return ctx.isDesk ? (
          <Box backgroundColor={GLASS_BG} borderStyle="round" borderColor={GLASS_EDGE} paddingX={2}>
            {label}
          </Box>
        ) : (
          label
        )
      })}
     </Box>
     {mark(ctx.els, 24)}
    </Box>
  )
}

// ---- the Mods tab -----------------------------------------------------------------

function modRow($: EngineInterface, ctx: TabCtx, f: Feature) {
  const { Box, Button, Text } = ctx.els
  const on = isOn(f.id)
  return (
    <Box key={`mod-${f.id}`} flexDirection="column" gap={0}>
      <Box flexDirection="row" alignItems="center" justifyContent="space-between" gap={1}>
        <Text size="footnote" weight="medium" {...(on ? ink(ctx.isDesk) : muted(ctx.isDesk))}>
          {f.title}
        </Text>
        <Text size="caption" {...muted(ctx.isDesk)}>
          {f.command}
        </Text>
      </Box>
      <Text size="footnote" wrap="wrap" {...muted(ctx.isDesk)}>
        {f.what}
      </Text>
      <Box flexDirection="row" gap={1} marginTop={ctx.isDesk ? 1 : 0}>
        <Button key={`${f.id}:on`} variant="secondary" label={on ? 'On' : 'Off'} onPress={() => flip($, f.id, 'on')} />
        {f.hasMode && <Button key={`${f.id}:mode`} variant="secondary" label={isManual(f.id) ? 'Manual' : 'Auto'} onPress={() => flip($, f.id, 'mode')} />}
        {f.hasHide && <Button key={`${f.id}:hidden`} variant="secondary" label={isHidden(f.id) ? 'Hidden' : 'Shown'} onPress={() => flip($, f.id, 'hidden')} />}
      </Box>
      {(f.choices ?? []).map(c => {
        const now = choice(f.id, c)
        const v = c.values.find(x => x.value === now)
        return (
          <Box key={`${f.id}:${c.key}`} flexDirection="column" gap={0} marginTop={ctx.isDesk ? 1 : 0}>
            <Box flexDirection="row" alignItems="center" gap={1}>
              <Text size="footnote" {...muted(ctx.isDesk)}>
                {c.title}
              </Text>
              <Button key={`${f.id}:${c.key}:step`} variant="secondary" label={v?.label ?? now} onPress={() => stepChoice($, f.id, c)} />
            </Box>
            <Text size="caption" wrap="wrap" {...muted(ctx.isDesk)}>
              {v?.note ?? ''}
            </Text>
          </Box>
        )
      })}
    </Box>
  )
}

/** The Mods tab: every feature with its switches. The label of each button is its state. */
export function renderModsTab($: EngineInterface, ctx: TabCtx) {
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
    <Box flexDirection="column" gap={1}>
      {FEATURES.map(f => modRow($, ctx, f))}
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

  on('ui.render', { component: 'Pane', requestId: HUB_PANE }, async ($, e) => {
    noteViewport(e)
    const ctx = makeCtx($, e)
    const { Box } = ctx.els
    const tab = await read($, hubTab)
    const body = tab === 'helpers' ? await renderHelpersTab($, ctx) : tab === 'mods' ? renderModsTab($, ctx) : await renderTasksTab($, ctx)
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
