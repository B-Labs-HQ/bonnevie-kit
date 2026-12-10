// Rules: a correction drafts a rule (mocked model), the band saves it under
// "## Rules from corrections" in the mocked config CLAUDE.md or the project's, never twice;
// manual and off modes. Every file here lives in an in-memory fs; nothing real is touched.
import { describe, expect, mock, test } from 'claude-code/testing'
import type { On } from 'claude-code'
import { appendRule, cleanRule, HEADING, looksLikeCorrection } from './rules'

const HOME = '/home/t'
const SWITCHES = `${HOME}/.claude/mods/switches.json`
const GLOBAL = `${HOME}/.claude/CLAUDE.md`
const PROJECT = '/proj/CLAUDE.md'
const USAGE = { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 }
const PRESENT = { isFullscreen: false, columns: 100 }
// 2026-12-08 at noon UTC: the same calendar day in every time zone from UTC-11 to UTC+11.
const NOW = Date.UTC(2026, 11, 8, 12)
const RULE = 'Ask before deleting any file.'

function world(on: On, opts: { switches?: object; files?: Record<string, string>; reply?: string } = {}) {
  const files: Record<string, string> = { [SWITCHES]: JSON.stringify(opts.switches ?? {}), ...(opts.files ?? {}) }
  const models: string[] = []
  const clock = mock.clock(on, { now: NOW })
  mock.env(on, { HOME })
  mock.store(on)
  on('fs.exists', (_, e) => ({ value: e.path in files }))
  on('fs.read', (_, e) => (e.path in files ? { value: files[e.path] ?? '' } : { deny: 'ENOENT' }))
  on('fs.write', (_, e) => {
    files[e.path] = e.text
    return { value: undefined }
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }) as never)
  on('session.cwd', () => ({ value: '/proj' }))
  on('session.messages', () => ({ value: [{ role: 'assistant', text: 'I deleted old.ts.', toolUses: [] }] }) as never)
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  // Other kit features register tools at start; answer them so they do not get in the way.
  on('tool.register', (_, e) => ({ value: { tool: String((e as { name?: string }).name ?? '') } }) as never)
  on('prompt.submit', (_, e) => ({ text: e.text }))
  on('model.complete', (_, e) => {
    // Polish (on by default) coaches short prompts too; it is not this file's subject.
    if (String(e.system ?? '').startsWith('You are a writing coach')) return { value: { isAnswered: true, text: '{"ok":true}', usage: USAGE } }
    models.push(e.model)
    return { value: { isAnswered: true, text: opts.reply ?? RULE, usage: USAGE } }
  })
  return { files, models, clock }
}

const BAND = (surface: 'terminal' | 'desktop') =>
  ({
    plugin: 'bonnevie-kit',
    surface,
    component: 'AbovePrompt',
    requestId: 'band',
    props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 10, bodyColumns: 100, scroll: { offset: 0, bodyRows: 10 }, view: {} },
  }) as const

const send = ($: { prompt: { submit: (a: never) => Promise<unknown> } }, text: string) =>
  $.prompt.submit({ text, origin: { kind: 'composer' }, wait: false } as never)

describe('rules: pure parts', () => {
  test('corrections are noticed, ordinary prompts are not', () => {
    expect(looksLikeCorrection("no, don't delete files without asking")).toBe(true)
    expect(looksLikeCorrection('I told you to use pnpm')).toBe(true)
    expect(looksLikeCorrection('stop adding emoji to commits')).toBe(true)
    expect(looksLikeCorrection('from now on always run the tests first')).toBe(true)
    expect(looksLikeCorrection('add a dark mode toggle to the settings page')).toBe(false)
    expect(looksLikeCorrection('/rules')).toBe(false)
  })

  test('the model reply is cleaned to one rule, NONE to nothing', () => {
    expect(cleanRule('- "Use pnpm." (added 2026-01-01)\nmore')).toBe('Use pnpm.')
    expect(cleanRule('NONE')).toBe('')
  })

  test('a missing heading is created at the end, other content untouched', () => {
    const before = '# Mine\n\nSome text.\n'
    const { text, added } = appendRule(before, RULE, '2026-12-08')
    expect(added).toBe(true)
    expect(text).toBe(`# Mine\n\nSome text.\n\n${HEADING}\n\n- ${RULE} (added 2026-12-08)\n`)
    expect(appendRule('', RULE, '2026-12-08').text).toBe(`${HEADING}\n\n- ${RULE} (added 2026-12-08)\n`)
  })

  test('a rule goes at the end of an existing section, before the next heading, never twice', () => {
    const before = `# Top\n\n${HEADING}\n\n- Old rule. (added 2026-01-01)\n\n## Later\n\nkeep me\n`
    const { text } = appendRule(before, RULE, '2026-12-08')
    expect(text).toBe(`# Top\n\n${HEADING}\n\n- Old rule. (added 2026-01-01)\n- ${RULE} (added 2026-12-08)\n\n## Later\n\nkeep me\n`)
    const again = appendRule(text, 'ask before deleting any file', '2026-12-09')
    expect(again.added).toBe(false)
    expect(again.text).toBe(text)
  })
})

for (const surface of ['terminal', 'desktop'] as const) {
  describe(`rules on ${surface}`, () => {
    test('auto: a correction drafts a rule; Everywhere saves it to the config CLAUDE.md', async ($, on) => {
      const w = world(on, { files: { [GLOBAL]: '# Global\n\nkeep\n' } })
      await $.session.start({ cwd: '/proj', surface, isInteractive: true } as never)
      await send($, "no, don't delete files without asking me")
      await w.clock.settle()
      expect(w.models).toEqual(['haiku'])
      const ui = await $.ui.mount(BAND(surface))
      expect((await ui.find({ text: /Save as rule/ }))?.text).toContain('Save as rule')
      expect((await ui.find({ text: RULE }))?.text).toContain(RULE)
      await ui.press({ key: 'rules-everywhere' })
      expect(w.files[GLOBAL]).toBe(`# Global\n\nkeep\n\n${HEADING}\n\n- ${RULE} (added 2026-12-08)\n`)
      expect((await ui.find({ text: /Saved/ }))?.text).toContain('Saved')
      expect((await ui.find({ text: /~\/\.claude\/CLAUDE\.md/ }))?.text).toContain('~/.claude/CLAUDE.md')
      await ui.unmount()
    })

    test('This project saves to the working folder; Skip saves nothing', async ($, on) => {
      const w = world(on)
      await $.session.start({ cwd: '/proj', surface, isInteractive: true } as never)
      await send($, 'I told you to ask before deleting')
      await w.clock.settle()
      let ui = await $.ui.mount(BAND(surface))
      await ui.press({ key: 'rules-project' })
      expect(w.files[PROJECT]).toBe(`${HEADING}\n\n- ${RULE} (added 2026-12-08)\n`)
      await ui.unmount()

      await send($, 'stop doing that again')
      await w.clock.settle()
      ui = await $.ui.mount(BAND(surface))
      await ui.press({ key: 'rules-skip' })
      expect(await ui.find({ text: /Save as rule/ })).toBeUndefined()
      expect(w.files[GLOBAL]).toBeUndefined()
      await ui.unmount()
    })

    test('an ordinary prompt drafts nothing; NONE from the model shows no band', async ($, on) => {
      const w = world(on, { reply: 'NONE' })
      await $.session.start({ cwd: '/proj', surface, isInteractive: true } as never)
      await send($, 'add a settings page')
      await w.clock.settle()
      expect(w.models).toEqual([])
      await send($, 'no, the other file')
      await w.clock.settle()
      expect(w.models).toEqual(['haiku'])
      const ui = await $.ui.mount(BAND(surface))
      expect(await ui.find({ text: /Save as rule/ })).toBeUndefined()
      await ui.unmount()
    })

    test('manual: no band by itself; /rules shows it, or says there is nothing', async ($, on) => {
      const w = world(on, { switches: { 'rules:mode': 'manual' } })
      await $.session.start({ cwd: '/proj', surface, isInteractive: true } as never)
      const empty = await $.command.run({ command: 'rules', args: '', origin: { kind: 'composer' }, presentation: PRESENT } as never)
      expect(empty.text).toBe('No correction to save yet.')
      await send($, 'never use npm here')
      await w.clock.settle()
      const ui = await $.ui.mount(BAND(surface))
      expect(await ui.find({ text: /Save as rule/ })).toBeUndefined()
      await $.command.run({ command: 'rules', args: '', origin: { kind: 'composer' }, presentation: PRESENT } as never)
      expect((await ui.find({ text: /Save as rule/ }))?.text).toContain('Save as rule')
      await ui.unmount()
    })

    test('off: no drafting, no band, and the command says so', async ($, on) => {
      const w = world(on, { switches: { rules: false } })
      await $.session.start({ cwd: '/proj', surface, isInteractive: true } as never)
      await send($, "no, don't do that")
      await w.clock.settle()
      expect(w.models).toEqual([])
      const c = await $.command.run({ command: 'rules', args: '', origin: { kind: 'composer' }, presentation: PRESENT } as never)
      expect(c.text).toBe('Lessons is off. Turn it on in the Mods tab.')
    })
  })
}

test('Open hands the saved file to the system opener', async ($, on) => {
  const w = world(on)
  const ran: string[][] = []
  on('process.run', (_, e) => {
    ran.push([...((e as { argv: string[] }).argv)])
    return { value: { exitCode: 0, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } } as never
  })
  await $.session.start({ cwd: '/proj', surface: 'desktop', isInteractive: true } as never)
  await send($, 'stop using npm')
  await w.clock.settle()
  const ui = await $.ui.mount(BAND('desktop'))
  await ui.press({ key: 'rules-everywhere' })
  await ui.press({ key: 'rules-open' })
  expect(ran).toEqual([['open', GLOBAL]])
  await ui.unmount()
})
