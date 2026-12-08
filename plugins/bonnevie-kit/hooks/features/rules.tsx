// Feature: rules (Rules). See docs/DESIGN.md, "rules".
//
// When the person corrects Claude ("no, don't...", "I told you...", "stop doing...",
// "always/never..."), a cheap heuristic notices it and a small model call drafts one short,
// general rule. A band offers to save it: Everywhere (<config>/CLAUDE.md), This project
// (./CLAUDE.md) or Skip. Saving appends `- <rule> (added YYYY-MM-DD)` under
// `## Rules from corrections`, creating the heading if missing, never duplicating a rule and
// never touching any other line of the file.
import { atom, read, update } from 'claude-code'
import type { EngineInterface, RenderInput } from 'claude-code'
import type { On } from '../kit/on'
import { INK, MUTED, markSvg } from '../kit/brand'
import { claudeDir, homeDir, isManual, isOn } from '../kit/config'
import { FEATURES } from '../kit/features'

const ID = 'rules' as const
const TITLE = FEATURES.find(f => f.id === ID)?.title ?? 'Rules'
const OFF_LINE = `${TITLE} is off. Turn it on in the Mods tab.`
export const HEADING = '## Rules from corrections'
const MODEL = 'haiku'

const DRAFT = atom({ plugin: 'bonnevie-kit', key: 'rulesDraft' } as const, null)
const SHOW = atom({ plugin: 'bonnevie-kit', key: 'rulesShow' } as const, false)
const SAVED = atom({ plugin: 'bonnevie-kit', key: 'rulesSaved' } as const, null)

// ---------------------------------------------------------------------------------------
// Pure parts, exported for the tests.

const CORRECTION = [
  /^\s*(no|nope|nah|wrong|stop|don'?t|do not|never|always|actually,? no)\b/i,
  /\b(i told you|i said|i already said|i asked you|as i said|stop (doing|using|adding|writing|saying|asking|telling)|don'?t ever|never (do|use|add|write|say|ask|tell|put|call)|always (use|do|add|write|check|ask|run|put|call)|please (don'?t|stop|never)|you (forgot|keep|kept|didn'?t|did not|should(n'?t| not)? have|always|never|ignored)|that'?s (wrong|not (right|what))|not what i (asked|wanted|meant|said)|from now on|how many times|why did you|why would you)\b/i,
]

/** True when the prompt reads like a correction of Claude's last move. */
export function looksLikeCorrection(text: string): boolean {
  const t = text.trim()
  if (t.length < 6 || t.startsWith('/')) return false
  return CORRECTION.some(re => re.test(t))
}

/** The rule as the model gave it, cleaned to one line; '' when there is none. */
export function cleanRule(raw: string): string {
  let r = raw.trim().split('\n').map(l => l.trim()).filter(Boolean)[0] ?? ''
  r = r.replace(/^(rule:\s*|[-*•]\s+)/i, '').replace(/\s*\(added \d{4}-\d{2}-\d{2}\)\s*$/i, '').trim()
  r = r.replace(/^["'`]+|["'`]+$/g, '').trim()
  if (!r || /^none\.?$/i.test(r) || r.length > 220) return ''
  return r
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/\(added \d{4}-\d{2}-\d{2}\)/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

/** Local YYYY-MM-DD for a clock reading. */
export function dateOf(ms: number): string {
  const d = new Date(ms)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

/**
 * The file's text with the rule added under the heading. `added` is false when the rule is
 * already there (the text comes back unchanged). Only lines are inserted; nothing else moves.
 */
export function appendRule(content: string, rule: string, date: string): { text: string; added: boolean } {
  const line = `- ${rule} (added ${date})`
  const lines = content.split('\n')
  const head = lines.findIndex(l => l.trim().toLowerCase() === HEADING.toLowerCase())
  if (head < 0) {
    const base = content.length === 0 ? '' : content.endsWith('\n') ? content : `${content}\n`
    const gap = base.length === 0 || base.endsWith('\n\n') ? '' : '\n'
    return { text: `${base}${gap}${HEADING}\n\n${line}\n`, added: true }
  }
  let end = lines.length
  for (let i = head + 1; i < lines.length; i++) {
    if (/^#{1,2}\s/.test(lines[i] ?? '')) {
      end = i
      break
    }
  }
  const want = norm(rule)
  for (let i = head + 1; i < end; i++) {
    const m = /^\s*[-*]\s+(.*)$/.exec(lines[i] ?? '')
    if (m && norm(m[1] ?? '') === want) return { text: content, added: false }
  }
  let last = head
  for (let i = head + 1; i < end; i++) if ((lines[i] ?? '').trim()) last = i
  const at = last === head ? head + 1 : last + 1
  const insert = last === head ? ['', line] : [line]
  const out = [...lines.slice(0, at), ...insert, ...lines.slice(at)]
  // A file whose section was last and had no closing newline still ends cleanly.
  return { text: out.join('\n'), added: true }
}

// ---------------------------------------------------------------------------------------

const SYSTEM = [
  'A person is correcting an AI coding assistant. Turn the correction into ONE short, general rule',
  'the assistant should follow from now on, written as an instruction to the assistant',
  '(for example: "Ask before deleting files." or "Use pnpm, not npm, in this repo.").',
  'Keep it under 25 words, no names of the person, no quotes, no preamble.',
  'If the message is not really a correction, or only fixes a one-off detail with no lesson in it, reply exactly NONE.',
].join(' ')

async function lastAssistantText($: EngineInterface): Promise<string> {
  try {
    const list = await $.session.messages()
    for (let i = list.length - 1; i >= 0; i--) {
      const r = list[i]
      if (r?.role === 'assistant' && typeof r.text === 'string' && r.text.trim()) return r.text.slice(-1500)
    }
  } catch {
    // Drafting works from the correction alone.
  }
  return ''
}

async function draftRule($: EngineInterface, correction: string) {
  const before = await lastAssistantText($)
  const prompt = `${before ? `What the assistant last said (for context):\n${before}\n\n` : ''}The person's message:\n${correction.slice(0, 4000)}`
  const r = await $.model.complete({ model: MODEL, system: SYSTEM, prompt, maxTokens: 120, effort: 'low', timeoutMs: 30000 })
  if (!r.isAnswered) return
  const rule = cleanRule(r.text)
  if (!rule) return
  await update($, DRAFT, () => ({ rule }))
  await update($, SAVED, () => null)
  await update($, SHOW, () => false)
}

function shown(path: string, home: string) {
  return home && path.startsWith(`${home}/`) ? `~${path.slice(home.length)}` : path
}

async function save($: EngineInterface, where: 'everywhere' | 'project') {
  const draft = await read($, DRAFT)
  if (!draft) return
  const dir = where === 'everywhere' ? await claudeDir($) : (await $.session.cwd()).replace(/\/+$/, '')
  const path = `${dir}/CLAUDE.md`
  let note = ''
  try {
    const exists = await $.fs.exists(path)
    const content = exists ? String(await $.fs.read(path)) : ''
    const { text, added } = appendRule(content, draft.rule, dateOf(await $.clock.now()))
    if (added) {
      await $.fs.write(path, text)
    } else {
      note = 'already there'
    }
  } catch {
    $.ui.toast(`Rules: could not write ${shown(path, await homeDir($))}`)
    return
  }
  const home = await homeDir($)
  await update($, SAVED, () => ({ path, shown: shown(path, home), note }))
  await update($, DRAFT, () => null)
  await update($, SHOW, () => false)
}

/** Opens the file with the system opener; mods' links open only https on the desktop app. */
async function openFile($: EngineInterface, path: string) {
  const windows = /^[A-Za-z]:\//.test(path)
  const tries: string[][] = windows ? [['cmd', '/c', 'start', '', path]] : [['open', path], ['xdg-open', path]]
  for (const argv of tries) {
    try {
      const r = await $.process.run(argv)
      if (r.exitCode === 0) return
    } catch {
      // Try the next opener.
    }
  }
  $.ui.toast(`Rules: saved in ${path}`)
}

async function skip($: EngineInterface) {
  await update($, DRAFT, () => null)
  await update($, SHOW, () => false)
}

type Row = { label: string; detail: string; buttons: Array<{ key: string; label: string; onPress: () => void }> }

function drawRow($: EngineInterface, e: RenderInput<'AbovePrompt'>, row: Row, below: unknown) {
  let tree
  if (e.surface === 'desktop') {
    const { Box, Text, Button, Svg } = $.ui.resolve(e)
    tree = (
      <Box key="rules-band" flexDirection="row" alignItems="center" gap={1}>
        <Svg source={markSvg(14)} alt="b." width={14} height={14} />
        <Text size="footnote" weight="medium" color={INK}>{row.label}</Text>
        <Text size="footnote" color={MUTED} wrap="truncate-end">{`· ${row.detail}`}</Text>
        {row.buttons.map(b => (
          <Button key={b.key} plain label={b.label} onPress={b.onPress} />
        ))}
      </Box>
    )
  } else {
    const { Box, Text, Button } = $.ui.resolve(e)
    tree = (
      <Box key="rules-band" flexDirection="row" gap={1}>
        <Text>{row.label}</Text>
        <Text dimColor wrap="truncate-end">{`· ${row.detail}`}</Text>
        {row.buttons.map(b => (
          <Button key={b.key} plain label={b.label} onPress={b.onPress} />
        ))}
      </Box>
    )
  }
  if (!below) return tree
  const { Box } = $.ui.resolve(e)
  return (
    <Box flexDirection="column">
      {tree}
      {below as never}
    </Box>
  )
}

export function registerRules(on: On) {
  // Matched (any session) so it does not collide with the kit's other session.start hooks.
  on('session.start', { isInteractive: [true, false] }, async ($, e, next) => {
    const r = await next(e)
    try {
      await $.command.register({
        name: 'rules',
        description: 'Save your last correction as a rule Claude keeps.',
      }).catch(() => undefined) // another plugin may own the name already: never take the session down
    } catch {
      // The band still works without the command.
    }
    return r
  })

  on('prompt.submit', { origin: { kind: 'composer' } }, async ($, e, next) => {
    const r = await next(e)
    if (!isOn(ID) || e.command || e.isMeta || e.origin?.kind !== 'composer') return r
    if (r && 'drop' in r && r.drop) return r
    // A new prompt retires the "Saved" line.
    if (await read($, SAVED)) await update($, SAVED, () => null)
    if (!looksLikeCorrection(e.text)) return r
    const text = e.text
    // Drafting never holds up the prompt: it runs once the prompt is in.
    $.clock.after(0, () => {
      void draftRule($, text).catch(() => undefined)
    })
    return r
  })

  on('command.run', { command: 'rules' }, async $ => {
    if (!isOn(ID)) return { text: OFF_LINE }
    const draft = await read($, DRAFT)
    if (!draft) return { text: 'No correction to save yet.' }
    await update($, SHOW, () => true)
    return { text: `Rule draft is above the prompt: ${draft.rule}` }
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey || !isOn(ID)) return next(e)
    const [draft, saved, show] = await Promise.all([read($, DRAFT), read($, SAVED), read($, SHOW)])
    let row: Row | null = null
    if (draft && (!isManual(ID) || show)) {
      row = {
        label: 'Save as rule',
        detail: draft.rule,
        buttons: [
          { key: 'rules-everywhere', label: 'Everywhere', onPress: () => void save($, 'everywhere') },
          { key: 'rules-project', label: 'This project', onPress: () => void save($, 'project') },
          { key: 'rules-skip', label: 'Skip', onPress: () => void skip($) },
        ],
      }
    } else if (saved) {
      row = {
        label: saved.note ? 'Already saved' : 'Saved',
        detail: saved.shown,
        buttons: [
          { key: 'rules-open', label: 'Open', onPress: () => void openFile($, saved.path) },{ key: 'rules-close', label: 'Close', onPress: () => void update($, SAVED, () => null) }],
      }
    }
    if (!row) return next(e)
    return drawRow($, e, row, await next(e))
  })
}
