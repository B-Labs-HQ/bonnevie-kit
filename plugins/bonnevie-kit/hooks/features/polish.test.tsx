// Polish (Refine's short-prompt half): holds a short prompt and puts a better wording in the reply box;
// sends as typed when nothing needs fixing; never on long prompts (Structure's) or code.
import { describe, expect, mock, test } from 'claude-code/testing'
import type { On } from 'claude-code'
import { isCoachable, parseBetter } from './polish'

const HOME = '/home/t'
const SWITCHES = `${HOME}/.claude/mods/switches.json`
const USAGE = { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 }
const ROUGH = 'can u check if the deploy is finish and tell me if the site is up'
const BETTER = '{"better":"Could you check whether the deploy has finished?"}'

type World = { submitted: string[]; filled: string[]; models: string[]; clock: ReturnType<typeof mock.clock> }

function world(on: On, opts: { switches?: object; reply?: string } = {}): World {
  const w: World = { submitted: [], filled: [], models: [], clock: mock.clock(on, { now: 1_765_000_000_000 }) }
  // Polish starts off (Miggy 2026-12-10); these tests turn it on unless they say otherwise.
  const files: Record<string, string> = { [SWITCHES]: JSON.stringify({ 'brief:polish': 1, ...(opts.switches ?? {}) }) }
  mock.env(on, { HOME })
  mock.store(on)
  on('fs.exists', (_, e) => ({ value: e.path in files }))
  on('fs.read', (_, e) => (e.path in files ? { value: files[e.path] ?? '' } : { deny: 'ENOENT' }))
  on('fs.write', (_, e) => {
    files[e.path] = e.text
    return { value: undefined }
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }) as never)
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('tool.register', (_, e) => ({ value: { tool: String((e as { name?: string }).name ?? '') } }) as never)
  on('prompt.submit', (_, e) => {
    w.submitted.push(e.text)
    return { text: e.text }
  })
  on('prompt.read', () => ({ value: { text: '', cursor: 0 } }))
  on('prompt.fill', (_, e) => {
    w.filled.push(e.text)
    return { isFilled: true }
  })
  on('model.complete', (_, e) => {
    w.models.push(e.model)
    const isPolish = String(e.system ?? '').startsWith('You are a writing coach')
    return { value: { isAnswered: true, text: isPolish ? (opts.reply ?? BETTER) : '{}', usage: USAGE } }
  })
  return w
}

const send = (p: { prompt: { submit: (a: never) => Promise<unknown> } }, text: string) =>
  p.prompt.submit({ text, origin: { kind: 'composer' }, wait: false } as never)

const FIXED = 'Could you check whether the deploy has finished?'

describe('polish: pure parts', () => {
  test('12+ words of prose are polished; short prompts, long prompts and code are not', () => {
    expect(isCoachable(ROUGH)).toBe(true)
    expect(isCoachable('yes')).toBe(false)
    expect(isCoachable('can u check the deploy'), 'under 12 words goes as typed').toBe(false)
    expect(isCoachable(Array.from({ length: 160 }, (_, i) => `w${i}`).join(' ')), "long prompts are Structure's").toBe(false)
    expect(isCoachable('fix this\n```\nconst a = 1\n```')).toBe(false)
    expect(isCoachable(`why does <b>Total</b> render outside the cell on the invoice page in Safari today`), 'a tag would be lost').toBe(false)
    expect(isCoachable(`${ROUGH}\n[Image #1]`), 'an image line would be lost').toBe(false)
  })
  test('the better wording parses from the reply; "ok" or the same wording is nothing', () => {
    expect(parseBetter(ROUGH, BETTER)).toBe(FIXED)
    expect(parseBetter(ROUGH, '{"ok":true}')).toBe('')
    expect(parseBetter(ROUGH, `{"better":"${ROUGH}"}`)).toBe('')
    expect(parseBetter(ROUGH, 'no json')).toBe('')
  })
})

for (const surface of ['terminal', 'desktop'] as const) {
  describe(`polish on ${surface}`, () => {
    test('holds a rough prompt, fills the box, and the polished one then goes as is', async ($, on) => {
      const w = world(on)
      await $.session.start({ cwd: '/p', surface, isInteractive: true } as never)
      const r = await send($, ROUGH)
      expect(r).toHaveProperty('drop')
      expect(w.submitted).toEqual([])
      expect(w.filled).toEqual([FIXED])
      await send($, FIXED)
      expect(w.submitted).toEqual([FIXED])
      expect(w.models, 'the polished wording is not checked again').toEqual(['haiku'])
    })

    test('sending the original again after a fill goes as typed, once', async ($, on) => {
      const w = world(on)
      await $.session.start({ cwd: '/p', surface, isInteractive: true } as never)
      await send($, ROUGH)
      await send($, ROUGH)
      expect(w.submitted, 'the person has the last word').toEqual([ROUGH])
      expect(w.models).toEqual(['haiku'])
      await send($, ROUGH)
      expect(w.models, 'a later prompt is checked again').toEqual(['haiku', 'haiku'])
    })

    test('the bar at 0 polishes every prompt, long ones too, and says what it used', async ($, on) => {
      const w = world(on, { switches: { 'brief:words': 0 } })
      await $.session.start({ cwd: '/p', surface, isInteractive: true } as never)
      const long = `${ROUGH} ${Array.from({ length: 140 }, (_, i) => `word${i}`).join(' ')}`
      const r = (await send($, long)) as { drop?: string }
      expect(w.models, 'no Structure offer, Polish instead').toEqual(['haiku'])
      expect(w.filled).toEqual([FIXED])
      expect(r.drop).toContain('Polish used 2 tokens (Haiku).')
    })

    test('nothing to fix: it goes as typed', async ($, on) => {
      const w = world(on, { reply: '{"ok":true}' })
      await $.session.start({ cwd: '/p', surface, isInteractive: true } as never)
      await send($, FIXED)
      expect(w.submitted).toEqual([FIXED])
      expect(w.filled).toEqual([])
    })

    test('"Polish short prompts" off, or Refine manual: no model call', async ($, on) => {
      const w = world(on, { switches: { 'brief:polish': 0 } })
      await $.session.start({ cwd: '/p', surface, isInteractive: true } as never)
      await send($, ROUGH)
      expect(w.submitted).toEqual([ROUGH])
      expect(w.models).toEqual([])
    })

    test('/polish <text> puts the polished text in the box', async ($, on) => {
      const w = world(on, { switches: { 'brief:mode': 'manual' } })
      await $.session.start({ cwd: '/p', surface, isInteractive: true } as never)
      await send($, ROUGH)
      expect(w.models).toEqual([])
      const c = (await $.command.run({ command: 'polish', args: ROUGH, origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 100 } } as never)) as { text: string }
      expect(c.text).toContain('reply box')
      expect(w.filled).toEqual([FIXED])
    })
  })
}
