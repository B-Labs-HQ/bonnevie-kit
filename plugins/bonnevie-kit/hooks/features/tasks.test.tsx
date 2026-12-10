import { expect, mock, test } from 'claude-code/testing'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any
type World = { keepAutoOpen?: boolean; json?: string; files: Record<string, string>; opened: string[]; surface: 'desktop' | 'terminal' }

const HOME = '/Users/test'
const SW = `${HOME}/.claude/mods/switches.json`
const PLAN = 'mcp__bonnevie-kit__plan'

// The engine beneath the plugin: switch file, files, panes, tools.
function engine(on: Any, w: World) {
  if (!w.keepAutoOpen) w.json = JSON.stringify({ autoopen: false, ...(w.json ? JSON.parse(w.json) : {}) })
  on('session.start', async (_: unknown, e: { cwd: string }) => ({ cwd: e.cwd }) as never)
  on('command.register', async () => ({ value: undefined }) as never)
  on('tool.register', async () => ({ value: { tool: 'x' } }) as never)
  on('env.get', async (_: unknown, e: { name: string }) => ({ value: e.name === 'HOME' ? HOME : undefined }) as never)
  on('fs.exists', async (_: unknown, e: { path: string }) => ({ value: e.path === SW ? w.json !== undefined : e.path in w.files }) as never)
  on('fs.read', async (_: unknown, e: { path: string }) => {
    if (e.path === SW && w.json !== undefined) return { value: w.json } as never
    if (e.path in w.files) return { value: w.files[e.path] } as never
    throw new Error(`ENOENT ${e.path}`)
  })
  on('fs.write', async (_: unknown, e: { path: string; text: string }) => {
    w.files[e.path] = e.text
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
  on('turn.start', async (_: unknown, e: { turnId: string }) => ({ turnId: e.turnId }) as never)
  on('turn.complete', async () => ({ text: '' }) as never)
  on('tool.call', async () => ({ result: 'ok' }) as never)
  on('command.run', async () => ({ text: '' }) as never)
  on('prompt.compose', async () => ({ sections: [{ id: 'intro', text: 'hi', scope: 'shared' }] }) as never)
  on('tool.list', async () => ({ value: [{ name: PLAN, description: 'p', mcp: true }, { name: 'Bash', description: 'b', mcp: false }] }) as never)
  on('ui.render', { component: 'AbovePrompt' }, async ($: Any, e: Any) => {
    const { Text } = $.ui.resolve(e)
    return <Text>REST</Text>
  })
}

const BAND = { isWorking: false, hasSurvey: false, isCollapsed: false, maxRows: 10, bodyColumns: 80 } as never
const PANE = { title: 'BonnevieLabs', isFocused: false, bodyColumns: 48, placement: 'dock', scroll: { offset: 0, bodyRows: 30 }, view: {} } as never
const START = (surface: 'desktop' | 'terminal') => ({ cwd: '/w', surface, isInteractive: true }) as never
const steps = (...s: [string, string][]) => s.map(([text, status]) => ({ text, status }))
const text = (r: unknown) => String((r as { result?: unknown; deny?: string }).result ?? (r as { deny?: string }).deny)

for (const surface of ['desktop', 'terminal'] as const) {
  test(`plan: saved, band shows "2 of 3", tab lists steps, pane opens once (${surface})`, async ($, on) => {
    const w: World = { files: {}, opened: [], surface }
    engine(on, w)
    mock.clock(on, { now: 1_000 })
    await $.session.start(START(surface))

    const r = await $.tool.call({ tool: PLAN, title: 'Ship the kit', steps: steps(['Read spec', 'completed'], ['Build', 'completed'], ['Test', 'in_progress']) } as never)
    expect(text(r)).toBe('Plan saved: 2 of 3 steps done.')
    expect(Object.keys(w.files).some(p => p.endsWith('/.claude/mods-state/plan-sid1.json')), 'written to disk').toBe(true)
    // Desktop docks the pane; a terminal not known to be fullscreen keeps it shut.
    expect(w.opened, 'the hub opened by itself where it docks').toEqual(surface === 'desktop' ? ['bonnevie'] : [])

    const band = await $.ui.mount({ plugin: 'bonnevie-kit', surface, component: 'AbovePrompt', props: BAND })
    expect(await band.find({ type: 'Text', text: 'Test' }), 'the row leads with the step in progress').toBeDefined()
    expect(await band.find({ type: 'Text', text: 'Ship the kit' }), 'the title waits for Steps').toBeUndefined()
    expect(await band.find({ type: 'Text', text: /2 of 3/ })).toBeDefined()
    await band.press({ key: 'tasks-steps' })
    expect(await band.find({ type: 'Text', text: 'Ship the kit' }), 'Steps shows the title').toBeDefined()
    expect(await band.find({ type: 'Text', text: 'Read spec' }), 'and every step').toBeDefined()
    expect((await band.find({ key: 'tasks-steps' }))?.props.label).toBe('Hide')
    await band.press({ key: 'tasks-steps' })
    expect(await band.find({ type: 'Text', text: 'Read spec' }), 'Hide folds it again').toBeUndefined()
    expect(await band.find({ type: 'Text', text: 'REST' }), 'the shared band row keeps the others').toBeDefined()

    const pane = await $.ui.mount({ plugin: 'bonnevie-kit', surface, component: 'Pane', requestId: 'bonnevie', props: PANE })
    expect(await pane.find({ type: 'Text', text: 'Test' })).toBeDefined()
    expect(await pane.find({ type: 'Text', text: /2 of 3/ })).toBeDefined()

    // Next call: no second auto-open; a finished plan hides the band.
    await $.tool.call({ tool: PLAN, steps: steps(['Read spec', 'completed'], ['Build', 'completed'], ['Test', 'completed']) } as never)
    expect(w.opened.length).toBe(surface === 'desktop' ? 1 : 0)
    const after = await $.ui.mount({ plugin: 'bonnevie-kit', surface, component: 'AbovePrompt', props: BAND })
    expect(await after.find({ type: 'Text', text: /of 3/ })).toBeUndefined()
  })

  test(`plan: bad input is refused; TodoWrite is mirrored (${surface})`, async ($, on) => {
    const w: World = { files: {}, opened: [], surface }
    engine(on, w)
    mock.clock(on)
    await $.session.start(START(surface))
    expect(text(await $.tool.call({ tool: PLAN, steps: [{ text: 'x', status: 'doing' }] } as never))).toContain('status')
    await $.tool.call({ tool: 'TodoWrite', todos: [{ content: 'Alpha', status: 'in_progress', activeForm: 'a' }, { content: 'Beta', status: 'pending', activeForm: 'b' }] } as never)
    const band = await $.ui.mount({ plugin: 'bonnevie-kit', surface, component: 'AbovePrompt', props: BAND })
    expect(await band.find({ type: 'Text', text: 'Alpha' }), 'label is the step in progress').toBeDefined()
    expect(await band.find({ type: 'Text', text: /0 of 2/ })).toBeDefined()
  })

  test(`the app's update_plan fills the Tasks tab, moves with advance/done/start, wrap_up ticks it off (${surface})`, async ($, on) => {
    const w: World = { files: {}, opened: [], surface }
    engine(on, w)
    mock.clock(on)
    await $.session.start(START(surface))
    await $.turn.start({ text: 'go', turnId: 't1' } as never)
    const APP = 'mcp__ccd_turn__update_plan'
    await $.tool.call({ tool: APP, scope: 'new_task', items: [{ content: 'Find it', status: 'in_progress' }, { content: 'Fix it', status: 'pending' }, { content: 'Test it', status: 'pending' }] } as never)
    const band = await $.ui.mount({ plugin: 'bonnevie-kit', surface, component: 'AbovePrompt', props: BAND })
    expect(await band.find({ type: 'Text', text: 'Find it' })).toBeDefined()
    expect(await band.find({ type: 'Text', text: /0 of 3/ })).toBeDefined()
    await $.tool.call({ tool: APP, advance: true } as never)
    expect(await band.find({ type: 'Text', text: 'Fix it' }), 'advance moves to the next step').toBeDefined()
    expect(await band.find({ type: 'Text', text: /1 of 3/ })).toBeDefined()
    await $.tool.call({ tool: APP, done: [2], start: 3 } as never)
    expect(await band.find({ type: 'Text', text: 'Test it' })).toBeDefined()
    expect(await band.find({ type: 'Text', text: /2 of 3/ })).toBeDefined()
    const ctx = async () => ((await $.tool.call({ tool: 'Bash', command: 'ls' } as never)) as { context?: string[] }).context ?? []
    for (let i = 0; i < 4; i++) expect((await ctx()).join(' '), 'no "no plan" nudge').not.toContain('no plan yet')
    await $.tool.call({ tool: 'mcp__ccd_turn__wrap_up', recap: 'done' } as never)
    expect(await band.find({ type: 'Text', text: /ready/ }), 'wrap_up finishes the list').toBeDefined()
  })

  test(`nudges: one "no plan" after 3 calls, one "stale" after 8 (${surface})`, async ($, on) => {
    const w: World = { files: {}, opened: [], surface }
    engine(on, w)
    mock.clock(on)
    await $.session.start(START(surface))
    await $.turn.start({ text: 'go', turnId: 't1' } as never)
    const ctx = async () => ((await $.tool.call({ tool: 'Bash', command: 'ls' } as never)) as { context?: string[] }).context ?? []
    expect(await ctx()).toEqual([])
    expect(await ctx()).toEqual([])
    expect((await ctx()).join(' ')).toContain('no plan yet')
    expect(await ctx(), 'once per turn').toEqual([])

    await $.tool.call({ tool: PLAN, steps: steps(['One', 'in_progress'], ['Two', 'pending']) } as never)
    let stale: string[] = []
    for (let i = 0; i < 8; i++) stale = await ctx()
    expect(stale.join(' ')).toContain('has not changed')
    expect(await ctx(), 'once per turn').toEqual([])
  })

  test(`off: no band, no section, no tool, calls refused, /tasks says off (${surface})`, async ($, on) => {
    const w: World = { json: JSON.stringify({ tasks: false }), files: {}, opened: [], surface }
    engine(on, w)
    mock.clock(on)
    await $.session.start(START(surface))
    expect(text(await $.tool.call({ tool: PLAN, steps: steps(['A', 'in_progress']) } as never))).toBe('Tasks is off. Turn it on in the Mods tab.')
    const composed = (await $.prompt.compose({ model: 'claude-test', promptModel: 'claude-test', surfaces: [surface], tools: [], outputStyle: null, traits: [] } as never)) as unknown as { sections: { id: string }[] }
    expect(composed.sections.some(s => s.id === 'bonnevie-kit:tasks')).toBe(false)
    const band = await $.ui.mount({ plugin: 'bonnevie-kit', surface, component: 'AbovePrompt', props: BAND })
    expect(await band.find({ text: 'REST' }), 'other bands still draw').toBeDefined()
    const r = (await $.command.run({ command: 'todo', args: '' } as never)) as { text?: string }
    expect(r.text).toBe('Tasks is off. Turn it on in the Mods tab.')
    expect(w.opened).toEqual([])
  })

  test(`on: the prompt section and the tool are there (${surface})`, async ($, on) => {
    const w: World = { files: {}, opened: [], surface }
    engine(on, w)
    mock.clock(on)
    await $.session.start(START(surface))
    const composed = (await $.prompt.compose({ model: 'claude-test', promptModel: 'claude-test', surfaces: [surface], tools: [], outputStyle: null, traits: [] } as never)) as unknown as { sections: { id: string; text: string }[] }
    expect(composed.sections.find(s => s.id === 'bonnevie-kit:tasks')?.text).toContain('plan')
  })

  test(`manual: no nudges, no auto-open, band only after /tasks (${surface})`, async ($, on) => {
    const w: World = { json: JSON.stringify({ 'tasks:mode': 'manual' }), files: {}, opened: [], surface }
    engine(on, w)
    mock.clock(on)
    await $.session.start(START(surface))
    await $.turn.start({ text: 'go', turnId: 't1' } as never)
    for (let i = 0; i < 4; i++) {
      const r = (await $.tool.call({ tool: 'Bash', command: 'ls' } as never)) as { context?: string[] }
      expect(r.context ?? []).toEqual([])
    }
    await $.tool.call({ tool: PLAN, title: 'Job', steps: steps(['A', 'in_progress'], ['B', 'pending']) } as never)
    expect(w.opened).toEqual([])
    let band = await $.ui.mount({ plugin: 'bonnevie-kit', surface, component: 'AbovePrompt', props: BAND })
    expect(await band.find({ type: 'Text', text: 'A' })).toBeUndefined()
    await $.command.run({ command: 'todo', args: '' } as never)
    expect(w.opened).toEqual(['bonnevie'])
    band = await $.ui.mount({ plugin: 'bonnevie-kit', surface, component: 'AbovePrompt', props: BAND })
    expect(await band.find({ type: 'Text', text: 'A' })).toBeDefined()
  })

  test(`hidden: no band and no auto-open, the tab still shows the plan (${surface})`, async ($, on) => {
    const w: World = { json: JSON.stringify({ 'tasks:hidden': true }), files: {}, opened: [], surface }
    engine(on, w)
    mock.clock(on)
    await $.session.start(START(surface))
    await $.tool.call({ tool: PLAN, title: 'Job', steps: steps(['A', 'in_progress']) } as never)
    expect(w.opened).toEqual([])
    const band = await $.ui.mount({ plugin: 'bonnevie-kit', surface, component: 'AbovePrompt', props: BAND })
    expect(await band.find({ type: 'Text', text: 'A' })).toBeUndefined()
    const pane = await $.ui.mount({ plugin: 'bonnevie-kit', surface, component: 'Pane', requestId: 'bonnevie', props: PANE })
    expect(await pane.find({ type: 'Text', text: 'A' })).toBeDefined()
  })

  test(`a saved plan comes back after a reload; empty tab says so (${surface})`, async ($, on) => {
    const plan = { title: 'Back again', steps: steps(['A', 'completed'], ['B', 'in_progress']), source: 'plan', updatedAt: 1 }
    const w: World = { files: { [`${HOME}/.claude/mods-state/plan-sid1.json`]: JSON.stringify(plan) }, opened: [], surface }
    engine(on, w)
    mock.clock(on)
    await $.session.start(START(surface))
    const band = await $.ui.mount({ plugin: 'bonnevie-kit', surface, component: 'AbovePrompt', props: BAND })
    expect(await band.find({ type: 'Text', text: 'B' }), 'the step in progress comes back').toBeDefined()
  })
}

test('terminal in fullscreen: the hub docks, so it opens by itself', async ($, on) => {
  const w: World = { files: {}, opened: [], surface: 'terminal' }
  engine(on, w)
  mock.clock(on)
  await $.session.start(START('terminal'))
  const band = await $.ui.mount({ plugin: 'bonnevie-kit', surface: 'terminal', component: 'AbovePrompt', props: BAND, viewport: { columns: 120, rows: 40, isFullscreen: true } as never })
  await band.unmount()
  await $.tool.call({ tool: PLAN, steps: steps(['A', 'in_progress']) } as never)
  expect(w.opened).toEqual(['bonnevie'])
})

test('no plan yet: the Tasks tab is one grey line', async ($, on) => {
  const w: World = { files: {}, opened: [], surface: 'desktop' }
  engine(on, w)
  mock.clock(on)
  await $.session.start(START('desktop'))
  const pane = await $.ui.mount({ plugin: 'bonnevie-kit', surface: 'desktop', component: 'Pane', requestId: 'bonnevie', props: PANE })
  expect(await pane.find({ type: 'Text', text: 'No to-do list yet.' })).toBeDefined()
})
