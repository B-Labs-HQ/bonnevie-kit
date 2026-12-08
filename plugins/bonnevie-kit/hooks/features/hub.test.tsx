import { expect, mock, test } from 'claude-code/testing'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any
type World = { keepAutoOpen?: boolean; json?: string; opened: string[]; surface: 'desktop' | 'terminal' }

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
    throw new Error(`ENOENT ${e.path}`)
  })
  on('fs.write', async (_: unknown, e: { path: string; text: string }) => {
    if (e.path === SW) w.json = e.text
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
    expect(await pane.find({ type: 'Text', text: 'No to-do list yet.' }), 'Tasks first').toBeDefined()
    await pane.press({ key: 'tab:helpers' })
    expect(await pane.find({ type: 'Text', text: 'No helpers yet.' })).toBeDefined()
    await pane.press({ key: 'tab:mods' })
    expect(await pane.find({ key: 'tasks:on' })).toBeDefined()
  })

  test(`Mods tab: buttons are labelled by state and flip the shared switch file (${surface})`, async ($, on) => {
    const w: World = { opened: [], surface }
    engine(on, w)
    mock.clock(on)
    await $.session.start(START(surface))
    await $.command.run({ command: 'mods', args: '' } as never)
    const pane = await mountPane($, surface)

    expect((await pane.find({ key: 'tasks:on' }))?.props.label).toBe('On')
    expect((await pane.find({ key: 'tasks:mode' }))?.props.label).toBe('Auto')
    expect((await pane.find({ key: 'tasks:hidden' }))?.props.label).toBe('Shown')
    expect((await pane.find({ key: 'cacheclock:hidden' }))?.props.label, 'hidden by default').toBe('Hidden')
    expect(await pane.find({ key: 'screenshare:mode' }), 'no mode switch where it has none').toBeUndefined()
    expect((await pane.find({ key: 'tasks:on' }))?.props.variant).toBe('secondary')

    await pane.press({ key: 'tasks:on' })
    expect(sw(w).tasks).toBe(false)
    expect((await pane.find({ key: 'tasks:on' }))?.props.label).toBe('Off')
    await pane.press({ key: 'tasks:on' })
    expect(sw(w).tasks).toBeUndefined()

    await pane.press({ key: 'helpers:mode' })
    expect(sw(w)['helpers:mode']).toBe('manual')
    expect((await pane.find({ key: 'helpers:mode' }))?.props.label).toBe('Manual')
    await pane.press({ key: 'helpers:hidden' })
    expect(sw(w)['helpers:hidden']).toBe(true)
    expect((await pane.find({ key: 'helpers:hidden' }))?.props.label).toBe('Hidden')

    // Choices: one button each, labelled by the value, stepping through the values.
    expect((await pane.find({ key: 'handoff:after:step' }))?.props.label, 'keeps the chat by default').toBe('Keep this chat')
    await pane.press({ key: 'handoff:after:step' })
    expect(sw(w)['handoff:after']).toBe('replace')
    expect((await pane.find({ key: 'handoff:after:step' }))?.props.label).toBe('Replace this chat')
    expect(await pane.find({ type: 'Text', text: /claude --resume brings it back/ }), 'each value says what it does').toBeDefined()
    await pane.press({ key: 'handoff:after:step' })
    expect(sw(w)['handoff:after'], 'back to the default, nothing stored').toBeUndefined()

    expect((await pane.find({ key: 'cacheclock:keepwarm:step' }))?.props.label).toBe('Buttons')
    await pane.press({ key: 'cacheclock:keepwarm:step' })
    expect(sw(w)['cacheclock:keepwarm']).toBe('auto')
    expect(await pane.find({ type: 'Text', text: /past that, keeping warm costs more than going cold once/ }), 'the warning sits with Auto').toBeDefined()
    await pane.press({ key: 'cacheclock:keepwarm:step' })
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
  expect(await pane.find({ type: 'Text', text: /of 10 on/ })).toBeDefined()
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
