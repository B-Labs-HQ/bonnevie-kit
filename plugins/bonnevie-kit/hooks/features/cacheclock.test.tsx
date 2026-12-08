// Cache Clock (features/cacheclock.tsx). Desktop and terminal; hidden by default, shown,
// off, the warm countdown, the last minute, the cold band with its Hand off, and /cacheclock.
import { expect, mock, test } from 'claude-code/testing'

const HOME = '/Users/test'
const SW = `${HOME}/.claude/mods/switches.json`

// The engine stand-ins: a file system in memory (the switch file and handoffs), usage, model.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function engine(on: any, opts: { switches?: Record<string, unknown>; tokens?: number } = {}) {
  const files = new Map<string, string>()
  if (opts.switches) files.set(SW, JSON.stringify(opts.switches))
  const forks: string[] = []
  on('session.start', async (_: unknown, e: { cwd: string }) => ({ cwd: e.cwd }) as never)
  on('command.register', async () => ({ value: { command: 'x' } }) as never)
  on('tool.register', async () => ({ value: { tool: 'x' } }) as never)
  on('env.get', async (_: unknown, e: { name: string }) => ({ value: e.name === 'HOME' ? HOME : undefined }) as never)
  on('fs.exists', async (_: unknown, e: { path: string }) => ({ value: files.has(e.path) }) as never)
  on('fs.read', async (_: unknown, e: { path: string }) => {
    if (!files.has(e.path)) throw new Error(`ENOENT ${e.path}`)
    return { value: files.get(e.path) } as never
  })
  on('fs.write', async (_: unknown, e: { path: string; text: string }) => {
    files.set(e.path, e.text)
    return { value: undefined } as never
  })
  on('session.usage', async () => ({ value: { startedAt: 0, context: { tokens: opts.tokens ?? 182_000, window: 1_000_000 }, rateLimits: [] } }) as never)
  on('session.id', async () => ({ value: 'sid' }) as never)
  on('session.model', async () => ({ value: 'opus' }) as never)
  on('session.messages', async () => ({ value: [{ role: 'user', text: 'Build the cache clock', toolUses: [] }] }) as never)
  on('model.fork', async (_: unknown, e: { prompt: string }) => {
    forks.push(e.prompt)
    return { value: { isAnswered: true, text: '# Handoff: cache clock\n## Goal\nShip it.', usage: { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 1, cache_creation_input_tokens: 0 } } } as never
  })
  on('turn.start', async (_: unknown, e: { turnId: string }) => ({ turnId: e.turnId }) as never)
  on('turn.complete', async (_: unknown, e: { answer: string }) => ({ text: e.answer }) as never)
  on('tool.call', async () => ({ result: 'ok' }) as never)
  on('command.run', async () => ({ text: '' }) as never)
  on('ui.render', { component: 'AbovePrompt' }, async ($: any, e: any) => {
    const { Text } = $.ui.resolve(e)
    return <Text>REST</Text>
  })
  return { files, forks }
}

const USAGE = { input_tokens: 10, output_tokens: 20, cache_read_input_tokens: 150_000, cache_creation_input_tokens: 2_000, model: 'claude' }
const props = { isWorking: false, hasSurvey: false } as never
const START = (surface: 'desktop' | 'terminal') => ({ cwd: `${HOME}/Projects/x`, surface, isInteractive: true }) as never
const turn = async ($: any, id: string, usage: unknown = USAGE) => {
  await $.turn.start({ text: 'go', turnId: id })
  await $.turn.complete({ answer: 'done', durationMs: 1000, isAborted: false, turnId: id, reason: 'answer', usage })
}
const band = ($: any, surface: 'desktop' | 'terminal') => $.ui.mount({ plugin: 'bonnevie-kit', surface, component: 'AbovePrompt', props })
const SHOWN = { 'cacheclock:hidden': false }

for (const surface of ['desktop', 'terminal'] as const) {
  test(`hidden by default: no band after a turn (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    engine(on)
    mock.clock(on, { now: 1_000_000 })
    await $.session.start(START(surface))
    await turn($, 't1')
    const v = await band($, surface)
    expect(await v.find({ type: 'Text', text: /^Cache$/ })).toBeUndefined()
    expect(await v.find({ text: 'REST' }), 'the rest of the band still draws').toBeDefined()
  })

  test(`shown: counts down, turns silver in the last minute, then goes cold (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    engine(on, { switches: SHOWN })
    const clock = mock.clock(on, { now: 1_000_000 })
    await $.session.start(START(surface))
    let v = await band($, surface)
    expect(await v.find({ type: 'Text', text: /^Cache$/ }), 'nothing before the first response').toBeUndefined()

    await turn($, 't1')
    await clock.advance(30_000)
    v = await band($, surface)
    expect(await v.find({ type: 'Text', text: /^Cache$/ })).toBeDefined()
    expect(await v.find({ type: 'Text', text: /· 4:30/ }), 'mm:ss left').toBeDefined()

    await clock.advance(4 * 60_000)
    v = await band($, surface)
    const late = await v.find({ type: 'Text', text: /· 0:30/ })
    expect(late, 'the last minute').toBeDefined()
    expect(JSON.stringify(late), 'accent text in the last minute').toContain('"color":"text"')

    await clock.advance(3 * 60_000)
    v = await band($, surface)
    expect(await v.find({ type: 'Text', text: /cold 2 min ago · 182k to re-read/ }), 'cold, with the context size').toBeDefined()
    expect(await v.find({ key: 'cacheclock-handoff' }), 'Hand off offered').toBeDefined()
    await v.press({ key: 'cacheclock-hide' })
    v = await band($, surface)
    expect(await v.find({ type: 'Text', text: /cold/ }), 'Hide puts the cold band away').toBeUndefined()

    await turn($, 't2')
    v = await band($, surface)
    expect(await v.find({ type: 'Text', text: /· 5:00/ }), 'a new response restarts the clock').toBeDefined()
  })

  test(`cold Hand off starts the handoff flow (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const { files, forks } = engine(on, { switches: SHOWN })
    const clock = mock.clock(on, { now: 1_000_000 })
    await $.session.start(START(surface))
    await turn($, 't1')
    await clock.advance(6 * 60_000)
    const v = await band($, surface)
    await v.press({ key: 'cacheclock-handoff' })
    expect(forks.length, 'the handoff was written by a fork of the chat').toBe(1)
    expect([...files.keys()].some(p => /\/\.claude\/handoffs\/.+-build-the-cache-clock\.md$/.test(p))).toBe(true)
  })

  test(`off: no band, and /cacheclock says it is off (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    engine(on, { switches: { ...SHOWN, cacheclock: false } })
    mock.clock(on, { now: 1_000_000 })
    await $.session.start(START(surface))
    await turn($, 't1')
    const v = await band($, surface)
    expect(await v.find({ type: 'Text', text: /^Cache$/ })).toBeUndefined()
    const r = await $.command.run({ command: 'cacheclock' } as never)
    expect(r.text).toBe('Cache Clock is off. Turn it on in the Mods tab.')
  })

  test(`manual mode changes nothing: the clock has no auto behaviour (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    engine(on, { switches: { ...SHOWN, 'cacheclock:mode': 'manual' } })
    mock.clock(on, { now: 1_000_000 })
    await $.session.start(START(surface))
    await turn($, 't1')
    const v = await band($, surface)
    expect(await v.find({ type: 'Text', text: /· 5:00/ })).toBeDefined()
  })

  test(`no prompt cache in use: no clock (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    engine(on, { switches: SHOWN })
    mock.clock(on, { now: 1_000_000 })
    await $.session.start(START(surface))
    await turn($, 't1', { ...USAGE, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 })
    const v = await band($, surface)
    expect(await v.find({ type: 'Text', text: /^Cache$/ })).toBeUndefined()
  })

  test(`/cacheclock shows it, /cacheclock ttl 1h stretches it (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const { files } = engine(on)
    mock.store(on)
    mock.clock(on, { now: 1_000_000 })
    await $.session.start(START(surface))
    await turn($, 't1')
    expect((await $.command.run({ command: 'cacheclock' } as never)).text).toBe('Cache Clock shown.')
    expect(JSON.parse(files.get(SW) ?? '{}')['cacheclock:hidden']).toBe(false)
    expect((await $.command.run({ command: 'cacheclock', args: 'ttl 1h' } as never)).text).toBe('Cache lifetime set to 1 h.')
    const v = await band($, surface)
    expect(await v.find({ type: 'Text', text: /· 60:00/ })).toBeDefined()
    expect((await $.command.run({ command: 'cacheclock' } as never)).text).toBe('Cache Clock hidden.')
  })
}
