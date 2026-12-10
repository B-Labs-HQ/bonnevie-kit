// Cache Clock (features/cacheclock.tsx). Desktop and terminal; shown by default, hidden,
// off, the warm countdown, the last minute, the cold band with its Hand off, /cacheclock,
// the cache lifetime read from the transcript, Ping now, Auto ping with its limits and
// break-even stop, and the cost of a ping as a share of going cold.
import { expect, mock, test } from 'claude-code/testing'
import { autoWarning, breakEvenPings, leadMs, pct, pingShare, resetPrice, spanText, ttlFromTranscript } from './cacheclock'

const HOME = '/Users/test'
const SW = `${HOME}/.claude/mods/switches.json`
const TRANSCRIPT = `${HOME}/.claude/projects/-Users-test-Projects-x/sid.jsonl`

// The engine stand-ins: a file system in memory (the switch file and handoffs), usage, model.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function engine(on: any, opts: { switches?: Record<string, unknown>; tokens?: number; transcript?: string; priced?: boolean } = {}) {
  resetPrice()
  const ledger = { usd: 0 }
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
  on('session.usage', async () => ({ value: { startedAt: 0, context: { tokens: opts.tokens ?? 182_000, window: 1_000_000 }, rateLimits: [], ...(opts.priced ? { cost: { usd: ledger.usd } } : {}) } }) as never)
  on('session.id', async () => ({ value: 'sid' }) as never)
  on('session.model', async () => ({ value: 'opus' }) as never)
  on('session.messages', async () => ({ value: [{ role: 'user', text: 'Build the cache clock', toolUses: [] }] }) as never)
  // What a fork answers: tests change cfg.usage (a ping that finds the cache cold) or cfg.fail.
  const cfg = { usage: { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 1, cache_creation_input_tokens: 0 }, fail: false, pingUsd: 0.03 }
  const toasts: string[] = []
  const typed: string[] = []
  on('model.fork', async (_: unknown, e: { prompt: string }) => {
    forks.push(e.prompt)
    ledger.usd += cfg.pingUsd
    if (cfg.fail) return { value: { isAnswered: false, reason: 'api-error', status: 529, error: 'overloaded', usage: { ...cfg.usage, cache_read_input_tokens: 0 } } } as never
    return { value: { isAnswered: true, text: '# Handoff: cache clock\n## Goal\nShip it.', usage: cfg.usage } } as never
  })
  on('ui.toast', async (_: unknown, e: { text: string }) => {
    toasts.push(e.text)
    return { value: undefined } as never
  })
  on('prompt.submit', async (_: unknown, e: { text: string }) => {
    typed.push(e.text)
    return { text: e.text } as never
  })
  // This chat's transcript, where the cache lifetime is read from.
  if (opts.transcript !== undefined) files.set(TRANSCRIPT, opts.transcript)
  on('fs.list', async (_: unknown, e: { path: string }) => ({ value: e.path === `${HOME}/.claude/projects` ? [{ name: '-Users-test-Projects-x', kind: 'dir' }] : [] }) as never)
  on('fs.stat', async (_: unknown, e: { path: string }) => ({ value: { kind: 'file', size: (files.get(e.path) ?? '').length, mtimeMs: 0 } }) as never)
  on('turn.start', async (_: unknown, e: { turnId: string }) => ({ turnId: e.turnId }) as never)
  on('turn.complete', async (_: unknown, e: { answer: string }) => ({ text: e.answer }) as never)
  on('tool.call', async () => ({ result: 'ok' }) as never)
  on('command.run', async () => ({ text: '' }) as never)
  on('ui.render', { component: 'AbovePrompt' }, async ($: any, e: any) => {
    const { Text } = $.ui.resolve(e)
    return <Text>REST</Text>
  })
  return { files, forks, toasts, typed, cfg, ledger }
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
  test(`shown by default; hidden draws nothing (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const { files } = engine(on)
    mock.clock(on, { now: 1_000_000 })
    await $.session.start(START(surface))
    await turn($, 't1')
    let v = await band($, surface)
    expect(await v.find({ type: 'Text', text: /^Cache$/ }), 'shown with no switch file').toBeDefined()
    files.set(SW, JSON.stringify({ 'cacheclock:hidden': true }))
    expect((await $.command.run({ command: 'cacheclock' } as never)).text).toBe('Cache Clock shown.')
    expect((await $.command.run({ command: 'cacheclock' } as never)).text).toBe('Cache Clock hidden.')
    v = await band($, surface)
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
    const { files } = engine(on, { switches: { 'cacheclock:hidden': true } })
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

// ---------------------------------------------------------------- keep warm

const reply = (cc: Record<string, number>, extra: Record<string, unknown> = {}) =>
  JSON.stringify({ type: 'assistant', ...extra, message: { usage: { input_tokens: 2, cache_read_input_tokens: 150_000, cache_creation_input_tokens: 500, cache_creation: cc } } })
const ONE_HOUR = [reply({ ephemeral_5m_input_tokens: 0, ephemeral_1h_input_tokens: 500 }), ''].join('\n')

// Lets what a timer or a press started (a ping and its state writes) finish.
const settle = async (_$: any) => {
  const g = globalThis as { setTimeout?: (f: () => void, ms: number) => unknown }
  if (typeof g.setTimeout === 'function') await new Promise<void>(r => g.setTimeout?.(r, 4))
  else for (let i = 0; i < 200; i += 1) await Promise.resolve()
}
// Advances the clock in 15 s steps, so each ping lands before the next step.
const pass = async ($: any, clock: { advance: (ms: number) => Promise<unknown> | unknown }, ms: number) => {
  for (let left = ms; left > 0; left -= 15_000) {
    await clock.advance(Math.min(15_000, left))
    await settle($)
  }
}
const say = ($: any, text: string) => $.prompt.submit({ text, wait: false, origin: { kind: 'composer' } } as never)

test('the break-even count: 11 pings at 5 min, 19 at 1 hour', () => {
  expect(breakEvenPings(5 * 60_000)).toBe(11)
  expect(breakEvenPings(3_600_000)).toBe(19)
  expect(leadMs(5 * 60_000)).toBe(60_000)
  expect(leadMs(3_600_000)).toBe(180_000)
  expect(spanText(5 * 60_000)).toBe('about 45 min')
  expect(spanText(3_600_000)).toBe('about 18 h')
  expect(autoWarning(5 * 60_000)).toBe('past 11 times (about 45 min) it costs more than going cold once')
})

test('the cache lifetime is read from the newest main-thread reply', () => {
  const h = reply({ ephemeral_5m_input_tokens: 0, ephemeral_1h_input_tokens: 500 })
  const m = reply({ ephemeral_5m_input_tokens: 500, ephemeral_1h_input_tokens: 0 })
  const both = reply({ ephemeral_5m_input_tokens: 9, ephemeral_1h_input_tokens: 500 })
  const none = reply({ ephemeral_5m_input_tokens: 0, ephemeral_1h_input_tokens: 0 })
  const helper = reply({ ephemeral_5m_input_tokens: 500, ephemeral_1h_input_tokens: 0 }, { isSidechain: true })
  expect(ttlFromTranscript([m, h, ''].join('\n')), 'the newest wins').toBe('1h')
  expect(ttlFromTranscript([h, m].join('\n'))).toBe('5m')
  expect(ttlFromTranscript([h, none, helper].join('\n')), 'a reply that wrote nothing and a helper are skipped').toBe('1h')
  expect(ttlFromTranscript(both), 'any 5 min entry goes cold first').toBe('5m')
  expect(ttlFromTranscript(`{"type":"assistant","message":{"usage":{"cache_creation":{"ephemer\n${h}`), 'a cut first line is skipped').toBe('1h')
  expect(ttlFromTranscript('{"type":"user"}\n')).toBeUndefined()
})

for (const surface of ['desktop', 'terminal'] as const) {
  test(`Ping now: one ping, and the clock starts again (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const { forks, toasts } = engine(on, { switches: SHOWN })
    const clock = mock.clock(on, { now: 1_000_000 })
    await $.session.start(START(surface))
    await turn($, 't1')
    await pass($, clock, 2 * 60_000)
    let v = await band($, surface)
    expect(await v.find({ type: 'Text', text: /· 3:00/ })).toBeDefined()
    expect(await v.find({ key: 'cacheclock-warm' }), 'Ping now is offered while warm').toBeDefined()
    expect((await v.find({ key: 'cacheclock-auto' }))?.props.label, 'and Auto ping beside it').toBe('Auto')

    await v.press({ key: 'cacheclock-warm' })
    await settle($)
    expect(forks.length, 'one ping went out').toBe(1)
    expect(forks[0]).toContain('Keep-warm check')
    v = await band($, surface)
    expect(await v.find({ type: 'Text', text: /· 5:00/ }), 'the lifetime started again').toBeDefined()
    expect(toasts, 'a ping says what it did').toEqual(['Kept warm: 100% cheaper than going cold (3 cached tokens at the cheap rate). Warm for another 5 min.'])
    await pass($, clock, 6 * 60_000)
    expect(forks.length, 'one ping only').toBe(1)
  })

  test(`Auto: warns first, pings before each cold, stops at break-even (${surface})`, { timeoutMs: 60000 }, async ($, on) => {
    const { forks, toasts } = engine(on, { switches: SHOWN })
    const clock = mock.clock(on, { now: 1_000_000 })
    await $.session.start(START(surface))
    await turn($, 't1')
    await pass($, clock, 60_000)
    let v = await band($, surface)
    await v.press({ key: 'cacheclock-auto' })
    v = await band($, surface)
    expect(await v.find({ type: 'Text', text: /· keeps warm 1 min before cold · up to 11x \(about 45 min\)/ }), 'when it pings, and how often at most').toBeDefined()
    expect(forks.length, 'nothing is sent before Start').toBe(0)
    await v.press({ key: 'cacheclock-auto-cancel' })
    v = await band($, surface)
    expect(await v.find({ key: 'cacheclock-auto-start' }), 'Cancel puts the warning away').toBeUndefined()

    await v.press({ key: 'cacheclock-auto' })
    v = await band($, surface)
    await v.press({ key: 'cacheclock-auto-start' })
    v = await band($, surface)
    expect(await v.find({ type: 'Text', text: /next in \d+:\d\d · 0 of 11/ })).toBeDefined()
    expect(await v.find({ key: 'cacheclock-auto-stop' })).toBeDefined()

    await pass($, clock, 2.5 * 60_000) // 3:30 after the reply: 1:30 left
    expect(forks.length, 'no ping while there is time').toBe(0)
    await pass($, clock, 45_000) // 4:15: inside the last minute
    expect(forks.length, 'a ping in the last minute').toBe(1)
    v = await band($, surface)
    expect(await v.find({ type: 'Text', text: /1 of 11/ })).toBeDefined()
    expect(await v.find({ type: 'Text', text: /· 4:\d\d · next in/ }), 'the clock started again').toBeDefined()

    await pass($, clock, 50 * 60_000)
    expect(forks.length, 'it stops at the break-even count').toBe(11)
    expect(toasts.at(-1)).toBe('Auto stopped after 11 times: one more would cost more than going cold.')
    v = await band($, surface)
    expect(await v.find({ key: 'cacheclock-auto-stop' }), 'Auto is over').toBeUndefined()
    expect(await v.find({ type: 'Text', text: /cold/ }), 'and the cache went cold after it').toBeDefined()
    expect(await v.find({ key: 'cacheclock-warm' }), 'a cold cache has nothing to keep warm').toBeUndefined()
  })

  test(`Auto stops when the person sends a message, and when a ping finds the cache cold (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const { forks, toasts, cfg } = engine(on, { switches: SHOWN })
    const clock = mock.clock(on, { now: 1_000_000 })
    await $.session.start(START(surface))
    await turn($, 't1')
    const on1 = await $.command.run({ command: 'keepwarm', args: 'auto' } as never)
    expect(on1.text).toContain('at most 11 (about 45 min)')
    expect(on1.text).toContain('past 11 times (about 45 min) it costs more than going cold once')
    await say($, 'ok next, fix the header')
    expect(toasts.at(-1)).toBe('Auto stopped: you sent a message.')
    await pass($, clock, 6 * 60_000)
    expect(forks.length, 'no ping after the person came back').toBe(0)

    await turn($, 't2')
    await $.command.run({ command: 'keepwarm', args: 'auto' } as never)
    cfg.usage = { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 180_000 }
    await pass($, clock, 4.5 * 60_000)
    expect(forks.length).toBe(1)
    expect(toasts.at(-1)).toBe('Auto stopped: the cache had already gone cold, so that re-wrote 180k.')
    await pass($, clock, 10 * 60_000)
    expect(forks.length, 'it does not pay for a second re-write').toBe(1)
  })

  test(`Auto gives up after two failed pings (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const { forks, toasts, cfg } = engine(on, { switches: SHOWN })
    const clock = mock.clock(on, { now: 1_000_000 })
    await $.session.start(START(surface))
    await turn($, 't1')
    await $.command.run({ command: 'keepwarm', args: 'auto' } as never)
    cfg.fail = true
    await pass($, clock, 6 * 60_000)
    expect(forks.length, 'one retry, then it stops').toBe(2)
    expect(toasts.at(-1)).toBe('Auto stopped: the API answered 529.')
  })

  test(`a 1 hour cache is read from the chat: 60:00 and a 19-ping limit (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    engine(on, { switches: SHOWN, transcript: ONE_HOUR })
    mock.store(on)
    mock.clock(on, { now: 1_000_000 })
    await $.session.start(START(surface))
    await turn($, 't1')
    await settle($)
    let v = await band($, surface)
    expect(await v.find({ type: 'Text', text: /· 60:00/ }), 'the hour the reply was written with').toBeDefined()
    await v.press({ key: 'cacheclock-auto' })
    v = await band($, surface)
    expect(await v.find({ type: 'Text', text: /3 min before cold · up to 19x \(about 18 h\)/ })).toBeDefined()
    await v.press({ key: 'cacheclock-auto-cancel' })

    expect((await $.command.run({ command: 'cacheclock', args: 'ttl 5m' } as never)).text).toBe('Cache lifetime set to 5 min.')
    v = await band($, surface)
    expect(await v.find({ type: 'Text', text: /· 5:00/ }), 'a lifetime set by hand wins').toBeDefined()
    expect((await $.command.run({ command: 'cacheclock', args: 'ttl auto' } as never)).text).toBe('Cache lifetime read from the chat again: 1 h.')
  })

  test(`/keepwarm shows a hidden clock and pings once; a cold cache is left alone (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const { files, forks } = engine(on, { switches: { 'cacheclock:hidden': true } })
    const clock = mock.clock(on, { now: 1_000_000 })
    await $.session.start(START(surface))
    expect((await $.command.run({ command: 'keepwarm' } as never)).text).toBe("Nothing to keep warm yet. It works after Claude's first reply.")
    await turn($, 't1')
    await pass($, clock, 60_000)
    expect((await $.command.run({ command: 'keepwarm' } as never)).text).toBe('Kept warm: 100% cheaper than going cold (3 cached tokens at the cheap rate). Warm for another 5 min.')
    expect(JSON.parse(files.get(SW) ?? '{}')['cacheclock:hidden'], 'keep warm never runs out of sight').toBe(false)
    expect(forks.length).toBe(1)

    await pass($, clock, 6 * 60_000)
    const v = await band($, surface)
    expect(await v.find({ key: 'cacheclock-warm' })).toBeUndefined()
    expect((await $.command.run({ command: 'keepwarm' } as never)).text).toContain('already cold')
    expect(forks.length, 'no ping into a cold cache').toBe(1)
    expect((await $.command.run({ command: 'keepwarm', args: 'off' } as never)).text).toBe('Auto was not on.')
  })
}

for (const surface of ['desktop', 'terminal'] as const) {
  test(`Mods tab "Keep warm": Auto after every reply starts by itself; Off shows only the clock (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const { forks } = engine(on, { switches: { ...SHOWN, 'cacheclock:keepwarm': 'auto' } })
    const clock = mock.clock(on, { now: 1_000_000 })
    await $.session.start(START(surface))
    await turn($, 't1')
    let v = await band($, surface)
    expect(await v.find({ type: 'Text', text: /next in \d+:\d\d · 0 of 11/ }), 'Auto started after the reply').toBeDefined()
    await pass($, clock, 4.5 * 60_000)
    expect(forks.length).toBe(1)
  })

  test(`Mods tab "Keep warm: Off": no buttons, and /keepwarm says so (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const { forks } = engine(on, { switches: { ...SHOWN, 'cacheclock:keepwarm': 'off' } })
    mock.clock(on, { now: 1_000_000 })
    await $.session.start(START(surface))
    await turn($, 't1')
    const v = await band($, surface)
    expect(await v.find({ type: 'Text', text: /· 5:00/ })).toBeDefined()
    expect(await v.find({ key: 'cacheclock-warm' })).toBeUndefined()
    expect(await v.find({ key: 'cacheclock-auto' })).toBeUndefined()
    expect((await $.command.run({ command: 'keepwarm' } as never)).text).toBe('Keep warm is off in the Mods tab (Cache Clock, Keep warm).')
    expect(forks.length).toBe(0)
  })
}

test('a ping as a share of going cold: the read against the write, from token counts alone', () => {
  // 5 min: 0.1 / (1.25 - 0.1) = 8.7%; 1 hour: 0.1 / (2 - 0.1) = 5.3%.
  expect(pct(pingShare(200_000, 5 * 60_000))).toBe('9%')
  expect(pct(pingShare(200_000, 3_600_000))).toBe('5%')
  expect(pct(pingShare(200_000, 3_600_000, 76_000)), 'a real ping replaces the estimate').toBe('20%')
  expect(pct(0)).toBe('0%')
  expect(pct(0.001)).toBe('<1%')
  expect(pingShare(0, 300_000), 'nothing cached, no share').toBe(0)
})

for (const surface of ['desktop', 'terminal'] as const) {
  test(`percent: Ping now says what it saves against going cold, and Auto what it still saves (${surface})`, { timeoutMs: 60000 }, async ($, on) => {
    const { cfg, toasts } = engine(on, { switches: SHOWN })
    // A real-sized ping: it reads the 182k context from the cache.
    cfg.usage = { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 182_000, cache_creation_input_tokens: 0 }
    const clock = mock.clock(on, { now: 1_000_000 })
    await $.session.start(START(surface))
    await turn($, 't1')
    let v = await band($, surface)
    expect(await v.find({ type: 'Text', text: /^saves 91%$/ }), 'an estimate before any ping, beside Keep warm').toBeDefined()
    expect(await v.find({ type: 'Text', text: /\$/ }), 'no dollar figures').toBeUndefined()
    await v.press({ key: 'cacheclock-warm' })
    await settle($)
    expect(toasts.at(-1)).toBe('Kept warm: 91% cheaper than going cold (182k cached tokens at the cheap rate). Warm for another 5 min.')
    v = await band($, surface)
    await v.press({ key: 'cacheclock-auto' })
    v = await band($, surface)
    expect(await v.find({ type: 'Text', text: /keeps warm 1 min before cold · up to 11x \(about 45 min\)/ })).toBeDefined()
    await v.press({ key: 'cacheclock-auto-start' })
    v = await band($, surface)
    expect(await v.find({ type: 'Text', text: /0 of 11 · saves 100%/ })).toBeDefined()
    await pass($, clock, 4.5 * 60_000)
    v = await band($, surface)
    expect(await v.find({ type: 'Text', text: /1 of 11 · saves 91%/ })).toBeDefined()
  })
}

test('one band: Context and Cache stacked beside a single b. mark (desktop)', { timeoutMs: 30000 }, async ($, on) => {
  // Past the handoff threshold, so the Context segment shows beside the clock.
  engine(on, { tokens: 300_000 })
  mock.clock(on, { now: 1_000_000 })
  await $.session.start(START('desktop'))
  await turn($, 't1')
  const v = await band($, 'desktop')
  expect(await v.find({ type: 'Text', text: /^Context$/ }), 'the Context segment').toBeDefined()
  expect(await v.find({ type: 'Text', text: /^Cache$/ }), 'the Cache segment').toBeDefined()
  expect((await v.findAll({ type: 'Svg' })).filter((x: { props: { alt?: unknown } }) => x.props.alt === 'b.'), 'no mark on the band (removed 2026-12-10)').toHaveLength(0)
  expect(await v.find({ key: 'band-handoff' }), 'a row for Context').toBeDefined()
  expect(await v.find({ key: 'band-cacheclock' }), 'a row for Cache').toBeDefined()
  expect((await v.find({ key: 'cacheclock-warm' }))?.props.variant, 'desktop buttons are the surface own rounded ones').toBe('secondary')
  expect(await v.find({ text: 'REST' }), 'other plugins still draw below').toBeDefined()
})
