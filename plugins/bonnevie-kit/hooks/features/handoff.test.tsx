// Handoff (features/handoff.tsx). Desktop and terminal; the offer past the threshold, off,
// manual, hidden, the Refresh flow with a mocked fork (draft first, file, log, ready band),
// Copy, New chat, Open, Close, the fallback, /refresh and the refresh tool.
import { expect, mock, test } from 'claude-code/testing'

const HOME = '/Users/test'
const SW = `${HOME}/.claude/mods/switches.json`
const DIR = `${HOME}/.claude/handoffs`
const HANDOFF = '# Handoff: kit build\n## Goal\nShip the kit.\n## Done\nCache clock.\n## Next step\nRun the tests.'

type Opts = { switches?: Record<string, unknown>; tokens?: number; window?: number; fork?: 'ok' | 'nothing' | 'fail'; clearFails?: boolean }

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function engine(on: any, opts: Opts = {}) {
  const files = new Map<string, string>()
  const writes: string[] = []
  if (opts.switches) files.set(SW, JSON.stringify(opts.switches))
  const seen = { forks: 0, completes: 0, copied: [] as string[], submitted: [] as string[], commands: [] as string[], opened: [] as string[][] }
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
    writes.push(`${e.path}\n${e.text}`)
    return { value: undefined } as never
  })
  on('session.usage', async () => ({ value: { startedAt: 0, context: { tokens: opts.tokens ?? 262_000, window: opts.window ?? 1_000_000 }, rateLimits: [] } }) as never)
  on('session.id', async () => ({ value: 'sid-1' }) as never)
  on('session.model', async () => ({ value: 'opus' }) as never)
  on('session.messages', async () => ({
    value: [
      { role: 'user', text: 'Build the BonnevieLabs kit please', toolUses: [] },
      { role: 'assistant', text: 'On it.', toolUses: [{ tool_use_id: 'u1', tool: 'Edit', input: { file_path: '/p/cacheclock.tsx' } }] },
    ],
  }) as never)
  const USAGE = { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 1, cache_creation_input_tokens: 0 }
  on('model.fork', async () => {
    seen.forks++
    if (opts.fork === 'nothing') return { value: { isAnswered: false, reason: 'nothing-to-fork' } } as never
    if (opts.fork === 'fail') return { value: { isAnswered: false, reason: 'api-error', status: 500, error: 'api_error', usage: USAGE } } as never
    return { value: { isAnswered: true, text: HANDOFF, usage: USAGE } } as never
  })
  on('model.complete', async () => {
    seen.completes++
    if (opts.fork === 'fail') return { value: { isAnswered: false, reason: 'empty-reply', usage: USAGE } } as never
    return { value: { isAnswered: true, text: HANDOFF, usage: USAGE } } as never
  })
  on('ui.copy', async (_: unknown, e: { text: string }) => {
    seen.copied.push(e.text)
    return { value: { isCopied: true } } as never
  })
  on('process.run', async (_: unknown, e: { argv: string[] }) => {
    seen.opened.push([...e.argv])
    return { value: { exitCode: 0, stdout: '', stderr: '' } } as never
  })
  on('prompt.submit', async (_: unknown, e: { text: string }) => {
    seen.submitted.push(e.text)
    return { text: e.text } as never
  })
  on('turn.start', async (_: unknown, e: { turnId: string }) => ({ turnId: e.turnId }) as never)
  on('turn.complete', async (_: unknown, e: { answer: string }) => ({ text: e.answer }) as never)
  on('tool.call', async () => ({ result: 'ok' }) as never)
  on('command.run', async (_: unknown, e: { command: string }) => {
    seen.commands.push(e.command)
    if (e.command === 'clear' && opts.clearFails) throw new Error('not here')
    return { text: '' } as never
  })
  on('ui.render', { component: 'AbovePrompt' }, async ($: any, e: any) => {
    const { Text } = $.ui.resolve(e)
    return <Text>REST</Text>
  })
  return { files, writes, seen }
}

const props = { isWorking: false, hasSurvey: false } as never
const START = (surface: 'desktop' | 'terminal') => ({ cwd: `${HOME}/Projects/x`, surface, isInteractive: true }) as never
const turn = async ($: any, id: string) => {
  await $.turn.start({ text: 'go', turnId: id })
  await $.turn.complete({ answer: 'done', durationMs: 1000, isAborted: false, turnId: id, reason: 'answer', usage: { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 1, cache_creation_input_tokens: 1, model: 'c' } })
}
const band = ($: any, surface: 'desktop' | 'terminal') => $.ui.mount({ plugin: 'bonnevie-kit', surface, component: 'AbovePrompt', props })
const saved = (files: Map<string, string>) => [...files.keys()].filter(p => p.startsWith(`${DIR}/`) && p.endsWith('.md'))

for (const surface of ['desktop', 'terminal'] as const) {
  test(`the offer shows past 250k and Refresh writes the handoff (${surface})`, async ($, on) => {
    const { files, writes, seen } = engine(on)
    mock.clock(on, { now: Date.UTC(2026, 11, 8, 3, 0) })
    await $.session.start(START(surface))
    let v = await band($, surface)
    expect(await v.find({ type: 'Text', text: /^Context$/ }), 'no offer before a reading').toBeUndefined()

    await turn($, 't1')
    v = await band($, surface)
    expect(await v.find({ type: 'Text', text: /· 262k/ }), 'Context · 262k').toBeDefined()
    expect(await v.find({ text: 'REST' }), 'the rest of the band still draws').toBeDefined()
    await v.press({ key: 'handoff-refresh' })

    expect(seen.forks).toBe(1)
    const paths = saved(files)
    expect(paths.length).toBe(1)
    const path = paths[0] ?? ''
    expect(path).toMatch(/\/handoffs\/\d{4}-\d\d-\d\d-\d{4}-build-the-bonnevielabs-kit-please\.md$/)
    const ws = writes.filter(w => w.startsWith(`${path}\n`))
    expect(ws.length, 'a draft first, then the handoff').toBe(2)
    expect(ws[0]).toContain('# Handoff (draft)')
    expect(ws[0]).toContain('/p/cacheclock.tsx')
    expect(files.get(path)).toContain('# Handoff: kit build')
    expect(files.get(`${DIR}/handoff.log`)).toMatch(/\| sid-1 \| ready \| .+ \| 19 words \| 262k context \| via fork/)

    v = await band($, surface)
    expect(await v.find({ type: 'Text', text: /· ready · 19 words/ })).toBeDefined()
    await v.press({ key: 'handoff-copy' })
    expect(seen.copied[0]).toContain('# Handoff: kit build')
    await v.press({ key: 'handoff-open' })
    expect(seen.opened[0]).toEqual(['open', path])
    await v.press({ key: 'handoff-new' })
    expect(seen.commands).toContain('clear')
    expect(seen.submitted[0]).toContain(`saved at ${path}`)
    expect(seen.submitted[0]).toContain('## Next step')
    await v.press({ key: 'handoff-close' })
    v = await band($, surface)
    expect(await v.find({ type: 'Text', text: /Handoff|Context/ }), 'closed, and the offer stays away').toBeUndefined()
  })

  test(`New chat where /clear can't run copies the handoff instead (${surface})`, async ($, on) => {
    const { seen } = engine(on, { clearFails: true })
    mock.clock(on, { now: 5_000_000 })
    await $.session.start(START(surface))
    await $.tool.call({ tool: 'mcp__bonnevie-kit__refresh' } as never)
    const v = await band($, surface)
    await v.press({ key: 'handoff-new' })
    expect(seen.submitted.length).toBe(0)
    expect(seen.copied[0]).toContain('Continue the work from this handoff')
  })

  test(`below the threshold, and at 80% of a small window (${surface})`, async ($, on) => {
    engine(on, { tokens: 170_000, window: 200_000 })
    mock.clock(on, { now: 5_000_000 })
    await $.session.start(START(surface))
    await turn($, 't1')
    const v = await band($, surface)
    expect(await v.find({ type: 'Text', text: /· 170k/ }), '80% of 200k is 160k').toBeDefined()
  })

  test(`Hide keeps the offer away for this chat (${surface})`, async ($, on) => {
    engine(on)
    mock.clock(on, { now: 5_000_000 })
    await $.session.start(START(surface))
    await turn($, 't1')
    let v = await band($, surface)
    await v.press({ key: 'handoff-hide' })
    await turn($, 't2')
    v = await band($, surface)
    expect(await v.find({ type: 'Text', text: /^Context$/ })).toBeUndefined()
  })

  test(`off: no offer, /refresh and the tool say it is off (${surface})`, async ($, on) => {
    const { seen } = engine(on, { switches: { handoff: false } })
    mock.clock(on, { now: 5_000_000 })
    await $.session.start(START(surface))
    await turn($, 't1')
    const v = await band($, surface)
    expect(await v.find({ type: 'Text', text: /^Context$/ })).toBeUndefined()
    expect((await $.command.run({ command: 'refresh' } as never)).text).toBe('Handoff is off. Turn it on in the Mods tab.')
    const r = (await $.tool.call({ tool: 'mcp__bonnevie-kit__refresh' } as never)) as { result?: string }
    expect(String(r.result)).toBe('Handoff is off. Turn it on in the Mods tab.')
    expect(seen.forks).toBe(0)
  })

  test(`manual: no offer, /refresh still runs it (${surface})`, async ($, on) => {
    const { files, seen } = engine(on, { switches: { 'handoff:mode': 'manual' } })
    const clock = mock.clock(on, { now: 5_000_000 })
    await $.session.start(START(surface))
    await turn($, 't1')
    let v = await band($, surface)
    expect(await v.find({ type: 'Text', text: /^Context$/ })).toBeUndefined()
    expect((await $.command.run({ command: 'refresh' } as never)).text).toContain('Writing a handoff')
    await clock.settle()
    expect(seen.forks).toBe(1)
    expect(saved(files).length).toBe(1)
    v = await band($, surface)
    expect(await v.find({ type: 'Text', text: /· ready/ })).toBeDefined()
  })

  test(`hidden: no offer (${surface})`, async ($, on) => {
    engine(on, { switches: { 'handoff:hidden': true } })
    mock.clock(on, { now: 5_000_000 })
    await $.session.start(START(surface))
    await turn($, 't1')
    const v = await band($, surface)
    expect(await v.find({ type: 'Text', text: /^Context$/ })).toBeUndefined()
  })

  test(`the tool returns the path; nothing to fork falls back to a plain completion (${surface})`, async ($, on) => {
    const { seen, files } = engine(on, { fork: 'nothing' })
    mock.clock(on, { now: 5_000_000 })
    await $.session.start(START(surface))
    const r = (await $.tool.call({ tool: 'mcp__bonnevie-kit__refresh' } as never)) as { result?: string }
    expect(String(r.result)).toMatch(/^Handoff saved at .+\.md \(19 words\)/)
    expect(seen.completes).toBe(1)
    expect(files.get(`${DIR}/handoff.log`)).toContain('via complete')
  })

  test(`a failed model call keeps the draft and says so (${surface})`, async ($, on) => {
    const { files } = engine(on, { fork: 'fail' })
    mock.clock(on, { now: 5_000_000 })
    await $.session.start(START(surface))
    const r = (await $.tool.call({ tool: 'mcp__bonnevie-kit__refresh' } as never)) as { result?: string }
    expect(String(r.result)).toContain('did not finish')
    const path = saved(files)[0] ?? ''
    expect(files.get(path)).toContain('# Handoff (draft)')
    expect(files.get(`${DIR}/handoff.log`)).toContain('| failed |')
    const v = await band($, surface)
    expect(await v.find({ type: 'Text', text: /· failed/ })).toBeDefined()
    expect(await v.find({ key: 'handoff-open' }), 'Open draft').toBeDefined()
  })
}
