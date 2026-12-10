// Ping (features/ping.tsx), ported from jmb-mods/ping's tests and made portable: the
// person's own Telegram bot through $.http.fetch. Desktop and terminal; on, off, manual,
// setup missing, and the /ping setup flow.
import { expect, mock, test } from 'claude-code/testing'

type Call = { method: string; body: Record<string, unknown> }
const TOKEN = '123456789:AAbbccddeeffgghhiijjkkllmmnnooppqq'
const SAVED = { 'ping:telegram': { token: TOKEN, chatId: '4242' } }

// The engine stand-ins every test needs; returns the Bot API calls made and the store.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function engine(on: any, opts: { sw?: { json?: string }; store?: Record<string, unknown>; updates?: unknown[]; badToken?: boolean; asSaved?: boolean } = {}) {
  const calls: Call[] = []
  const store: Record<string, unknown> = { ...(opts.store ?? SAVED) }
  const sw = opts.sw ?? {}
  on('session.start', async (_: unknown, e: { cwd: string }) => ({ cwd: e.cwd }) as never)
  on('command.register', async () => ({ value: undefined }) as never)
  on('tool.register', async () => ({ value: { tool: 'x' } }) as never)
  on('env.get', async (_: unknown, e: { name: string }) => ({ value: e.name === 'HOME' ? '/Users/test' : undefined }) as never)
  // The shared switch file (kit/config.ts); sw.json is what it holds, undefined = no file.
  const SW = '/Users/test/.claude/mods/switches.json'
  // ping starts off (Miggy 2026-12-10); these tests turn it on unless they set it themselves.
  {
    const j = sw.json ? (JSON.parse(sw.json) as Record<string, unknown>) : {}
    if (!('ping' in j) && !opts.asSaved) j['ping'] = true
    sw.json = JSON.stringify(j)
  }
  on('fs.exists', async (_: unknown, e: { path: string }) => ({ value: e.path === SW && sw.json !== undefined }) as never)
  on('fs.read', async (_: unknown, e: { path: string }) => {
    if (e.path !== SW || sw.json === undefined) throw new Error(`ENOENT ${e.path}`)
    return { value: sw.json } as never
  })
  on('fs.write', async (_: unknown, e: { path: string; text: string }) => {
    if (e.path === SW) sw.json = e.text
    return { value: undefined } as never
  })
  on('config.list', async () => ({ value: [] }) as never)
  on('session.id', async () => ({ value: 'sid' }) as never)
  on('session.cwd', async () => ({ value: '/Users/test/Projects/acme-app' }) as never)
  on('session.messages', async () => ({ value: [{ role: 'user', text: 'Fix the partner bot', toolUses: [] }] }) as never)
  on('http.fetch', async (_: unknown, e: { url: string; init?: { body?: string } }) => {
    const m = /^https:\/\/api\.telegram\.org\/bot([^/]+)\/(\w+)$/.exec(e.url)
    if (!m) return { value: { status: 404, ok: false, headers: {}, text: '' } } as never
    const method = m[2] ?? ''
    calls.push({ method, body: JSON.parse(e.init?.body ?? '{}') as Record<string, unknown> })
    if (opts.badToken) return { value: { status: 401, ok: false, headers: {}, text: '{"ok":false,"description":"Unauthorized"}' } } as never
    const result = method === 'getMe' ? { username: 'my_ping_bot' } : method === 'getUpdates' ? (opts.updates ?? []) : { message_id: 1 }
    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ ok: true, result }) } } as never
  })
  on('store.get', async (_: unknown, e: { key: string }) => ({ value: store[e.key] }) as never)
  on('store.set', async (_: unknown, e: { key: string; value: unknown }) => {
    store[e.key] = e.value
    return { value: undefined } as never
  })
  on('store.delete', async (_: unknown, e: { key: string }) => {
    delete store[e.key]
    return { value: undefined } as never
  })
  on('turn.start', async (_: unknown, e: { turnId: string }) => ({ turnId: e.turnId }) as never)
  on('turn.complete', async () => ({ text: '' }) as never)
  on('tool.call', async () => ({ result: 'ok' }) as never)
  on('command.run', async () => ({ text: '' }) as never)
  on('ui.render', { component: 'AbovePrompt' }, async ($: any, e: any) => {
    const { Text } = $.ui.resolve(e)
    return <Text>REST</Text>
  })
  return { calls, store, sw }
}

const sends = (calls: Call[]) => calls.filter(c => c.method === 'sendMessage')
const sentText = (calls: Call[], i = 0) => String(sends(calls)[i]?.body.text)
const props = { isWorking: false, hasSurvey: false } as never
const START = (surface: 'desktop' | 'terminal') => ({ cwd: '/Users/test/Projects/acme-app', surface, isInteractive: true }) as never
const result = (r: unknown) => String((r as { result?: string }).result)
const NOTIFY = 'mcp__bonnevie-kit__notify'
const OFFER = 'mcp__bonnevie-kit__offer'

test('upgrade: a set-up bot with no saved switch stays on', async ($, on) => {
  const w = engine(on, { asSaved: true })
  await $.session.start(START('desktop'))
  expect(JSON.parse(String(w.sw.json))).toMatchObject({ ping: true })
})

test('fresh install with no bot: Phone Alerts stays off and nothing is saved', async ($, on) => {
  const w = engine(on, { asSaved: true, store: {} })
  await $.session.start(START('desktop'))
  expect(JSON.parse(String(w.sw.json))).not.toHaveProperty('ping')
})

for (const surface of ['desktop', 'terminal'] as const) {
  test(`no consent, no ping: notify is refused and turn ends stay quiet (${surface})`, async ($, on) => {
    const { calls } = engine(on)
    mock.clock(on, { now: 1_000_000 })
    await $.session.start(START(surface))

    expect(result(await $.tool.call({ tool: NOTIFY, text: 'hi' } as never))).toContain('Not sent')
    await $.turn.start({ text: 'go', turnId: 't1' } as never)
    await $.turn.complete({ answer: 'All done.', durationMs: 300_000, isAborted: false, turnId: 't1', reason: 'answer' } as never)
    expect(sends(calls).length, 'nothing went to the phone').toBe(0)
  })

  test(`Claude offers, the person taps Yes, the turn end pings once (${surface})`, async ($, on) => {
    const { calls } = engine(on)
    mock.clock(on, { now: 1_000_000 })
    await $.session.start(START(surface))

    await $.tool.call({ tool: OFFER, about: 'the deploy finishes' } as never)
    let v = await $.ui.mount({ plugin: 'bonnevie-kit', surface, component: 'AbovePrompt', props })
    expect(await v.find({ type: 'Text', text: /the deploy finishes/ }), 'the band asks').toBeDefined()
    await v.press({ key: 'offer-once' })

    await $.turn.start({ text: '', turnId: 't2' } as never)
    await $.turn.complete({ answer: 'Deployed. **All green.**', durationMs: 5_000, isAborted: false, turnId: 't2', reason: 'answer' } as never)
    expect(sends(calls).length, 'one ping').toBe(1)
    expect(sends(calls)[0]?.body.chat_id, 'to the saved chat').toBe('4242')
    const text = sentText(calls)
    expect(text).toContain('acme-app · done')
    expect(text).toContain('Fix the partner bot')
    expect(text).toContain('Deployed. All green.')

    // Once means once: the next turn end is quiet and the band is gone.
    await $.turn.start({ text: 'more', turnId: 't3' } as never)
    await $.turn.complete({ answer: 'ok', durationMs: 90_000, isAborted: false, turnId: 't3', reason: 'answer' } as never)
    expect(sends(calls).length).toBe(1)
    v = await $.ui.mount({ plugin: 'bonnevie-kit', surface, component: 'AbovePrompt', props })
    expect(await v.find({ key: 'stop' })).toBeUndefined()
  })

  test(`a long turn offers by itself; a question at the end says "needs you" (${surface})`, async ($, on) => {
    const { calls } = engine(on)
    const clock = mock.clock(on, { now: 1_000_000 })
    await $.session.start(START(surface))

    await $.turn.start({ text: 'big job', turnId: 't4' } as never)
    let v = await $.ui.mount({ plugin: 'bonnevie-kit', surface, component: 'AbovePrompt', props })
    expect(await v.find({ key: 'long-yes' }), 'not yet at 0s').toBeUndefined()
    await clock.advance(61_000)
    v = await $.ui.mount({ plugin: 'bonnevie-kit', surface, component: 'AbovePrompt', props })
    expect(await v.find({ key: 'long-yes' }), 'offered after a minute').toBeDefined()
    await v.press({ key: 'long-yes' })

    await $.tool.call({ tool: 'mcp__ccd_turn__wrap_up', recap: 'r', ask: 'Push the fix to main?' } as never)
    await $.turn.complete({ answer: 'Fixed it.', durationMs: 120_000, isAborted: false, turnId: 't4', reason: 'answer' } as never)
    const text = sentText(calls)
    expect(text).toContain('acme-app · needs you')
    expect(text).toContain('Push the fix to main?')
  })

  test(`/ping on skips quick replies but pings real work (${surface})`, async ($, on) => {
    const { calls } = engine(on)
    mock.clock(on, { now: 1_000_000 })
    await $.session.start(START(surface))

    await $.command.run({ command: 'ping', args: 'on' } as never)
    await $.turn.start({ text: 'hi', turnId: 'a' } as never)
    await $.turn.complete({ answer: 'Hello.', durationMs: 3_000, isAborted: false, turnId: 'a', reason: 'answer' } as never)
    expect(sends(calls).length, 'a quick reply is not worth a ping').toBe(0)
    await $.turn.start({ text: 'build', turnId: 'b' } as never)
    await $.turn.complete({ answer: 'Built and tested.', durationMs: 200_000, isAborted: false, turnId: 'b', reason: 'answer' } as never)
    expect(sends(calls).length, 'real work pings').toBe(1)
    const v = await $.ui.mount({ plugin: 'bonnevie-kit', surface, component: 'AbovePrompt', props })
    expect(await v.find({ type: 'Text', text: /Pings on · sent \d\d:\d\d/ }), 'the band says when, in local time').toBeDefined()
  })

  test(`off in the Mods tab: nothing drawn, nothing sent, tools and /ping refuse; on again within seconds (${surface})`, async ($, on) => {
    const sw: { json?: string } = {}
    const { calls } = engine(on, { sw })
    const clock = mock.clock(on, { now: 1_000_000 })
    await $.session.start(START(surface))
    await $.command.run({ command: 'ping', args: 'on' } as never)
    let v = await $.ui.mount({ plugin: 'bonnevie-kit', surface, component: 'AbovePrompt', props })
    expect(await v.find({ key: 'stop' }), 'band while on').toBeDefined()

    sw.json = JSON.stringify({ ping: false })
    await clock.advance(3100)
    v = await $.ui.mount({ plugin: 'bonnevie-kit', surface, component: 'AbovePrompt', props })
    expect(await v.find({ key: 'stop' }), 'no band while off').toBeUndefined()
    expect(await v.find({ text: 'REST' }), 'other bands still show').toBeDefined()

    await $.turn.start({ text: 'build', turnId: 'o1' } as never)
    await clock.advance(61_000)
    v = await $.ui.mount({ plugin: 'bonnevie-kit', surface, component: 'AbovePrompt', props })
    expect(await v.find({ key: 'long-yes' }), 'no long-turn offer while off').toBeUndefined()
    await $.turn.complete({ answer: 'Built.', durationMs: 200_000, isAborted: false, turnId: 'o1', reason: 'answer' } as never)
    expect(result(await $.tool.call({ tool: NOTIFY, text: 'hi' } as never))).toContain('Phone Alerts is off')
    expect(result(await $.tool.call({ tool: OFFER, about: 'x' } as never))).toContain('Phone Alerts is off')
    const r = (await $.command.run({ command: 'ping', args: 'test' } as never)) as { text?: string }
    expect(r.text).toBe('Phone Alerts is off. Turn it on in the Mods tab.')
    expect(calls.length, 'nothing went to Telegram at all').toBe(0)

    sw.json = JSON.stringify({ ping: true })
    await clock.advance(3100)
    await $.turn.start({ text: 'build', turnId: 'o2' } as never)
    await $.turn.complete({ answer: 'Built again.', durationMs: 200_000, isAborted: false, turnId: 'o2', reason: 'answer' } as never)
    expect(sends(calls).length, 'back on: the chat it was on in pings').toBe(1)
  })

  test(`manual in the Mods tab: no offers of its own, but /ping and notify work (${surface})`, async ($, on) => {
    const sw: { json?: string } = { json: JSON.stringify({ 'ping:mode': 'manual' }) }
    const { calls } = engine(on, { sw })
    const clock = mock.clock(on, { now: 1_000_000 })
    await $.session.start(START(surface))

    await $.turn.start({ text: 'big job', turnId: 'm1' } as never)
    await clock.advance(61_000)
    let v = await $.ui.mount({ plugin: 'bonnevie-kit', surface, component: 'AbovePrompt', props })
    expect(await v.find({ key: 'long-yes' }), 'no long-turn offer in manual').toBeUndefined()
    const off = result(await $.tool.call({ tool: OFFER, about: 'the deploy finishes' } as never))
    expect(off).toContain('manual')
    expect(off).toContain('Do not retry')
    v = await $.ui.mount({ plugin: 'bonnevie-kit', surface, component: 'AbovePrompt', props })
    expect(await v.find({ type: 'Text', text: /the deploy finishes/ }), 'the offer tool draws nothing').toBeUndefined()
    await $.turn.complete({ answer: 'Done.', durationMs: 120_000, isAborted: false, turnId: 'm1', reason: 'answer' } as never)
    expect(sends(calls).length, 'no consent, no ping').toBe(0)

    await $.command.run({ command: 'ping', args: '' } as never)
    expect(result(await $.tool.call({ tool: OFFER, about: 'x' } as never)), 'after /ping the offer is moot').toContain('already on')
    expect(result(await $.tool.call({ tool: NOTIFY, text: 'Deploy failed.' } as never))).toContain('Sent')
    await clock.advance(25_000)
    await $.turn.start({ text: 'go', turnId: 'm2' } as never)
    await $.turn.complete({ answer: 'All green.', durationMs: 5_000, isAborted: false, turnId: 'm2', reason: 'answer' } as never)
    expect(sends(calls).length, 'notify plus the /ping turn end').toBe(2)
  })

  test(`not set up: /ping explains the steps, nothing is offered or sent (${surface})`, async ($, on) => {
    const { calls, store } = engine(on, { store: {} })
    const clock = mock.clock(on, { now: 1_000_000 })
    await $.session.start(START(surface))

    const r = (await $.command.run({ command: 'ping', args: '' } as never)) as { text?: string }
    expect(r.text).toContain('not set up')
    expect(r.text).toContain('@BotFather')
    expect(r.text).toContain('/ping setup <token>')
    expect(store['ping:mode:sid'], 'the chat stays off').toBeUndefined()
    expect(result(await $.tool.call({ tool: OFFER, about: 'the build' } as never))).toContain('not set up')

    await $.turn.start({ text: 'big job', turnId: 's1' } as never)
    await clock.advance(61_000)
    const v = await $.ui.mount({ plugin: 'bonnevie-kit', surface, component: 'AbovePrompt', props })
    expect(await v.find({ key: 'long-yes' }), 'no offer the kit cannot keep').toBeUndefined()
    expect(await v.find({ key: 'offer-once' })).toBeUndefined()
    await $.turn.complete({ answer: 'Done.', durationMs: 120_000, isAborted: false, turnId: 's1', reason: 'answer' } as never)
    expect(calls.length, 'no Telegram calls').toBe(0)
  })

  test(`/ping setup: token first, then the chat the bot was messaged from, then a test ping (${surface})`, async ($, on) => {
    const updates: unknown[] = []
    const { calls, store } = engine(on, { store: {}, updates })
    mock.clock(on, { now: 1_000_000 })
    await $.session.start(START(surface))

    let r = (await $.command.run({ command: 'ping', args: 'setup' } as never)) as { text?: string }
    expect(r.text, 'no token yet: the steps').toContain('@BotFather')

    r = (await $.command.run({ command: 'ping', args: `setup ${TOKEN}` } as never)) as { text?: string }
    expect(r.text, 'no message to the bot yet').toContain('send it any message')
    expect(r.text).toContain('@my_ping_bot')
    expect(store['ping:telegram']).toEqual({ token: TOKEN })
    expect(r.text, 'the token is never echoed').not.toContain(TOKEN)

    updates.push({ update_id: 1, message: { chat: { id: 777, type: 'private' }, text: 'hi' } })
    r = (await $.command.run({ command: 'ping', args: 'setup' } as never)) as { text?: string }
    expect(r.text).toContain('set up')
    expect(store['ping:telegram']).toEqual({ token: TOKEN, chatId: '777' })
    expect(sends(calls).length, 'a test ping').toBe(1)
    expect(sends(calls)[0]?.body.chat_id).toBe('777')

    await $.command.run({ command: 'ping', args: 'on' } as never)
    const v = await $.ui.mount({ plugin: 'bonnevie-kit', surface, component: 'AbovePrompt', props })
    expect(await v.find({ key: 'stop' }), 'pings now turn on').toBeDefined()

    r = (await $.command.run({ command: 'ping', args: 'setup clear' } as never)) as { text?: string }
    expect(store['ping:telegram'], 'clear forgets it').toBeUndefined()
  })

  test(`/ping setup with a bad token saves nothing (${surface})`, async ($, on) => {
    const { store } = engine(on, { store: {}, badToken: true })
    mock.clock(on, { now: 1_000_000 })
    await $.session.start(START(surface))
    const r = (await $.command.run({ command: 'ping', args: `setup ${TOKEN}` } as never)) as { text?: string }
    expect(r.text).toContain('did not accept')
    expect(store['ping:telegram']).toBeUndefined()
  })

  test(`userConfig: a token and chat id from /config work with no setup (${surface})`, { options: { pingBotToken: TOKEN, pingChatId: '99' } }, async ($, on) => {
    const { calls } = engine(on, { store: {} })
    mock.clock(on, { now: 1_000_000 })
    await $.session.start(START(surface))
    const r = (await $.command.run({ command: 'ping', args: 'test' } as never)) as { text?: string }
    expect(r.text).toContain('Test ping sent')
    expect(sends(calls)[0]?.body.chat_id).toBe('99')
  })
}
