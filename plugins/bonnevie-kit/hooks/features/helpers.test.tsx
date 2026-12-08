import { expect, mock, test } from 'claude-code/testing'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any
type World = { keepAutoOpen?: boolean; json?: string; opened: string[]; surface: 'desktop' | 'terminal'; agents: number }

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
  on('fs.write', async () => ({ value: undefined }) as never)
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
  test(`a subagent becomes a live card, logs steps, then finishes with totals (${surface})`, async ($, on) => {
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
    expect(await pane.find({ type: 'Text', text: 'Running · 1' })).toBeDefined()
    expect(await pane.find({ type: 'Text', text: 'Find the config' })).toBeDefined()
    expect(await pane.find({ type: 'Text', text: 'Read config.ts' }), 'only the last 3 steps').toBeUndefined()
    expect(await pane.find({ type: 'Text', text: 'Listed **/*.ts' })).toBeDefined()
    expect(await pane.find({ type: 'Text', text: '4 steps' })).toBeDefined()
    expect(await pane.find({ type: 'Text', text: /Explore · Sonnet 4\.5/ })).toBeDefined()
    expect(await pane.find({ type: 'Text', text: '0:05' }), 'elapsed ticks').toBeDefined()
    expect(await alts(pane), 'the star works, on desktop only').toEqual(surface === 'desktop' ? ['b.', 'Working', expect.anything()] : [])
    await pane.unmount()

    // The foreground Agent call ends with the subagent's totals.
    await $.tool.call({ tool: 'Agent', tool_use_id: 'call1', description: 'Find the config', prompt: 'go' } as never)
    pane = await mountPane($, surface)
    expect(await pane.find({ type: 'Text', text: 'Finished · 1' })).toBeDefined()
    expect(await pane.find({ type: 'Text', text: '1 subagent' })).toBeDefined()
    expect(await pane.find({ type: 'Text', text: /Tokens 34k · Time 1:05/ })).toBeDefined()
    expect(await pane.find({ type: 'Text', text: /Cost ~\$0\.12/ })).toBeDefined()
    expect(await pane.find({ type: 'Text', text: 'Done · 4 steps' })).toBeDefined()
    expect(await alts(pane), 'done: the star rests').toEqual(surface === 'desktop' ? ['b.', 'Done'] : [])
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
    expect(await pane.find({ type: 'Text', text: 'Failed · 1 step' })).toBeDefined()
    expect(await pane.find({ type: 'Text', text: 'Running · 1' })).toBeDefined()
    expect(await pane.find({ type: 'Text', text: '2 subagents' })).toBeDefined()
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
  expect(await pane.find({ type: 'Text', text: 'No helpers yet.' })).toBeDefined()
})
