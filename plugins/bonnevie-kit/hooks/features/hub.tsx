// Feature: hub. The one pane (id `bonnevie`, title `BonnevieLabs`) with three tabs,
// Tasks · Helpers · Mods, in the glass look; the Mods tab; /kit /tasks /helpers /mods.
// Spec: docs/DESIGN.md ("How it works", "The look").
import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'
import type { On } from '../kit/on'
import { FEATURES } from '../kit/features'
import type { Feature } from '../kit/features'
import { choice, isHidden, isManual, isOn, refreshSwitches, setChoice, setNumber, setSwitch } from '../kit/config'
import { ACCENT_TEXT, SWITCH_ON, dividerSvg, hairlineText, sliderSvg, switchSvg } from '../kit/brand'
import { WORDS_DEFAULT, WORDS_KEY, WORDS_MAX, briefWords } from './brief'
import { HUB_PANE, card, ink, makeCtx, mark, mayAutoOpen, muted, noteViewport, openHub, segmented } from '../kit/ui'
import type { HubTab, TabCtx } from '../kit/ui'
import { renderTasksTab } from './tasks'
import { designOffice, renderHelpersTab } from './helpers'
import { POLISH_KEY, polishOn } from './polish'
import { installMod, makeMod, modLists, setUserMod, shareMod, userKey, userModOn } from './workshop'
import type { ModEntry } from './workshop'

// The validator reads state sources bound in this file, so the hub binds its own refs.
const hubTab = atom({ plugin: 'bonnevie-kit', key: 'hubTab' } as const, 'tasks' as HubTab)
const tasksSummoned = atom({ plugin: 'bonnevie-kit', key: 'tasksSummoned' } as const, false)
/** The Shape bar takes the mouse wheel while this is on (its Adjust button). */
const sliding = atom({ plugin: 'bonnevie-kit', key: 'briefSliding' } as const, false)
const STEP = 10
/** Whether the pane was last drawn on a desktop surface (the focus hook has no surface of its own). */
let paneDesk = false
/** Which feature's ? is open ('' for none); one at a time. */
const helpFor = atom({ plugin: 'bonnevie-kit', key: 'modsHelp' } as const, '')
/** Which mod's settings are folded out ('' for none); one at a time. */
const modsOpen = atom({ plugin: 'bonnevie-kit', key: 'modsOpen' } as const, '')
/** Whether a mod has anything to fold out besides its main switch. */
const hasSettings = (f: Feature) => f.hasMode || f.hasHide || (f.choices?.length ?? 0) > 0 || f.id === 'brief'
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

function tabStrip($: EngineInterface, ctx: TabCtx, current: HubTab, version: string) {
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
        const lit = (
          <Button key={`tab:${t.id}`} label={t.label} plain onPress={press}>
            <Text size="footnote" weight="medium" color={ACCENT_TEXT}>
              {t.label}
            </Text>
          </Button>
        )
        // Desktop: the current tab is the surface's own rounded button.
        return ctx.isDesk ? <Button key={`tab:${t.id}`} label={t.label} variant="secondary" onPress={press} /> : lit
      })}
     </Box>
     {/* Top right, quiet: the mark (16px, drawn from 80px so it stays sharp), then the kit's name and version at caption size (Miggy 2026-12-10:
         "logo on the left, the text on the right... smaller to match... keep it chill"). */}
     <Box key="kit-sign" flexDirection="row" alignItems="center" gap={1}>
      {mark(ctx.els, 16)}
      <Text size="caption" {...muted(ctx.isDesk)}>
        BonnevieLabs™ Kit{version ? ` ${version}` : ''}
      </Text>
     </Box>
    </Box>
  )
}

// ---- the kit's version ------------------------------------------------------------------

let kitVersion = ''
/** The kit's own version, from its plugin.json, read once. */
async function readVersion($: EngineInterface) {
  if (kitVersion) return kitVersion
  try {
    const j = JSON.parse(String(await $.fs.read(`${$.plugin.root}/.claude-plugin/plugin.json`))) as { version?: string }
    kitVersion = typeof j.version === 'string' ? j.version : ''
  } catch {
    kitVersion = ''
  }
  return kitVersion
}

// ---- the Mods tab -----------------------------------------------------------------

/** One setting under a feature: its name on the left, its control on the right edge, as a settings list reads. */
function settingRow(ctx: TabCtx, key: string, title: string, control: unknown) {
  const { Box, Text } = ctx.els
  return (
    <Box key={`${key}:row`} flexDirection="row" alignItems="center" justifyContent="space-between" gap={1}>
      <Text size="footnote" wrap="truncate-end" {...muted(ctx.isDesk)}>
        {title}
      </Text>
      {control as never}
    </Box>
  )
}

/** A native dropdown for a setting: one compact control whatever the number of options, drawn by the surface. */
function picker(ctx: TabCtx, key: string, options: readonly { value: string; label: string }[], value: string, pick: (v: string) => unknown) {
  const { Select } = ctx.els as unknown as { Select: (p: Record<string, unknown>) => never }
  return <Select key={key} options={options.map(o => ({ value: o.value, label: o.label }))} value={value} onSelect={(v: string) => pick(v)} />
}

/**
 * One feature: its name, command and On/Off on the first line, one short line on what it
 * does, then its settings (only while it is on). Every setting shows all its options, so
 * nothing reads as a state that is really a choice.
 */
type C = (p: Record<string, unknown>) => never

/** An Apple-style switch. Desktop: the drawn switch with a press target laid over it; the terminal: On / Off text. */
function toggle(ctx: TabCtx, key: string, on: boolean, flip: () => unknown) {
  const { Box, Button, Text, Svg } = ctx.els as unknown as { Box: C; Button: C; Text: C; Svg?: C }
  if (!ctx.isDesk || !Svg)
    return (
      <Button key={key} plain label={on ? 'On' : 'Off'} onPress={flip}>
        <Text color={on ? SWITCH_ON : undefined} dimColor={!on}>
          {on ? '● On' : '○ Off'}
        </Text>
      </Button>
    )
  return (
    <Box key={`${key}:switch`} flexDirection="row">
      <Svg source={switchSvg(on)} alt={on ? 'On' : 'Off'} width={30} height={18} />
      <Box position="absolute" top={0} left={0}>
        <Button key={key} plain label={on ? 'On' : 'Off'} onPress={flip}>
          <Text>{'\u2003\u2003'}</Text>
        </Button>
      </Box>
    </Box>
  )
}

function modRow($: EngineInterface, ctx: TabCtx, f: Feature, slidingNow = false, helpOpen = '', openId = '') {
  const { Box, Button, Text } = ctx.els
  const on = isOn(f.id)
  // One row per mod; its settings fold out under it when its name is clicked, one mod at a time, so the tab fits
  // without scrolling (Miggy 2026-12-10 chose this over separate pages).
  const open = on && openId === f.id
  // One control per row, its label saying what that control does (Miggy 2026-12-10: "every switch its own row";
  // a switch beside "Auto" read as turning Auto on, and "Show above reply box" read as a description).
  const rows: unknown[] = []
  const caption = (key: string, text: string) => (
    <Box key={key} flexDirection="row" width="100%">
      <Text size="caption" wrap="wrap" {...muted(ctx.isDesk)}>
        {text}
      </Text>
    </Box>
  )
  if (open && f.hasMode)
    rows.push(settingRow(ctx, `${f.id}:auto`, 'Auto', toggle(ctx, `${f.id}:auto`, !isManual(f.id), () => setSwitch($, f.id, 'mode', !isManual(f.id)))))
  if (open && f.hasMode && isManual(f.id)) rows.push(caption(`${f.id}:auto-note`, `Waits until you type ${f.command}.`))
  if (open && f.hasHide)
    rows.push(settingRow(ctx, `${f.id}:hidden`, 'Pin above prompt', toggle(ctx, `${f.id}:hidden`, !isHidden(f.id), () => setSwitch($, f.id, 'hidden', !isHidden(f.id)))))
  if (open)
    for (const c of f.choices ?? []) {
      const now = choice(f.id, c)
      rows.push(settingRow(ctx, `${f.id}:${c.key}`, c.title, picker(ctx, `${f.id}:${c.key}`, c.values, now, v => setChoice($, f.id, c, v))))
      const note = c.values.find(x => x.value === now)?.note
      if (note) rows.push(caption(`${f.id}:${c.key}-note`, note))
    }
  // Helpers: a button that opens a new chat to restyle the office (Miggy 2026-12-10: "a button that starts a new
  // session with the appropriate tools and the appropriate design taste that can help the user design the office").
  if (open && f.id === 'helpers') {
    const { Button } = ctx.els
    rows.push(settingRow(ctx, 'helpers:design', 'Office', <Button key="helpers:design-btn" label="Design your office" variant="secondary" onPress={() => designOffice($, ctx.e.surface)} />))
  }
  // Refine: Polish below the word bar, Structure from it (Miggy 2026-12-10: "from 0 to X amount of words, it just
  // polishes the prompt... if it's longer, then it needs to structure it").
  if (open && f.id === 'brief') {
    rows.push(settingRow(ctx, 'brief:polish', 'Polish short prompts', toggle(ctx, 'brief:polish', polishOn(), () => setNumber($, POLISH_KEY, polishOn() ? 0 : 1, 0, 0, 1))))
    rows.push(settingRow(ctx, 'brief:words', 'Structure from', wordsBar($, ctx, slidingNow)))
  }
  return (
    <Box key={`mod-${f.id}`} flexDirection="column" gap={ctx.isDesk ? 'sm' : 0}>
      <Box flexDirection="row" alignItems="center" justifyContent="space-between" gap={1}>
        {/* The name, a plain ?, and on a click the short line beside the name, on the same row
            (Miggy 2026-12-10: "the text appears beside the name of the mod ... it doesnt change the size"). */}
        <Box flexDirection="row" alignItems="center" gap={1}>
          {on && hasSettings(f) ? (
            <Button key={`${f.id}:open`} plain label={f.title} onPress={() => update($, modsOpen, x => (x === f.id ? '' : f.id))}>
              <Text size="footnote" weight="medium" {...ink(ctx.isDesk)}>
                {`${f.title} ${open ? '▾' : '▸'}`}
              </Text>
            </Button>
          ) : (
            <Text size="footnote" weight="medium" {...(on ? ink(ctx.isDesk) : muted(ctx.isDesk))}>
              {f.title}
            </Text>
          )}
          <Button key={`${f.id}:help`} plain dimColor={helpOpen !== f.id} label="?" onPress={() => update($, helpFor, x => (x === f.id ? '' : f.id))} />
          {/* Beside the ?, short and calm: "Uses a few tokens" in grey (red read as alarming, Miggy 2026-12-10: "any
              wording that conveys it's a small amount"); green "Saves tokens" for Cache Clock. */}
          {f.tokens ? (
            <Text key={`${f.id}:tokens`} size="caption" {...(f.tokens === 'uses' ? muted(ctx.isDesk) : { color: SWITCH_ON })}>
              {f.tokens === 'uses' ? 'Uses a few tokens' : 'Saves tokens'}
            </Text>
          ) : null}
          {helpOpen === f.id ? (
            <Text key={`${f.id}:help-text`} size="caption" wrap="truncate-end" {...muted(ctx.isDesk)}>
              {f.what}
            </Text>
          ) : null}
        </Box>
        {toggle(ctx, `${f.id}:on`, on, () => setSwitch($, f.id, 'on', !on))}
      </Box>
      {rows.length ? (
        <Box flexDirection="column" gap={ctx.isDesk ? 'sm' : 0} paddingLeft={2}>
          {rows as never}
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
    <Svg key="brief-words-track" source={sliderSvg(96, frac)} alt={`${v} words`} width={96} height={12} />
  ) : (
    (() => {
      const [a, b] = hairlineText(12, frac)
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
      <Text key="brief-words-value" size="footnote" tabular wrap="truncate-end" {...muted(ctx.isDesk)}>
        {v === 0 ? 'never' : `${v} words`}
      </Text>
    </Box>
  )
}

/** The Mods tab: every feature with its settings. */
export function renderModsTab($: EngineInterface, ctx: TabCtx, slidingNow = false, helpOpen = '', openId = '', lists?: ModLists) {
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
    // No gaps: eleven one-row mods plus their dividers and one open mod fit the pane with no scrolling at all.
    <Box flexDirection="column" gap={ctx.isDesk ? 'sm' : 0}>
      {FEATURES.flatMap((f, i) => {
        const row = modRow($, ctx, f, slidingNow, helpOpen, openId)
        if (i === 0) return [row]
        // A thin line between mods (desktop), clipped to the pane's width.
        const { Box: B, Svg: S } = ctx.els as unknown as { Box: C; Svg?: C }
        return ctx.isDesk && S
          ? [
              <B key={`div-${f.id}`} width="100%" height={1} overflow="hidden">
                <S source={dividerSvg()} alt="" width={2000} height={1} />
              </B>,
              row,
            ]
          : [row]
      })}
      {workshopRows($, ctx, helpOpen, openId, lists) as never}
    </Box>,
    'mods-card',
  )
}

type ModLists = { mine: ModEntry[]; community: ModEntry[] }

/** A thin line between sections (desktop) or nothing (terminal). */
function divider(ctx: TabCtx, key: string) {
  const { Box: B, Svg: S } = ctx.els as unknown as { Box: C; Svg?: C }
  return ctx.isDesk && S ? (
    <B key={key} width="100%" height={1} overflow="hidden">
      <S source={dividerSvg()} alt="" width={2000} height={1} />
    </B>
  ) : null
}

/**
 * Below the kit's own mods: the person's own (an off switch, and Share when folded out), "Make your own mod", and
 * the community mods BonnevieLabs™ accepted, each credited to whoever made it (Miggy 2026-12-10: "decide whether to
 * include it and give credit to whoever made it"). Decision 0012.
 */
function workshopRows($: EngineInterface, ctx: TabCtx, helpOpen: string, openId: string, lists?: ModLists) {
  const { Box, Button, Text } = ctx.els
  const surface = ctx.e.surface
  const out: unknown[] = [divider(ctx, 'div-mine')]
  const heading = (key: string, text: string) => (
    <Text key={key} size="caption" weight="medium" {...muted(ctx.isDesk)}>
      {text}
    </Text>
  )
  const help = (id: string, what: string) => [
    <Button key={`${id}:help`} plain dimColor={helpOpen !== id} label="?" onPress={() => update($, helpFor, x => (x === id ? '' : id))} />,
    helpOpen === id && what ? (
      <Text key={`${id}:help-text`} size="caption" wrap="truncate-end" {...muted(ctx.isDesk)}>
        {what}
      </Text>
    ) : null,
  ]
  const mine = lists?.mine ?? []
  if (mine.length) out.push(heading('mine-heading', 'Your mods'))
  for (const m of mine) {
    const id = userKey(m.slug)
    const on = userModOn(m.slug)
    const open = openId === id
    out.push(
      <Box key={`mod-${id}`} flexDirection="column" gap={ctx.isDesk ? 'sm' : 0}>
        <Box flexDirection="row" alignItems="center" justifyContent="space-between" gap={1}>
          <Box flexDirection="row" alignItems="center" gap={1}>
            <Button key={`${id}:open`} plain label={m.name} onPress={() => update($, modsOpen, x => (x === id ? '' : id))}>
              <Text size="footnote" weight="medium" {...(on ? ink(ctx.isDesk) : muted(ctx.isDesk))}>
                {`${m.name} ${open ? '▾' : '▸'}`}
              </Text>
            </Button>
            {help(id, m.description) as never}
          </Box>
          {toggle(ctx, `${id}:on`, on, () => setUserMod($, m.slug, !on))}
        </Box>
        {open ? (
          <Box flexDirection="column" paddingLeft={2}>
            {settingRow(ctx, `${id}:share`, 'Share with the community', <Button key={`${id}:share-btn`} label="Share" variant="secondary" onPress={() => shareMod($, m, surface)} />)}
          </Box>
        ) : null}
      </Box>,
    )
  }
  out.push(settingRow(ctx, 'workshop:make', 'Make your own mod', <Button key="workshop:make-btn" label="Start" variant="secondary" onPress={() => makeMod($, surface)} />))
  const community = lists?.community ?? []
  if (community.length) {
    out.push(divider(ctx, 'div-community'), heading('community-heading', 'Community'))
    for (const m of community) {
      const id = `community:${m.slug}`
      out.push(
        <Box key={`mod-${id}`} flexDirection="row" alignItems="center" justifyContent="space-between" gap={1}>
          <Box flexDirection="row" alignItems="center" gap={1}>
            <Text size="footnote" weight="medium" {...ink(ctx.isDesk)}>
              {m.name}
            </Text>
            {m.author ? (
              <Text key={`${id}:by`} size="caption" {...muted(ctx.isDesk)}>
                {`by @${m.author}`}
              </Text>
            ) : null}
            {help(id, m.description) as never}
          </Box>
          <Button key={`${id}:install`} label="Install" variant="secondary" onPress={() => installMod($, m, surface)} />
        </Box>,
      )
    }
  }
  return out.filter(Boolean)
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

  // TEMPORARY: notes each scroll move and passes it on untouched (no awaits), for `/kit trace`.
  // No ui.scroll hook: the Mods tab fits the pane (settings fold out one mod at a time), so there is nothing to
  // scroll and nothing for the desktop to creep. See docs/decisions/0011-mods-fold-out.md.

  // A click on a desktop button also moved the pane's focus ring onto it, and from then on every redraw (about every
  // 2 s) nudged the pane a row back toward that button: the trace showed offset 33, 32, 31... with no input, and a
  // snap back to 32 each time Miggy scrolled to 33 (2026-12-10). On the desktop a click keeps no ring here; the
  // terminal, where Tab and the arrows are how one moves, is untouched.
  on('ui.focus', { requestId: HUB_PANE }, async ($, e, next) => {
    // Denying the move ({}) left the ring on whatever held it before, somewhere up the tab, and the engine scrolled
    // a row toward it on every band redraw until it was in view again (the trace: 33, 32 ... 22, then still). So the
    // ring goes to one of the engine's own stops instead, outside the scrolling body: nothing in the body is held.
    if (paneDesk && e.origin.kind === 'person' && e.element) {
      const { element: _el, plugin: _pl, ...rest } = e
      return next(rest as typeof e)
    }
    return next(e)
  })

  on('ui.render', { component: 'Pane', requestId: HUB_PANE }, async ($, e) => {
    noteViewport(e)
    const ctx = makeCtx($, e)
    const { Box } = ctx.els
    const tab = await read($, hubTab)
    paneDesk = e.surface !== 'terminal'
    const body = tab === 'helpers' ? await renderHelpersTab($, ctx) : tab === 'mods' ? renderModsTab($, ctx, await read($, sliding), await read($, helpFor), await read($, modsOpen), await modLists($)) : await renderTasksTab($, ctx)
    if (ctx.isWidget) return body
    const paint = ctx.isDesk ? { minHeight: '100%', paddingX: 1, paddingY: 1 } : {}
    return (
      <Box flexDirection="column" gap={1} {...paint}>
        {tabStrip($, ctx, tab, await readVersion($))}
        {body}
      </Box>
    )
  })
}
