// Screen Share: /screenshare toggles masking of what the transcript draws (prompts, replies,
// tool rows, command output), the band while on, the name list, and the off switch.
import { describe, expect, mock, test } from 'claude-code/testing'
import type { On } from 'claude-code'
import { BAR, maskDeep, maskText } from './screenshare'

const HOME = '/home/t'
const SWITCHES = `${HOME}/.claude/mods/switches.json`
const PRESENT = { isFullscreen: false, columns: 100 }
const SECRET = 'Write to jane.doe@acme.co, call +63 917 123 4567, budget $12,500, from Maria Santos.'

function world(on: On, opts: { switches?: object; store?: Record<string, unknown> } = {}) {
  const saved: { names?: unknown } = {}
  on('store.set', { key: 'screenshareNames' }, (_, e, next) => {
    saved.names = e.value
    return next(e)
  })
  const files: Record<string, string> = { [SWITCHES]: JSON.stringify(opts.switches ?? {}) }
  mock.clock(on, { now: 0 })
  mock.env(on, { HOME })
  mock.store(on, opts.store ?? {})
  on('fs.exists', (_, e) => ({ value: e.path in files }))
  on('fs.read', (_, e) => (e.path in files ? { value: files[e.path] ?? '' } : { deny: 'ENOENT' }))
  on('session.start', (_, e) => ({ cwd: e.cwd }) as never)
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  // Other kit features register tools at start; answer them so they do not get in the way.
  on('tool.register', (_, e) => ({ value: { tool: String((e as { name?: string }).name ?? '') } }) as never)
  // The engine's own drawing of each row: it shows the props it is handed, so a test sees
  // exactly what reached the screen.
  on('ui.render', { component: ['UserMessage', 'AssistantMessage', 'CommandOutput'] }, ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>{(e.props as { text: string }).text}</Text>
  })
  on('ui.render', { component: ['ToolUse', 'ToolResult'] }, ($, e) => {
    const { Text } = $.ui.resolve(e)
    const p = e.props as { input?: unknown; output?: unknown }
    return <Text>{JSON.stringify({ input: p.input, output: p.output })}</Text>
  })
  return saved
}

const run = ($: { command: { run: (a: never) => Promise<{ text?: string }> } }, args = '') =>
  $.command.run({ command: 'screenshare', args, origin: { kind: 'composer' }, presentation: PRESENT } as never)

const BAND = (surface: 'terminal' | 'desktop') =>
  ({
    plugin: 'bonnevie-kit',
    surface,
    component: 'AbovePrompt',
    requestId: 'band',
    props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 10, bodyColumns: 100, scroll: { offset: 0, bodyRows: 10 }, view: {} },
  }) as const

const userRow = (surface: 'terminal' | 'desktop', text: string) =>
  ({ plugin: 'bonnevie-kit', surface, component: 'UserMessage', requestId: 'u1', props: { text, origin: { kind: 'composer' }, isExpanded: false } }) as const
const replyRow = (surface: 'terminal' | 'desktop', text: string) =>
  ({ plugin: 'bonnevie-kit', surface, component: 'AssistantMessage', requestId: 'a1', props: { text, isFirstOfReply: true } }) as const

describe('screenshare: detection', () => {
  test('emails, phones, amounts and cued names become same-length bars', () => {
    const out = maskText(SECRET)
    expect(out).toHaveLength(SECRET.length)
    for (const s of ['jane.doe@acme.co', '+63 917 123 4567', '$12,500', 'Maria Santos']) expect(out).not.toContain(s)
    expect(out).toContain(BAR.repeat('jane.doe@acme.co'.length))
    expect(out).toContain('Write to ')
  })

  test('dates, versions, ids and plain numbers stay visible', () => {
    const plain = 'Released 2026-12-08, v1.2.3 on 192.168.1.1 port 3960, commit 818824e, 10 tests.'
    expect(maskText(plain)).toBe(plain)
  })

  test('names on the list are masked in any case; nested tool data keeps its shape', () => {
    expect(maskText('ask jane doerr', ['Jane Doerr'])).toBe(`ask ${BAR.repeat(10)}`)
    const deep = maskDeep({ command: 'mail a@b.co', n: 3, list: ['ok', 'x@y.io'] }, []) as { command: string; n: number; list: string[] }
    expect(deep.n).toBe(3)
    expect(deep.command).toBe(`mail ${BAR.repeat(6)}`)
    expect(deep.list[0]).toBe('ok')
  })
})

for (const surface of ['terminal', 'desktop'] as const) {
  describe(`screenshare on ${surface}`, () => {
    test('off by default: rows draw as they are, no band', async ($, on) => {
      world(on)
      await $.session.start({ cwd: '/proj', surface, isInteractive: true } as never)
      const row = await $.ui.mount(userRow(surface, SECRET))
      expect((await row.find({ type: 'Text' }))?.text).toBe(SECRET)
      await row.unmount()
      const band = await $.ui.mount(BAND(surface))
      expect(await band.find({ text: /Screen share/ })).toBeUndefined()
      await band.unmount()
    })

    test('/screenshare masks prompts, replies and tool rows, shows the band, and Turn off ends it', async ($, on) => {
      world(on)
      await $.session.start({ cwd: '/proj', surface, isInteractive: true } as never)
      const r = await run($)
      expect(r.text).toContain('Screen share is on')

      const user = await $.ui.mount(userRow(surface, SECRET))
      const shown = (await user.find({ type: 'Text' }))?.text ?? ''
      expect(shown).toHaveLength(SECRET.length)
      expect(shown).not.toContain('jane.doe@acme.co')
      await user.unmount()

      const reply = await $.ui.mount(replyRow(surface, 'I emailed **jane.doe@acme.co**.'))
      expect((await reply.find({ type: 'Text' }))?.text).toBe(`I emailed **${BAR.repeat(16)}**.`)
      await reply.unmount()

      const tool = await $.ui.mount({
        plugin: 'bonnevie-kit',
        surface,
        component: 'ToolUse',
        requestId: 't1',
        props: { tool_use_id: 't1', tool: 'Bash', input: { command: 'echo a@b.co' }, isRunning: false, isErrored: false, isInterrupted: false, output: { stdout: 'a@b.co', stderr: '' } },
      } as never)
      const toolText = (await tool.find({ type: 'Text' }))?.text ?? ''
      expect(toolText).not.toContain('a@b.co')
      await tool.unmount()

      const band = await $.ui.mount(BAND(surface))
      expect((await band.find({ text: /Screen share/ }))?.text).toContain('Screen share')
      expect((await band.find({ type: 'Text', text: /^on$/ }))?.text).toBe('on')
      await band.press({ key: 'screenshare-off' })
      expect(await band.find({ text: /Screen share/ })).toBeUndefined()
      await band.unmount()

      const after = await $.ui.mount(userRow(surface, SECRET))
      expect((await after.find({ type: 'Text' }))?.text).toBe(SECRET)
      await after.unmount()
    })

    test('/screenshare add keeps a name in the store and masks it; the echo is masked too', async ($, on) => {
      const saved = world(on)
      await $.session.start({ cwd: '/proj', surface, isInteractive: true } as never)
      const added = await run($, 'add Bob')
      expect(added.text).toBe('Added. 1 name on your list.')
      expect(saved.names).toEqual(['Bob'])
      await run($, 'on')
      const row = await $.ui.mount(userRow(surface, 'tell bob hi'))
      expect((await row.find({ type: 'Text' }))?.text).toBe(`tell ${BAR.repeat(3)} hi`)
      await row.unmount()
      const out = await $.ui.mount({ plugin: 'bonnevie-kit', surface, component: 'CommandOutput', requestId: 'c1', props: { command: 'screenshare', args: 'add ▒▒▒', text: 'Bob was added', isError: false } } as never)
      expect((await out.find({ type: 'Text' }))?.text).toBe(`${BAR.repeat(3)} was added`)
      await out.unmount()
    })

    test('names saved in an earlier chat load at start', async ($, on) => {
      world(on, { store: { screenshareNames: ['Carla Reyes'] } })
      await $.session.start({ cwd: '/proj', surface, isInteractive: true } as never)
      await run($, 'on')
      const row = await $.ui.mount(userRow(surface, 'ping Carla Reyes'))
      expect((await row.find({ type: 'Text' }))?.text).toBe(`ping ${BAR.repeat(11)}`)
      await row.unmount()
    })

    test('off switch: no masking, no band, and the command says so', async ($, on) => {
      world(on, { switches: { screenshare: false } })
      await $.session.start({ cwd: '/proj', surface, isInteractive: true } as never)
      const r = await run($)
      expect(r.text).toBe('Screen Share is off. Turn it on in the Mods tab.')
      const row = await $.ui.mount(userRow(surface, SECRET))
      expect((await row.find({ type: 'Text' }))?.text).toBe(SECRET)
      await row.unmount()
    })
  })
}
