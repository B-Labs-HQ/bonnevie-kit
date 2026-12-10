import { expect, mock, test } from 'claude-code/testing'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any
type World = { keepAutoOpen?: boolean; json?: string; opened: string[]; surface: 'desktop' | 'terminal'; files?: Record<string, string>; ran?: string[][] }

const HOME = '/Users/test'
const SW = `${HOME}/.claude/mods/switches.json`

function engine(on: Any, w: World) {
  if (!w.keepAutoOpen) w.json = JSON.stringify({ autoopen: false, ...(w.json ? JSON.parse(w.json) : {}) })
  on('session.start', async (_: unknown, e: { cwd: string }) => ({ cwd: e.cwd }) as never)
  on('command.register', async () => ({ value: undefined }) as never)
  on('tool.register', async () => ({ value: { tool: 'x' } }) as never)
  on('env.get', async (_: unknown, e: { name: string }) => ({ value: e.name === 'HOME' ? HOME : undefined }) as never)
  on('fs.exists', async (_: unknown, e: { path: string }) => ({ value: e.path === SW && w.json !== undefined }) as never)
  on('fs.read', async (_: unknown, e: { path: string }) => {
    if (e.path === SW && w.json !== undefined) return { value: w.json } as never
    if (w.files && e.path in w.files) return { value: w.files[e.path] } as never
    throw new Error(`ENOENT ${e.path}`)
  })
  on('fs.write', async (_: unknown, e: { path: string; text: string }) => {
    if (e.path === SW) w.json = e.text
    else if (w.files) w.files[e.path] = e.text
    return { value: undefined } as never
  })
  on('session.id', async () => ({ value: 'sid1' }) as never)
  on('session.surfaces', async () => ({ value: [w.surface] }) as never)
  on('ui.open', async (_: unknown, e: { id: string }) => {
    w.opened.push(e.id)
    return { value: { isPlaced: true } } as never
  })
  on('store.get', async () => ({ value: undefined }) as never)
  on('store.set', async () => ({ value: undefined }) as never)
  on('tool.call', async () => ({ result: 'ok' }) as never)
  on('command.run', async () => ({ text: '' }) as never)
  on('process.run', async (_: unknown, e: { argv: string[] }) => {
    ;(w.ran ??= []).push([...e.argv])
    return { value: { exitCode: 0, stdout: '', stderr: '' } } as never
  })
}

const PANE = (placement = 'dock') =>
  ({ title: 'BonnevieLabs', isFocused: false, bodyColumns: 60, placement, scroll: { offset: 0, bodyRows: 60 }, view: {} }) as never
const START = (surface: 'desktop' | 'terminal') => ({ cwd: '/w', surface, isInteractive: true }) as never
const mountPane = ($: Any, surface: 'desktop' | 'terminal', placement = 'dock') =>
  $.ui.mount({ plugin: 'bonnevie-kit', surface, component: 'Pane', requestId: 'bonnevie', props: PANE(placement) })
const sw = (w: World) => (w.json ? (JSON.parse(w.json) as Record<string, unknown>) : {})

for (const surface of ['desktop', 'terminal'] as const) {
  test(`/kit opens the pane; the tab strip switches tabs (${surface})`, async ($, on) => {
    const w: World = { opened: [], surface }
    engine(on, w)
    mock.clock(on)
    await $.session.start(START(surface))
    const r = (await $.command.run({ command: 'kit', args: '' } as never)) as { text?: string }
    expect(r.text).toContain('BonnevieLabs')
    expect(w.opened).toEqual(['bonnevie'])

    const pane = await mountPane($, surface)
    for (const key of ['tab:tasks', 'tab:helpers', 'tab:mods']) expect(await pane.find({ key }), key).toBeDefined()
    expect(await pane.find({ type: 'Text', text: /^BonnevieLabs™ Kit/ }), 'the name and version, top right').toBeDefined()
    expect(await pane.find({ type: 'Text', text: 'No to-do list yet.' }), 'Tasks first').toBeDefined()
    await pane.press({ key: 'tab:helpers' })
    expect(await pane.find({ type: 'Text', text: 'No helpers yet.' })).toBeDefined()
    await pane.press({ key: 'tab:mods' })
    expect(await pane.find({ key: 'tasks:on' })).toBeDefined()
  })

  test(`Mods tab: every setting shows all its options, the current one lit, and writes the shared switch file (${surface})`, async ($, on) => {
    const w: World = { opened: [], surface }
    engine(on, w)
    mock.clock(on)
    await $.session.start(START(surface))
    await $.command.run({ command: 'mods', args: '' } as never)
    const pane = await mountPane($, surface)
    const label = async (key: string) => (await pane.find({ key }))?.props.label
    const val = async (key: string) => (await pane.find({ key }))?.props.value

    expect(await label('tasks:on'), 'a switch, on').toBe('On')
    // Miggy's defaults (2026-12-10): Think and Phone Alerts start off, everything else on.
    expect(await label('think:on'), 'Think starts off').toBe('Off')
    expect(await label('ping:on'), 'Phone Alerts start off').toBe('Off')
    for (const id of ['helpers', 'handoff', 'brief', 'rules', 'cacheclock', 'screenshare', 'updates']) expect(await label(`${id}:on`), id).toBe('On')
    await pane.press({ key: 'think:on' })
    expect(sw(w).think, 'turning on an off-by-default mod is stored').toBe(true)
    await pane.press({ key: 'think:on' })
    expect(sw(w).think, 'back to its default, nothing stored').toBeUndefined()
    expect(await pane.find({ key: 'tasks:auto' }), 'settings stay folded until the name is clicked').toBeUndefined()
    await pane.press({ key: 'tasks:open' })
    expect(await label('tasks:auto'), 'Auto: on').toBe('On')
    expect(await label('tasks:hidden'), 'shown above the reply box by default').toBe('On')
    await pane.press({ key: 'cacheclock:open' })
    expect(await pane.find({ key: 'tasks:auto' }), 'one mod open at a time').toBeUndefined()
    expect(await label('cacheclock:hidden'), 'the cache clock is shown by default').toBe('On')
    await pane.press({ key: 'cacheclock:open' })
    expect(await pane.find({ key: 'cacheclock:hidden' }), 'a second click folds it').toBeUndefined()
    expect(await pane.find({ key: 'screenshare:auto' }), 'no Auto where it has none').toBeUndefined()
    await pane.press({ key: 'tasks:open' })
    expect(await pane.find({ type: 'Text', text: 'Auto' })).toBeDefined()
    expect(await pane.find({ type: 'Text', text: 'Polishes short prompts, structures long ones.' }), 'the short line waits for ?').toBeUndefined()
    await pane.press({ key: 'brief:help' })
    expect(await pane.find({ type: 'Text', text: 'Polishes short prompts, structures long ones.' }), '? shows it beside the name').toBeDefined()
    await pane.press({ key: 'brief:help' })
    expect(await pane.find({ type: 'Text', text: 'Polishes short prompts, structures long ones.' }), 'a second click hides it').toBeUndefined()
    expect(await pane.findAll({ type: 'Text', text: 'Uses a few tokens' }), 'Think, Handoff, Refine, Lessons say they use a few tokens').toHaveLength(4)
    expect(await pane.find({ type: 'Text', text: 'Saves tokens' }), 'Cache Clock says it saves them').toBeDefined()

    await pane.press({ key: 'tasks:on' })
    expect(sw(w).tasks).toBe(false)
    expect(await label('tasks:on')).toBe('Off')
    expect(await pane.find({ key: 'tasks:auto' }), 'an off feature shows no settings').toBeUndefined()
    await pane.press({ key: 'tasks:on' })
    expect(sw(w).tasks).toBeUndefined()

    await pane.press({ key: 'helpers:open' })

    await pane.press({ key: 'helpers:auto' })
    expect(sw(w)['helpers:mode']).toBe('manual')
    expect(await label('helpers:auto')).toBe('Off')
    expect(await pane.find({ type: 'Text', text: 'Waits until you type /helpers.' }), 'off says what it waits for').toBeDefined()
    await pane.press({ key: 'helpers:hidden' })
    expect(sw(w)['helpers:hidden']).toBe(true)
    await pane.press({ key: 'helpers:auto' })
    expect(sw(w)['helpers:mode']).toBeUndefined()

    // Choices: a dropdown each, what the current one means under it.
    await pane.press({ key: 'handoff:open' })
    expect(await val('handoff:after'), 'keeps the session by default').toBe('keep')
    await pane.select({ key: 'handoff:after', value: 'replace' })
    expect(sw(w)['handoff:after']).toBe('replace')
    expect(await pane.find({ type: 'Text', text: /reopens with claude --resume/ })).toBeDefined()
    await pane.select({ key: 'handoff:after', value: 'keep' })
    expect(sw(w)['handoff:after'], 'back to the default, nothing stored').toBeUndefined()

    await pane.press({ key: 'cacheclock:open' })
    expect(await val('cacheclock:keepwarm')).toBe('buttons')
    await pane.select({ key: 'cacheclock:keepwarm', value: 'auto' })
    expect(sw(w)['cacheclock:keepwarm']).toBe('auto')
    expect(await pane.find({ type: 'Text', text: /Stops before it costs more than going cold/ }), 'the warning sits with Always').toBeDefined()
    await pane.select({ key: 'cacheclock:keepwarm', value: 'off' })
    expect(sw(w)['cacheclock:keepwarm']).toBe('off')
  })

  test(`/tasks and /helpers open on their tab; off replies the off line (${surface})`, async ($, on) => {
    const w: World = { json: JSON.stringify({ helpers: false }), opened: [], surface }
    engine(on, w)
    mock.clock(on)
    await $.session.start(START(surface))
    const off = (await $.command.run({ command: 'helpers', args: '' } as never)) as { text?: string }
    expect(off.text).toBe('Helpers is off. Turn it on in the Mods tab.')
    expect(w.opened).toEqual([])
    await $.command.run({ command: 'todo', args: '' } as never)
    expect(w.opened).toEqual(['bonnevie'])
    const pane = await mountPane($, surface)
    expect(await pane.find({ type: 'Text', text: 'No to-do list yet.' })).toBeDefined()
    await pane.press({ key: 'tab:helpers' })
    expect(await pane.find({ type: 'Text', text: 'Helpers is off. Turn it on in the Mods tab.' })).toBeDefined()
  })
}

test('desktop and terminal: the pane paints no background of its own, so it follows light and dark', async ($, on) => {
  const w: World = { opened: [], surface: 'desktop' }
  engine(on, w)
  mock.clock(on)
  await $.session.start(START('desktop'))
  const desk = await mountPane($, 'desktop')
  expect(((await desk.drawn()) as { props: Record<string, unknown> }).props.backgroundColor).toBeUndefined()
  await desk.unmount()
  const term = await mountPane($, 'terminal')
  expect(((await term.drawn()) as { props: Record<string, unknown> }).props.backgroundColor).toBeUndefined()
})

test('desktop widget: a glance with no tab strip', async ($, on) => {
  const w: World = { opened: [], surface: 'desktop' }
  engine(on, w)
  mock.clock(on)
  await $.session.start(START('desktop'))
  await $.command.run({ command: 'mods', args: '' } as never)
  const pane = await mountPane($, 'desktop', 'widget')
  expect(await pane.find({ key: 'tab:tasks' })).toBeUndefined()
  expect(await pane.find({ type: 'Text', text: /of 11 on/ })).toBeDefined()
})

test('open on start: a new chat opens the pane by itself (desktop)', async ($, on) => {
  const w: World = { opened: [], surface: 'desktop', keepAutoOpen: true }
  engine(on, w)
  mock.clock(on)
  await $.session.start(START('desktop'))
  expect(w.opened).toEqual(['bonnevie'])
})

test('open on start off in the Mods tab: the pane stays shut (desktop)', async ($, on) => {
  const w: World = { opened: [], surface: 'desktop', keepAutoOpen: true, json: JSON.stringify({ autoopen: false }) }
  engine(on, w)
  mock.clock(on)
  await $.session.start(START('desktop'))
  expect(w.opened).toEqual([])
})

test('Structure-from bar: − and + step 10 words, saved; the number is plain text (desktop)', async ($, on) => {
  const w: World = { opened: [], surface: 'desktop' }
  engine(on, w)
  mock.clock(on)
  await $.session.start(START('desktop'))
  await $.command.run({ command: 'mods', args: '' } as never)
  const pane = await mountPane($, 'desktop')
  await pane.press({ key: 'brief:open' })
  expect(await pane.find({ type: 'Text', text: '150 words' }), 'default 150').toBeDefined()
  await pane.press({ key: 'brief-words-up' })
  expect(sw(w)['brief:words']).toBe(160)
  expect(await pane.find({ type: 'Text', text: '160 words' })).toBeDefined()
  for (let i = 0; i < 3; i++) await pane.press({ key: 'brief-words-down' })
  expect(sw(w)['brief:words']).toBe(130)
  expect(await pane.find({ key: 'brief-words-adjust' }), 'no wheel button: the pane wheel only scrolls').toBeUndefined()
})

test('your mods, Make your own mod, and credited community mods (desktop)', async ($, on) => {
  const WS = `${HOME}/.claude/mods/workshop`
  const files: Record<string, string> = {
    [`${WS}/.claude-plugin/marketplace.json`]: JSON.stringify({ name: 'my-mods', plugins: [{ name: 'focus-timer', description: 'A quiet focus timer.', source: './plugins/focus-timer' }] }),
    [`${HOME}/.claude/plugins/marketplaces/bonnevielabs/.claude-plugin/marketplace.json`]: JSON.stringify({
      name: 'bonnevielabs',
      plugins: [
        { name: 'bonnevie-kit', source: './plugins/bonnevie-kit' },
        { name: 'tab-namer', description: 'Names chats.', source: './community/tab-namer', author: { name: 'ana' } },
      ],
    }),
  }
  const w: World = { opened: [], surface: 'desktop', files }
  engine(on, w)
  mock.clock(on)
  await $.session.start(START('desktop'))
  await $.command.run({ command: 'mods', args: '' } as never)
  const pane = await mountPane($, 'desktop')
  expect(await pane.find({ type: 'Text', text: 'Your mods' })).toBeDefined()
  expect(await pane.find({ type: 'Text', text: 'Focus Timer ▸' }), 'named from its slug').toBeDefined()
  await pane.press({ key: 'user:focus-timer:on' })
  expect(sw(w)['user:focus-timer'], 'off is stored for the mod to read').toBe(0)
  await pane.press({ key: 'user:focus-timer:open' })
  await pane.press({ key: 'user:focus-timer:share-btn' })
  const links = () => (w.ran ?? []).map(a => a.at(-1) ?? '')
  expect(decodeURIComponent(links().at(-1)!), 'Share opens a chat that follows the guide').toContain('Share my mod "focus-timer"')

  expect(await pane.find({ type: 'Text', text: 'Community' })).toBeDefined()
  expect(await pane.find({ type: 'Text', text: 'by @ana' }), 'credit to whoever made it').toBeDefined()
  expect(await pane.find({ type: 'Text', text: 'Bonnevie Kit' }), 'the kit itself is not listed').toBeUndefined()
  await pane.press({ key: 'community:tab-namer:install' })
  expect(decodeURIComponent(links().at(-1)!)).toContain('claude plugin install tab-namer@bonnevielabs')

  await pane.press({ key: 'workshop:make-btn' })
  expect(files[`${WS}/GUIDE.md`], 'the guide is written for the building chat').toContain('## Sharing')
  expect(decodeURIComponent(links().at(-1)!)).toContain('Read GUIDE.md in this folder first')
})
