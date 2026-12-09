// Feature: brief (Brief). See docs/DESIGN.md, "brief".
//
// Auto mode: a long, loose prompt (about 120+ words, no clear structure) gets one question
// in the engine's own dialog: "Shape this into a brief first?". On No (or a dismissed
// dialog) the prompt goes in exactly as typed. On Yes the prompt is held back, a small
// model call picks up to 3 questions about real gaps or clashes, and a four-part brief
// (The job · Why · Guardrails · Done means) is put in the prompt box for the person to
// check and send. Nothing is changed or sent without a yes; on any failure the original
// prompt goes back in the box.
//
// `/shape <text>` shapes that text. `/shape` alone shapes the next prompt sent in this chat.
// (The spec says `/brief`, but Claude Code ships a `/brief` of its own and refuses a plugin
// registering that name; see "Known limits" in docs/DESIGN.md.)
import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'
import type { On } from '../kit/on'
import { isManual, isOn, numberSetting } from '../kit/config'
import { FEATURES } from '../kit/features'

const ID = 'brief' as const
const TITLE = FEATURES.find(f => f.id === ID)?.title ?? 'Brief'
const OFF_LINE = `${TITLE} is off. Turn it on in the Mods tab.`
export const OFFER = 'Shape this into a brief first?'
export const LABELS = ['The job:', 'Why:', 'Guardrails:', 'Done means:'] as const
const QUESTION_MODEL = 'haiku'
const BRIEF_MODEL = 'sonnet'
/** Where Shape starts: a prompt this many words or longer (and loose) gets the offer. Set in the Mods tab
 *  with a 0 to 500 bar (Miggy 2026-12-09: "a smooth bar that I can scroll from 0-500", in words). */
export const WORDS_KEY = 'brief:words'
export const WORDS_DEFAULT = 120
export const WORDS_MAX = 500
export const briefWords = () => numberSetting(WORDS_KEY, WORDS_DEFAULT, 0, WORDS_MAX)
/** The slash command. `brief` is a built-in name the engine refuses to a plugin. */
export const COMMAND = 'shape'

const ARMED = atom({ plugin: 'bonnevie-kit', key: 'briefArmed' } as const, false)

// ---------------------------------------------------------------------------------------
// Pure parts, exported for the tests.

export const wordCount = (text: string) => (text.trim().match(/\S+/g) ?? []).length

/** At least the set word count (default 120) with no clear structure: few list items, headings or labelled lines. */
export function isLoose(raw: string): boolean {
  // Only what the person typed counts: tagged blocks (pasted or injected context) and
  // [Image: ...] lines are not a brain dump, and must not push a short ask over the line.
  const text = raw.replace(/<([a-z][\w:-]*)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ').replace(/^\s*\[(Image|Pasted)[^\]]*\]\s*$/gim, ' ')
  if (wordCount(text) < Math.max(1, briefWords())) return false
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean)
  const structured = lines.filter(l => /^([-*•]\s|\d+[.)]\s|#{1,6}\s|[A-Z][\w ]{1,30}:\s)/.test(l)).length
  if (structured >= 3) return false
  if (LABELS.every(label => text.includes(label))) return false
  return true
}

export type Gap = { question: string; options: string[] }

/** Up to 3 questions from the model's JSON reply; [] when it found none or said nothing usable. */
export function parseGaps(raw: string): Gap[] {
  const at = raw.indexOf('{')
  const end = raw.lastIndexOf('}')
  if (at < 0 || end <= at) return []
  try {
    const j = JSON.parse(raw.slice(at, end + 1)) as { questions?: unknown }
    if (!Array.isArray(j.questions)) return []
    const out: Gap[] = []
    for (const q of j.questions) {
      const question = typeof (q as Gap)?.question === 'string' ? (q as Gap).question.trim() : ''
      const options = Array.isArray((q as Gap)?.options)
        ? (q as Gap).options.filter((o): o is string => typeof o === 'string' && o.trim().length > 0).map(o => o.trim().slice(0, 60))
        : []
      if (!question) continue
      out.push({ question: question.endsWith('?') ? question : `${question}?`, options: options.slice(0, 3) })
      if (out.length === 3) break
    }
    return out
  } catch {
    return []
  }
}

/** The brief as the model wrote it, trimmed to its four parts; '' when a part is missing. */
export function cleanBrief(raw: string): string {
  const text = raw.replace(/\r/g, '').replace(/\*\*/g, '').trim()
  const start = text.indexOf(LABELS[0])
  if (start < 0) return ''
  const body = text.slice(start).trim()
  return LABELS.every(label => body.includes(label)) ? body : ''
}

// ---------------------------------------------------------------------------------------

const GAPS_SYSTEM = [
  'You help a person turn a long, loose request to an AI coding assistant into a clear brief.',
  'Find at most 3 real gaps or clashes in the request: things the assistant would otherwise have to guess,',
  'or parts that contradict each other. Skip anything the request already answers. Skip nice-to-know details.',
  'Reply with JSON only: {"questions":[{"question":"...?","options":["...","..."]}]},',
  'each question short and plain, with 2 or 3 short answer options (1 to 5 words each).',
  'Reply {"questions":[]} when nothing real is missing.',
].join(' ')

const BRIEF_SYSTEM = [
  "Rewrite the person's request as a four-part brief for an AI coding assistant, in the person's own voice",
  '(first person, addressed to the assistant). Use exactly these four labels, each starting its own line and followed by its text:',
  '"The job:", "Why:", "Guardrails:", "Done means:". Keep every concrete detail (names, paths, numbers, limits).',
  'Fold in the answers given. Add nothing the person did not say or answer; where a part was not given, say so briefly.',
  'Plain text, no markdown, no preamble, nothing after the four parts.',
].join(' ')

async function fillBox($: EngineInterface, text: string) {
  try {
    const box = await $.prompt.read().catch(() => ({ text: '' }))
    const draft = (box as { text?: string }).text ?? ''
    const r = await $.prompt.fill(draft.trim() ? { text: `\n\n${text}`, mode: 'append' } : { text, mode: 'replace' })
    if (r.isFilled) return true
  } catch {
    // Fall through to the clipboard.
  }
  try {
    await $.ui.copy({ text })
    $.ui.toast('Brief: the prompt box was busy, so the text is on your clipboard.')
  } catch {
    $.ui.toast('Brief: could not put the text in the prompt box.')
  }
  return false
}

async function askGaps($: EngineInterface, request: string): Promise<Array<{ question: string; answer: string }>> {
  const r = await $.model.complete({
    model: QUESTION_MODEL,
    system: GAPS_SYSTEM,
    prompt: `The request:\n${request}`,
    maxTokens: 600,
    effort: 'low',
    timeoutMs: 30000,
  })
  if (!r.isAnswered) return []
  const answers: Array<{ question: string; answer: string }> = []
  for (const gap of parseGaps(r.text)) {
    try {
      const answer = await $.ui.ask(gap.question, gap.options.length >= 2 ? { options: gap.options, header: 'Brief' } : { header: 'Brief' })
      if (answer.trim()) answers.push({ question: gap.question, answer: answer.trim() })
    } catch {
      // Dismissed: that gap stays open in the brief.
    }
  }
  return answers
}

/** Shapes `request` into a brief and puts it in the prompt box. Never loses the request. */
export async function shape($: EngineInterface, request: string) {
  try {
    const answers = await askGaps($, request)
    const qa = answers.length ? `\n\nAnswers to questions about it:\n${answers.map(a => `- ${a.question} ${a.answer}`).join('\n')}` : ''
    const r = await $.model.complete({
      model: BRIEF_MODEL,
      system: BRIEF_SYSTEM,
      prompt: `The request:\n${request}${qa}`,
      maxTokens: 1500,
      timeoutMs: 90000,
    })
    const brief = r.isAnswered ? cleanBrief(r.text) : ''
    if (!brief) {
      await fillBox($, request)
      $.ui.toast('Brief: could not shape it. Your prompt is back in the box.')
      return
    }
    await fillBox($, brief)
  } catch {
    await fillBox($, request)
    $.ui.toast('Brief: could not shape it. Your prompt is back in the box.')
  }
}

const HOLD = 'Brief: shaping your prompt. It will be in the prompt box to check and send.'

export function registerBrief(on: On) {
  // Matched (any session) so it does not collide with the kit's other session.start hooks.
  on('session.start', { isInteractive: [true, false] }, async ($, e, next) => {
    const r = await next(e)
    try {
      await $.command.register({
        name: 'shape',
        description: 'Shape a long prompt into a brief: The job, Why, Guardrails, Done means.',
        argumentHint: '[text]',
      }).catch(() => undefined) // another plugin may own the name already: never take the session down
    } catch {
      // The offer still works without the command.
    }
    return r
  })

  on('prompt.submit', { origin: { kind: 'composer' } }, async ($, e, next) => {
    if (!isOn(ID) || e.command || e.isMeta || e.origin?.kind !== 'composer' || e.attachments?.length) return next(e)
    const text = e.text
    if (await read($, ARMED)) {
      await update($, ARMED, () => false)
      $.clock.after(0, () => void shape($, text))
      return { drop: HOLD }
    }
    if (isManual(ID) || !isLoose(text)) return next(e)
    let answer = ''
    try {
      answer = await $.ui.ask(OFFER, { options: ['Yes', 'No'], header: 'Brief' })
    } catch {
      answer = ''
    }
    if (answer !== 'Yes') return next(e)
    $.clock.after(0, () => void shape($, text))
    return { drop: HOLD }
  })

  on('command.run', { command: 'shape' }, async ($, e) => {
    if (!isOn(ID)) return { text: OFF_LINE }
    const text = e.args.trim()
    if (!text) {
      await update($, ARMED, () => true)
      return { text: 'Brief: the next prompt you send will be shaped first.' }
    }
    $.clock.after(0, () => void shape($, text))
    return { text: 'Brief: shaping it. It will be in the prompt box to check and send.' }
  })
}
