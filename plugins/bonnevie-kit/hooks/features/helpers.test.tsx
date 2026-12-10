import { expect, mock, test } from 'claude-code/testing'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any
type World = { files?: Record<string, string>; written?: string[]; ran?: string[][]; keepAutoOpen?: boolean; json?: string; opened: string[]; surface: 'desktop' | 'terminal'; agents: number }

const HOME = '/Users/test'
const SW = `${HOME}/.claude/mods/switches.json`

function engine(on: Any, w: World) {
  if (!w.keepAutoOpen) w.json = JSON.stringify({ autoopen: false, ...(w.json ? JSON.parse(w.json) : {}) })
  on('session.start', async (_: unknown, e: { cwd: string }) => ({ cwd: e.cwd }) as never)
  on('command.register', async () => ({ value: undefined }) as never)
  on('tool.register', async () => ({ value: { tool: 'x' } }) as never)
  on('env.get', async (_: unknown, e: { name: string }) => ({ value: e.name === 'HOME' ? HOME : undefined }) as never)
  const files = w.files ?? {}
  on('fs.exists', async (_: unknown, e: { path: string }) => ({ value: e.path in files || (e.path === SW && w.json !== undefined) }) as never)
  on('fs.read', async (_: unknown, e: { path: string }) => {
    if (e.path in files) return { value: files[e.path] } as never
    if (e.path === SW && w.json !== undefined) return { value: w.json } as never
    throw new Error(`ENOENT ${e.path}`)
  })
  on('fs.write', async (_: unknown, e: { path: string }) => {
    w.written?.push(e.path)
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
  on('agent.spawn', async () => {
    w.agents += 1
    return { model: 'claude-sonnet-4-5-20250929', agentId: `a${w.agents}` } as never
  })
  on('tool.call', async (_: unknown, e: { tool: string; agentId?: string }) => {
    if (e.tool === 'Agent')
      return {
        result: {
          status: 'completed',
          agentId: 'a1',
          totalTokens: 34_000,
          totalDurationMs: 65_000,
          totalToolUseCount: 3,
          resolvedModel: 'claude-sonnet-4-5-20250929',
          usage: { input_tokens: 20_000, output_tokens: 4_000, cache_read_input_tokens: 10_000, cache_creation_input_tokens: 0 },
          content: [{ type: 'text', text: 'done' }],
          prompt: 'p',
        },
      } as never
    return { result: 'ok' } as never
  })
  on('command.run', async () => ({ text: '' }) as never)
}

const PANE = { title: 'BonnevieLabs', isFocused: false, bodyColumns: 56, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} } as never
const START = (surface: 'desktop' | 'terminal') => ({ cwd: '/w', surface, isInteractive: true }) as never
const SPAWN = (description: string, id = 'call1') =>
  ({ tool_use_id: id, prompt: 'go', description, subagentType: 'Explore', provider: { plugin: 'engine', tier: 'core' }, parentModel: 'claude-opus-5-5', background: false, fork: false }) as never
/** The alt text of every Svg the pane draws, in order. */
const alts = async (pane: Any) => (await pane.findAll({ type: 'Svg' })).map((n: Any) => n.props?.alt)
const mountPane = ($: Any, surface: 'desktop' | 'terminal') =>
  $.ui.mount({ plugin: 'bonnevie-kit', surface, component: 'Pane', requestId: 'bonnevie', props: PANE })

for (const surface of ['desktop', 'terminal'] as const) {
  test(`a subagent sits at a desk, logs steps, then finishes with totals (${surface})`, async ($, on) => {
    const w: World = { opened: [], surface, agents: 0 }
    engine(on, w)
    const clock = mock.clock(on, { now: 10_000 })
    await $.session.start(START(surface))
    await $.turn.start({ text: 'go', turnId: 't1' } as never)

    await $.agent.spawn(SPAWN('Find the config'))
    expect(w.opened, 'opens where it docks').toEqual(surface === 'desktop' ? ['bonnevie'] : [])
    await $.command.run({ command: 'helpers', args: '' } as never)

    await $.tool.call({ tool: 'Read', file_path: '/w/src/config.ts', agentId: 'a1' } as never)
    await $.tool.call({ tool: 'Grep', pattern: 'TOKEN', agentId: 'a1' } as never)
    await $.tool.call({ tool: 'Bash', command: 'npm test', agentId: 'a1' } as never)
    await $.tool.call({ tool: 'Glob', pattern: '**/*.ts', agentId: 'a1' } as never)
    await clock.advance(5_000)

    let pane = await mountPane($, surface)
    expect(await pane.find({ type: 'Text', text: /Find the config/ })).toBeDefined()
    expect(await pane.find({ type: 'Text', text: /· Listed \*\*\/\*\.ts$/ }), 'what it is doing now').toBeDefined()
    expect(await pane.find({ type: 'Text', text: 'Read config.ts' }), 'only the latest step').toBeUndefined()
    expect(await pane.find({ type: 'Text', text: /1 working/ })).toBeDefined()
    expect(await pane.find({ type: 'Text', text: '0:05' }), 'elapsed ticks').toBeDefined()
    const live = await alts(pane)
    if (surface === 'desktop') {
      expect(live.filter((a: string) => /^The office/.test(a)), 'the office').toEqual(['The office: 1 working, 5 in the lounge'])
    } else expect(live.filter((a: string) => /^The office/.test(a)), 'no picture on the terminal').toEqual([])
    await pane.unmount()

    // The foreground Agent call ends with the subagent's totals.
    await $.tool.call({ tool: 'Agent', tool_use_id: 'call1', description: 'Find the config', prompt: 'go' } as never)
    pane = await mountPane($, surface)
    expect(await pane.find({ type: 'Text', text: '1 done' })).toBeDefined()
    expect(await pane.find({ type: 'Text', text: /34k tokens · 1:05/ })).toBeDefined()
    expect(await pane.find({ type: 'Text', text: /~\$0\.12/ })).toBeDefined()
    expect(await pane.find({ type: 'Text', text: / · 4 steps$/ })).toBeDefined()
    if (surface === 'desktop') expect((await alts(pane)).filter((a: string) => /^The office/.test(a))).toEqual(['The office: 0 working, 6 in the lounge'])
  })

  test(`a failed background subagent says "Failed · N steps"; one auto-open per turn (${surface})`, async ($, on) => {
    const w: World = { opened: [], surface, agents: 0 }
    engine(on, w)
    mock.clock(on, { now: 1_000 })
    await $.session.start(START(surface))
    await $.turn.start({ text: 'go', turnId: 't1' } as never)
    await $.agent.spawn(SPAWN('First', 'c1'))
    await $.agent.spawn(SPAWN('Second', 'c2'))
    expect(w.opened.length).toBe(surface === 'desktop' ? 1 : 0)
    await $.tool.call({ tool: 'Read', file_path: 'a.ts', agentId: 'a2' } as never)
    await $.turn.complete({ answer: '', durationMs: 10, isAborted: false, turnId: 'x', agentId: 'a2', reason: 'error' } as never)
    await $.command.run({ command: 'helpers', args: '' } as never)
    const pane = await mountPane($, surface)
    expect(await pane.find({ type: 'Text', text: / · Failed · 1 step$/ })).toBeDefined()
    expect(await pane.find({ type: 'Text', text: '1 working · 1 done' })).toBeDefined()
  })

  test(`a helper still working when the chat restarts shows as stopped, not working forever (${surface})`, async ($, on) => {
    const w: World = { opened: [], surface, agents: 0 }
    engine(on, w)
    mock.clock(on, { now: 1_000 })
    await $.session.start(START(surface))
    await $.turn.start({ text: 'go', turnId: 't1' } as never)
    await $.agent.spawn(SPAWN('Long one', 'c1'))
    await $.tool.call({ tool: 'Read', file_path: 'a.ts', agentId: 'a1' } as never)
    // The chat closes and opens again; the helper never reported.
    await $.session.start(START(surface))
    await $.command.run({ command: 'helpers', args: '' } as never)
    const pane = await mountPane($, surface)
    expect(await pane.find({ type: 'Text', text: / · Stopped · 1 step$/ })).toBeDefined()
    expect(await pane.find({ type: 'Text', text: /^Running/ })).toBeUndefined()
    if (surface === 'desktop') expect((await alts(pane)).filter((a: string) => /^The office/.test(a))).toEqual(['The office: 0 working, 6 in the lounge'])
  })

  test(`off: no cards, no auto-open, /helpers says off (${surface})`, async ($, on) => {
    const w: World = { json: JSON.stringify({ helpers: false }), opened: [], surface, agents: 0 }
    engine(on, w)
    mock.clock(on)
    await $.session.start(START(surface))
    await $.agent.spawn(SPAWN('Quiet'))
    expect(w.opened).toEqual([])
    const r = (await $.command.run({ command: 'helpers', args: '' } as never)) as { text?: string }
    expect(r.text).toBe('Helpers is off. Turn it on in the Mods tab.')
  })

  test(`manual: cards are kept but the pane never opens by itself (${surface})`, async ($, on) => {
    const w: World = { json: JSON.stringify({ 'helpers:mode': 'manual' }), opened: [], surface, agents: 0 }
    engine(on, w)
    mock.clock(on)
    await $.session.start(START(surface))
    await $.turn.start({ text: 'go', turnId: 't1' } as never)
    await $.agent.spawn(SPAWN('Manual one'))
    expect(w.opened).toEqual([])
    await $.command.run({ command: 'helpers', args: '' } as never)
    expect(w.opened).toEqual(['bonnevie'])
    const pane = await mountPane($, surface)
    expect(await pane.find({ type: 'Text', text: 'Manual one' })).toBeDefined()
  })
}

test('hidden: no auto-open on desktop', async ($, on) => {
  const w: World = { json: JSON.stringify({ 'helpers:hidden': true }), opened: [], surface: 'desktop', agents: 0 }
  engine(on, w)
  mock.clock(on)
  await $.session.start(START('desktop'))
  await $.turn.start({ text: 'go', turnId: 't1' } as never)
  await $.agent.spawn(SPAWN('Hidden one'))
  expect(w.opened).toEqual([])
})

test('no subagents yet: one grey line', async ($, on) => {
  const w: World = { opened: [], surface: 'desktop', agents: 0 }
  engine(on, w)
  mock.clock(on)
  await $.session.start(START('desktop'))
  await $.command.run({ command: 'helpers', args: '' } as never)
  const pane = await mountPane($, 'desktop')
  expect(await pane.find({ type: 'Text', text: 'No helpers yet. The crew is in the lounge.' })).toBeDefined()
})

test('the office: working helpers at the first desks, each with its own character name in the list', async ($, on) => {
  const w: World = { opened: [], surface: 'desktop', agents: 0 }
  engine(on, w)
  mock.clock(on, { now: 10_000 })
  await $.session.start(START('desktop'))
  await $.turn.start({ text: 'go', turnId: 't1' } as never)
  await $.agent.spawn(SPAWN('Find the config', 'c1'))
  await $.agent.spawn(SPAWN('Write the tests', 'c2'))
  await $.tool.call({ tool: 'Read', file_path: '/w/src/config.ts', agentId: 'a1' } as never)
  await $.tool.call({ tool: 'Agent', tool_use_id: 'c1', description: 'Find the config', prompt: 'go' } as never)
  const pane = await mountPane($, 'desktop')
  const office = (await pane.findAll({ type: 'Svg' })).find((n: Any) => /^The office/.test(n.props?.alt))
  expect(office.props.alt).toBe('The office: 1 working, 5 in the lounge')
  expect(office.props.width, 'no width: it fills the pane').toBeUndefined()
  expect(office.props.source).toMatch(/class="fa"|Thinking|class="ra"|<svg/)
  const texts = (await pane.findAll({ type: 'Text' })).map((n: Any) => JSON.stringify(n))
  const iWrite = texts.findIndex((t: string) => t.includes('Write the tests'))
  const iFind = texts.findIndex((t: string) => t.includes('Find the config'))
  expect(iWrite, 'working first').toBeGreaterThan(-1)
  expect(iWrite).toBeLessThan(iFind)
})

test('office.json: a draft shows as a preview, a broken file changes nothing', async ($, on) => {
  const w: World = {
    opened: [],
    surface: 'desktop',
    agents: 0,
    files: {
      [`${HOME}/.claude/mods/office/office.draft.json`]: JSON.stringify({ wall: { color: '#112233' }, graffiti: false }),
      [`${HOME}/.claude/mods/office/office.json`]: '{ broken',
    },
  }
  engine(on, w)
  mock.clock(on, { now: 50_000 })
  await $.session.start(START('desktop'))
  await $.command.run({ command: 'helpers', args: '' } as never)
  const pane = await mountPane($, 'desktop')
  expect(await pane.find({ type: 'Text', text: 'Preview of your office draft' })).toBeDefined()
  const office = (await pane.findAll({ type: 'Svg' })).find((n: Any) => /^The office/.test(n.props?.alt))
  expect(office.props.source).toMatch(/fill="#112233"/)
  expect(office.props.source).not.toMatch(/id="bl-b"/)
})

test('Design your office: writes the guide and the cast, then opens a new chat in that folder', async ($, on) => {
  const w: World = { opened: [], surface: 'desktop', agents: 0, written: [], ran: [] }
  engine(on, w)
  on('process.run', async (_: unknown, e: { argv: readonly string[] }) => {
    w.ran!.push([...e.argv])
    return { value: { exitCode: 0, stdout: '', stderr: '' } } as never
  })
  on('ui.toast', async () => ({ value: undefined }) as never)
  mock.clock(on)
  await $.session.start(START('desktop'))
  await $.command.run({ command: 'kit', args: '' } as never)
  const pane = await mountPane($, 'desktop')
  await pane.press({ key: 'tab:mods' })
  await pane.press({ key: 'helpers:open' })
  await pane.press({ key: 'helpers:design-btn' })
  expect(w.written).toContain(`${HOME}/.claude/mods/office/GUIDE.md`)
  expect(w.written).toContain(`${HOME}/.claude/mods/office/cast/Miguel.png.b64`)
  const open = w.ran!.find(c => c[0] === 'open')!
  expect(open[1]).toMatch(/^claude:\/\/code\/new\?q=.*GUIDE\.md.*&folder=%2FUsers%2Ftest%2F\.claude%2Fmods%2Foffice/)
})
