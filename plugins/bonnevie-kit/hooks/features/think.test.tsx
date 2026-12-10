// Think (features/think.tsx), ported from jmb-mods/think's tests. Desktop and terminal, on, off, manual.
import { expect, mock, test } from 'claude-code/testing'

// The engine stand-ins; returns the notes that reached the model beside each prompt.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function engine(on: any, store: Record<string, unknown> = {}, sw: { json?: string } = {}, answers: string[] = [], ownClock = false) {
  const seen: { text: string; context: readonly string[] }[] = []
  const fills: string[] = []
  const asked: { question: string; options: string[] }[] = []
  // Think's suggestion is the engine's own dialog; `answers` are the person's picks, in order (none: dismissed).
  on('tool.call', { tool: 'AskUserQuestion' }, async (_: unknown, e: any) => {
    const q = e.questions[0]
    asked.push({ question: q.question, options: (q.options ?? []).map((o: { label: string }) => o.label) })
    const a = answers.shift()
    return { result: { questions: e.questions, answers: a ? { [q.question]: a } : {} } } as never
  })
  // Refine's Polish checks short prompts; here it always finds nothing to fix.
  on('model.complete', async () => ({ value: { isAnswered: true, text: '{"ok":true}', usage: { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } } }) as never)
  on('ui.toast', async () => ({ value: undefined }) as never)
  // Features that start before Think (it now runs after Refine) register tools and clocks: answer them.
  on('tool.register', async (_: unknown, e: any) => ({ value: { tool: String(e?.name ?? '') } }) as never)
  if (!ownClock) on('clock.every', async () => ({ value: { cancel: () => undefined } }) as never)
  on('session.start', async (_: unknown, e: { cwd: string }) => ({ cwd: e.cwd }) as never)
  on('command.register', async () => ({ value: undefined }) as never)
  on('session.id', async () => ({ value: 'sid' }) as never)
  on('store.get', async (_: unknown, e: { key: string }) => ({ value: store[e.key] }) as never)
  on('store.set', async (_: unknown, e: { key: string; value: unknown }) => {
    store[e.key] = e.value
    return { value: undefined } as never
  })
  on('prompt.submit', async (_: unknown, e: { text: string; context?: readonly string[] }) => {
    seen.push({ text: e.text, context: e.context ?? [] })
    return { text: e.text, context: e.context } as never
  })
  on('prompt.fill', async (_: unknown, e: { text: string }) => {
    fills.push(e.text)
    return { isFilled: true, text: e.text, cursor: e.text.length } as never
  })
  on('command.run', async () => ({ text: '' }) as never)
  // The shared switch file (kit/config.ts); sw.json is what it holds, undefined = no file.
  const SW = '/Users/test/.claude/mods/switches.json'
  // think starts off (Miggy 2026-12-10); these tests turn it on unless they set it themselves.
  {
    const j = sw.json ? (JSON.parse(sw.json) as Record<string, unknown>) : {}
    if (!('think' in j)) j['think'] = true
    sw.json = JSON.stringify(j)
  }
  on('env.get', async (_: unknown, e: { name: string }) => ({ value: e.name === 'HOME' ? '/Users/test' : undefined }) as never)
  on('fs.exists', async (_: unknown, e: { path: string }) => ({ value: e.path === SW && sw.json !== undefined }) as never)
  on('fs.read', async (_: unknown, e: { path: string }) => {
    if (e.path !== SW || sw.json === undefined) throw new Error(`ENOENT ${e.path}`)
    return { value: sw.json } as never
  })
  on('ui.render', { component: 'AbovePrompt' }, async ($: any, e: any) => {
    const { Text } = $.ui.resolve(e)
    return <Text>REST</Text>
  })
  return { seen, fills, store, asked }
}

const START = { cwd: '/Users/test/Projects/x', isInteractive: true }
const typed = (text: string) => ({ text, wait: false, origin: { kind: 'composer' } }) as never
const QUESTION = 'Should we move the live site from Vercel to Cloudflare this week, or is it safer to wait for traffic to drop?'
const props = { isWorking: false, hasSurvey: false } as never
const last = (seen: { context: readonly string[] }[]) => seen.at(-1)?.context.join('\n') ?? ''

for (const surface of ['desktop', 'terminal'] as const) {
  test(`auto suggests a thinker on a real problem, never applies one by itself (${surface})`, async ($, on) => {
    const { seen, asked } = engine(on, {}, {}, ['Munger'])
    await $.session.start({ ...START, surface } as never)

    await $.prompt.submit(typed(QUESTION))
    expect(asked[0]?.question).toBe('Use a thinker for this problem?')
    expect(asked[0]?.options[0], 'the best fit first').toBe('Munger')
    expect(asked[0]?.options.at(-1), 'and a way out').toBe('No thanks')
    expect(seen.at(-1)?.text, 'the prompt the person typed is untouched').toBe(QUESTION)
    expect(last(seen)).toContain('Thinking lens: Munger')
    expect(last(seen)).toContain('for this message only')

    await $.prompt.submit(typed(QUESTION))
    expect(asked, 'not sensitive: quiet for a few prompts after a suggestion').toHaveLength(1)
    expect(last(seen), 'and nothing applied by itself').toBe('')

    await $.prompt.submit(typed('yes do it'))
    expect(last(seen), 'short replies carry no lens').toBe('')

    await $.prompt.submit({ text: QUESTION, wait: false, origin: { kind: 'task-notification' } } as never)
    expect(last(seen), 'only what the person typed').toBe('')
  })

  test(`no thanks sends it as typed; plain instructions are never asked about (${surface})`, async ($, on) => {
    const { seen, asked } = engine(on, {}, {}, ['No thanks'])
    await $.session.start({ ...START, surface } as never)
    await $.prompt.submit(typed('Rename the footer component to SiteFooter and update every import of it across the app folder please'))
    expect(asked, 'an instruction is not a problem').toHaveLength(0)
    await $.prompt.submit(typed(QUESTION))
    expect(asked).toHaveLength(1)
    expect(last(seen)).toBe('')
  })

  test(`a pinned thinker sticks, shows in the band, and /think off silences it (${surface})`, async ($, on) => {
    const { seen, store } = engine(on)
    await $.session.start({ ...START, surface } as never)

    await $.command.run({ command: 'think', args: 'sun tzu' } as never)
    expect(store['think:mode:sid']).toBe('suntzu')
    let v = await $.ui.mount({ plugin: 'bonnevie-kit', surface, component: 'AbovePrompt', props })
    expect(await v.find({ type: 'Text', text: /Sun Tzu/ }), 'the band names the thinker').toBeDefined()

    await $.prompt.submit(typed(QUESTION))
    await $.prompt.submit(typed('And what about the DNS?'))
    expect(last(seen)).toContain('Thinking lens: Sun Tzu')
    expect(last(seen)).toContain('Model the other side')
    expect(last(seen), 'one method, not the roster').not.toContain('Popper')

    await $.command.run({ command: 'think', args: 'off' } as never)
    await $.prompt.submit(typed(QUESTION))
    expect(last(seen)).toBe('')
    v = await $.ui.mount({ plugin: 'bonnevie-kit', surface, component: 'AbovePrompt', props })
    expect(await v.find({ key: 'change' }), 'no row when off').toBeUndefined()
  })

  test(`"/think socrates <question>" is for one message, then the chat goes back (${surface})`, async ($, on) => {
    const { seen, fills } = engine(on)
    await $.session.start({ ...START, surface } as never)

    await $.command.run({ command: 'think', args: `socrates ${QUESTION}` } as never)
    expect(fills.at(-1), 'the question lands in the prompt box').toBe(QUESTION)
    await $.prompt.submit(typed(QUESTION))
    expect(last(seen)).toContain('Thinking lens: Socrates')
    expect(last(seen)).toContain('for this message only')

    await $.prompt.submit(typed(QUESTION))
    expect(last(seen), 'back to auto: no lens unless picked').toBe('')
  })

  test(`the picker sets a thinker; a default set once holds for new chats (${surface})`, async ($, on) => {
    const { seen, store } = engine(on, { 'think:default': 'off' })
    await $.session.start({ ...START, surface } as never)

    await $.prompt.submit(typed(QUESTION))
    expect(last(seen), 'default off: nothing').toBe('')

    await $.command.run({ command: 'think', args: '' } as never)
    const v = await $.ui.mount({ plugin: 'bonnevie-kit', surface, component: 'AbovePrompt', props })
    await v.press({ key: 'pick-popper' })
    await $.prompt.submit(typed(QUESTION))
    expect(last(seen)).toContain('Thinking lens: Popper')

    await $.command.run({ command: 'think', args: 'default munger' } as never)
    expect(store['think:default']).toBe('munger')
  })
}

for (const surface of ['desktop', 'terminal'] as const) {
  test(`off in the Mods tab: no lens, no row, and /think says so; on again within seconds (${surface})`, async ($, on) => {
    const sw: { json?: string } = {}
    const { seen, store } = engine(on, {}, sw, [], true)
    const clock = mock.clock(on, { now: 1_000_000 })
    await $.session.start({ ...START, surface } as never)
    await $.command.run({ command: 'think', args: 'munger' } as never)
    let v = await $.ui.mount({ plugin: 'bonnevie-kit', surface, component: 'AbovePrompt', props })
    expect(await v.find({ type: 'Text', text: /Munger/ }), 'row while on').toBeDefined()

    sw.json = JSON.stringify({ think: false })
    await clock.advance(3100)
    await $.prompt.submit(typed(QUESTION))
    expect(last(seen), 'nothing injected while off').toBe('')
    v = await $.ui.mount({ plugin: 'bonnevie-kit', surface, component: 'AbovePrompt', props })
    expect(await v.find({ type: 'Text', text: /Munger/ }), 'no row while off').toBeUndefined()
    expect(await v.find({ text: 'REST' }), 'other bands still show').toBeDefined()
    const r = (await $.command.run({ command: 'think', args: 'socrates' } as never)) as { text?: string }
    expect(r.text).toBe('Think is off. Turn it on in the Mods tab.')
    expect(store['think:mode:sid'], 'the command changed nothing').toBe('munger')

    sw.json = JSON.stringify({ think: true })
    await clock.advance(3100)
    await $.prompt.submit(typed(QUESTION))
    expect(last(seen), 'back on: the pinned thinker again').toContain('Thinking lens: Munger')
  })

  test(`manual in the Mods tab: no automatic lens, but a thinker the person picks still applies (${surface})`, async ($, on) => {
    const sw: { json?: string } = { json: JSON.stringify({ 'think:mode': 'manual' }) }
    const { seen, asked } = engine(on, {}, sw, ['Popper'], true)
    const clock = mock.clock(on, { now: 1_000_000 })
    await $.session.start({ ...START, surface } as never)

    await $.prompt.submit(typed(QUESTION))
    expect(last(seen), 'auto adds nothing in manual').toBe('')
    expect(asked, 'and suggests nothing').toHaveLength(0)

    await $.command.run({ command: 'think', args: `bayes ${QUESTION}` } as never)
    await $.prompt.submit(typed(QUESTION))
    expect(last(seen), 'a one-message pick applies').toContain('Thinking lens: Bayes')
    await $.prompt.submit(typed(QUESTION))
    expect(last(seen), 'and then nothing again').toBe('')

    await $.command.run({ command: 'think', args: 'taleb' } as never)
    await $.prompt.submit(typed(QUESTION))
    expect(last(seen), 'a pinned thinker applies').toContain('Thinking lens: Taleb')

    await $.command.run({ command: 'think', args: 'auto' } as never)
    sw.json = JSON.stringify({ think: true })
    await clock.advance(3100)
    await $.prompt.submit(typed(QUESTION))
    expect(asked, 'back to auto mode: it suggests again').toHaveLength(1)
    expect(last(seen)).toContain('Thinking lens: Popper')
  })
}
