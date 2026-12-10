// Polish: the short-prompt half of Refine (the `brief` feature). See docs/DESIGN.md, "brief", and decision 0008.
//
// Miggy 2026-12-10: "from 0 to X amount of words, it just polishes the prompt... if it's longer, then it needs to
// structure it" and "polish should be always before you send... I don't like that there's like a polish thing
// above the prompt box". So: a short prompt (12 words up to Refine's word bar) is held, a cheap model (haiku) fixes
// its grammar and wording, and the better version goes in the reply box to send or edit. Nothing to fix: it goes
// as typed. The next send after a fill goes as is, whatever it says (the polished wording, an edit of it, or
// the original sent again), so the person always has the last word. Longer prompts are Structure's (brief.tsx).
//
// It runs with Refine on and in auto mode, unless "Polish short prompts" is off in Mods (`brief:polish` 0).
// `/polish <text>` puts a polished version of that text in the reply box at any time.
import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'
import type { On } from '../kit/on'
import { isManual, isOn, numberSetting } from '../kit/config'
import { briefWords, wordCount } from './brief'
import { spentLine, tokensOf } from '../kit/tokens'

const ID = 'brief' as const
export const COMMAND = 'polish'
export const POLISH_KEY = 'brief:polish'
const MODEL = 'haiku'
/** Prompts under 12 words go as typed (Miggy 2026-12-10: small 3- and 5-word prompts being polished was annoying). */
const MIN_WORDS = 12

/** Off by default (Miggy 2026-12-10); stored as 1 once turned on. */
export const polishOn = () => numberSetting(POLISH_KEY, 0, 0, 1) === 1

/** The wording last put in the reply box; while set, the next send goes as is (then it clears). */
const lastFill = atom({ plugin: 'bonnevie-kit', key: 'polishLastFill' } as const, '')

const SYSTEM = [
  'You are a writing coach. The person wrote a short message to an AI coding assistant and wants to become more',
  'grammatically correct, eloquent and articulate. Improve grammar, word choice and clarity only.',
  'Keep the exact meaning, the tone and roughly the length. Keep every name, path, number, command and code',
  'exactly as written. Do not add requests, politeness padding or details.',
  'If the message is already correct and clear, reply {"ok":true}.',
  'Otherwise reply with JSON only: {"better":"the improved message"}.',
].join(' ')

/** Only what the person typed: tagged blocks (pasted or injected context) and [Image: ...] lines are not theirs. */
export function ownText(raw: string): string {
  return raw
    .replace(/<([a-z][\w:-]*)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/^\s*\[(Image|Pasted)[^\]]*\]\s*$/gim, ' ')
    .trim()
}

/** Prose worth polishing: at least 12 words, under Refine's word bar (no limit at 0), not code, and all typed by the
 *  person: a prompt with a tagged block or a pasted/image line is left alone, because the polished text replaces the
 *  whole reply box and would drop those parts. */
export function isCoachable(raw: string): boolean {
  const text = ownText(raw)
  if (text !== raw.trim()) return false
  const n = wordCount(text)
  // Up to Refine's word bar; with the bar at 0 there is no top: every prompt is polished.
  const top = briefWords()
  if (n < MIN_WORDS || (top > 0 && n >= top)) return false
  return !/```|^\s{4}\S/m.test(text)
}

/** The better wording from the model's reply; '' when it found nothing to fix or said nothing usable. */
export function parseBetter(original: string, raw: string): string {
  const at = raw.indexOf('{')
  const end = raw.lastIndexOf('}')
  if (at < 0 || end <= at) return ''
  try {
    const j = JSON.parse(raw.slice(at, end + 1)) as { ok?: unknown; better?: unknown }
    if (j.ok === true) return ''
    const better = typeof j.better === 'string' ? j.better.trim() : ''
    const same = (a: string) => a.replace(/\s+/g, ' ').trim().toLowerCase()
    return better && same(better) !== same(original) ? better : ''
  } catch {
    return ''
  }
}

/** The better wording ('' for none) and what the call spent, as a line to show. */
async function polish($: EngineInterface, text: string): Promise<{ better: string; spent: string }> {
  try {
    const r = await $.model.complete({ model: MODEL, system: SYSTEM, prompt: `The message:\n${text}`, maxTokens: 400, effort: 'low', timeoutMs: 15000 })
    const spent = r.isAnswered ? spentLine('Polish', tokensOf(r.usage), [MODEL]) : ''
    return { better: r.isAnswered ? parseBetter(text, r.text) : '', spent }
  } catch {
    return { better: '', spent: '' }
  }
}

async function fillBox($: EngineInterface, text: string) {
  try {
    return (await $.prompt.fill({ text, mode: 'replace' })).isFilled
  } catch {
    return false
  }
}

/** Whether Polish will hold this prompt (so Think does not ask about it too). */
export async function willPolish($: EngineInterface, raw: string) {
  if (!isOn(ID) || isManual(ID) || !polishOn() || !isCoachable(raw)) return false
  return (await read($, lastFill)) === ''
}

export function registerPolish(on: On) {
  on('session.start', { isInteractive: [true, false] }, async ($, e, next) => {
    const r = await next(e)
    try {
      await $.command.register({ name: COMMAND, description: 'Polish the grammar and wording of a short prompt.', argumentHint: '<text>' }).catch(() => undefined)
    } catch {
      // Polishing still works without the command.
    }
    return r
  })

  on('prompt.submit', { origin: { kind: 'composer' } }, async ($, e, next) => {
    if (!isOn(ID) || isManual(ID) || !polishOn() || e.command || e.isMeta || e.origin?.kind !== 'composer' || e.attachments?.length) return next(e)
    if (!isCoachable(e.text)) return next(e)
    const own = ownText(e.text)
    // The first send after a fill goes as is: the polished wording, an edit of it, or the original again.
    if ((await read($, lastFill)) !== '') {
      await update($, lastFill, () => '')
      return next(e)
    }
    const { better, spent } = await polish($, own)
    if (!better || !(await fillBox($, better))) {
      // Nothing to fix still cost a check: say so, quietly.
      if (spent) $.ui.toast(`${spent} Nothing to fix.`)
      return next(e)
    }
    await update($, lastFill, () => better)
    return { drop: `Polished: the new wording is in the reply box. Send it, or edit it.${spent ? ` ${spent}` : ''}` }
  })

  on('command.run', { command: COMMAND }, async ($, e) => {
    if (!isOn(ID)) return { text: 'Refine is off. Turn it on in the Mods tab.' }
    const text = e.args.trim()
    if (!text) return { text: 'Polish: type /polish and the text to polish.' }
    const { better, spent } = await polish($, text)
    if (!better) return { text: `Polish: that reads well as it is.${spent ? ` ${spent}` : ''}` }
    await update($, lastFill, () => better)
    await fillBox($, better)
    return { text: `Polish: the polished wording is in the reply box.${spent ? ` ${spent}` : ''}` }
  })
}
