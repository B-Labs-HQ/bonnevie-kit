// Brief: offer on a long loose prompt, shape on yes, never touch the prompt on no; manual and
// off modes; `/brief` armed and with text. Model calls and the dialog are mocked.
import { describe, expect, mock, test } from 'claude-code/testing'
import type { On } from 'claude-code'
import { cleanBrief, COMMAND, isLoose, OFFER, parseGaps } from './brief'

const HOME = '/home/t'
const SWITCHES = `${HOME}/.claude/mods/switches.json`
const USAGE = { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 }
const LONG = Array.from({ length: 170 }, (_, i) => `word${i}`).join(' ')
const BRIEF = 'The job: build the page.\nWhy: launch.\nGuardrails: no new deps.\nDone means: tests pass.'
const PRESENT = { isFullscreen: false, columns: 100 }

type World = { submitted: string[]; filled: string[]; asked: string[]; models: string[]; clock: ReturnType<typeof mock.clock> }

// The engine beneath the plugin: env, store, clock, an in-memory fs, the dialog, the model,
// the prompt box. `answers` are what the person picks in the dialog, in order.
function world(on: On, opts: { switches?: object; answers?: string[]; gaps?: string; brief?: string } = {}): World {
  const w: World = { submitted: [], filled: [], asked: [], models: [], clock: mock.clock(on, { now: 1_765_000_000_000 }) }
  const files: Record<string, string> = { [SWITCHES]: JSON.stringify(opts.switches ?? {}) }
  const answers = [...(opts.answers ?? [])]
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
  // Other kit features register tools at start; answer them so they do not get in the way.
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
  on('tool.call', { tool: 'AskUserQuestion' }, (_, e) => {
    const q = (e as unknown as { questions: Array<{ question: string }> }).questions[0]?.question ?? ''
    w.asked.push(q)
    return { result: { questions: (e as never as { questions: never[] }).questions, answers: { [q]: answers.shift() ?? 'No' } } } as never
  })
  on('model.complete', (_, e) => {
    w.models.push(e.model)
    const text = e.system?.includes('JSON') ? (opts.gaps ?? '{"questions":[]}') : (opts.brief ?? BRIEF)
    return { value: { isAnswered: true, text, usage: USAGE } }
  })
  return w
}

const start = (e: { session: { start: (a: never) => Promise<unknown> } }) =>
  e.session.start({ cwd: '/proj', surface: 'terminal', isInteractive: true } as never)
const send = (p: { prompt: { submit: (a: never) => Promise<unknown> } }, text: string) =>
  p.prompt.submit({ text, origin: { kind: 'composer' }, wait: false } as never)

describe('brief: pure parts', () => {
  test('long loose prompts are offered, short or structured ones are not', () => {
    expect(isLoose(LONG)).toBe(true)
    expect(isLoose('fix the bug')).toBe(false)
    expect(isLoose(`fix the bug <pasted_content id="1">${LONG}</pasted_content>`)).toBe(false)
    expect(isLoose(`fix the bug\n[Image: source: /tmp/a.png]\n<system-reminder>${LONG}</system-reminder>`)).toBe(false)
    expect(isLoose(`${LONG}\n- one\n- two\n- three`)).toBe(false)
  })
  test('gaps parse from the model reply, capped at 3', () => {
    const raw = 'Sure: {"questions":[{"question":"Which db","options":["Neon","SQLite"]},{"question":"a?"},{"question":"b?"},{"question":"c?"}]}'
    const gaps = parseGaps(raw)
    expect(gaps).toHaveLength(3)
    expect(gaps[0]).toEqual({ question: 'Which db?', options: ['Neon', 'SQLite'] })
    expect(parseGaps('no json')).toEqual([])
  })
  test('a brief needs all four parts', () => {
    expect(cleanBrief(`Here you go:\n**${BRIEF}**`)).toBe(BRIEF)
    expect(cleanBrief('The job: x\nWhy: y')).toBe('')
  })
})

for (const surface of ['terminal', 'desktop'] as const) {
  describe(`brief on ${surface}`, () => {
    test('auto: yes holds the prompt, asks the gaps, and fills the box with the brief', async ($, on) => {
      const w = world(on, { answers: ['Yes', 'Neon'], gaps: '{"questions":[{"question":"Which db?","options":["Neon","SQLite"]}]}' })
      await $.session.start({ cwd: '/proj', surface, isInteractive: true } as never)
      const r = await send($, LONG)
      expect(r).toHaveProperty('drop')
      expect(w.submitted).toEqual([])
      await w.clock.settle()
      expect(w.asked).toEqual([OFFER, 'Which db?'])
      expect(w.filled).toEqual([BRIEF])
      expect(w.models).toEqual(['haiku', 'sonnet'])
    })

    test('auto: no sends the prompt unchanged and calls no model', async ($, on) => {
      const w = world(on, { answers: ['No'] })
      await start($)
      await send($, LONG)
      await w.clock.settle()
      expect(w.submitted).toEqual([LONG])
      expect(w.asked).toEqual([OFFER])
      expect(w.models).toEqual([])
      expect(w.filled).toEqual([])
    })

    test('auto: it asks every time a brain dump comes in', async ($, on) => {
      const w = world(on, { answers: ['No', 'No'] })
      await start($)
      await send($, LONG)
      await send($, LONG)
      await w.clock.settle()
      expect(w.asked).toEqual([OFFER, OFFER])
    })

    test('a failed brief puts the original prompt back in the box', async ($, on) => {
      const w = world(on, { answers: ['Yes'], brief: 'nonsense' })
      await start($)
      await send($, LONG)
      await w.clock.settle()
      expect(w.filled).toEqual([LONG])
    })

    test('manual: no offer; /structure alone structures the next prompt, then disarms', async ($, on) => {
      const w = world(on, { switches: { 'brief:mode': 'manual' } })
      await start($)
      await send($, LONG)
      expect(w.asked).toEqual([])
      expect(w.submitted).toEqual([LONG])
      const c = await $.command.run({ command: COMMAND, args: '', origin: { kind: 'composer' }, presentation: PRESENT } as never)
      expect(c.text).toContain('next prompt')
      await send($, 'short one')
      await w.clock.settle()
      expect(w.filled).toEqual([BRIEF])
      await send($, 'after')
      expect(w.submitted).toEqual([LONG, 'after'])
    })

    test('/structure <text> structures that text', async ($, on) => {
      const w = world(on)
      await start($)
      await $.command.run({ command: COMMAND, args: 'make the thing', origin: { kind: 'composer' }, presentation: PRESENT } as never)
      await w.clock.settle()
      expect(w.filled).toEqual([BRIEF])
    })

    test('off: no offer, and the command says so', async ($, on) => {
      const w = world(on, { switches: { brief: false } })
      await start($)
      await send($, LONG)
      expect(w.asked).toEqual([])
      expect(w.submitted).toEqual([LONG])
      const c = await $.command.run({ command: COMMAND, args: 'x', origin: { kind: 'composer' }, presentation: PRESENT } as never)
      expect(c.text).toBe('Refine is off. Turn it on in the Mods tab.')
    })
  })
}
