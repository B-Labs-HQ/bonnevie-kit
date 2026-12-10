// Feature: handoff. Near the context limit, writes a handoff of the whole chat and moves
// the work to a fresh chat. Spec: docs/DESIGN.md "handoff".
//
// What happens to the old chat is the person's choice in the Mods tab ("After a handoff").
// Keep this chat (the default): New chat opens a separate chat and leaves this one untouched.
// Replace this chat: it clears this chat and continues here. Decision 0005.
//
// How it reads the chat: `$.model.fork` asks one tool-less question over the session's own
// transcript as the main thread last sent it, so the prefix comes from the prompt cache.
// Where there is nothing to fork (or the fork fails), it falls back to `$.model.complete`
// over the transcript as text. A draft is written first so nothing is lost.
import { atom, read, update } from 'claude-code'
import type { EngineInterface, RenderInput, RenderElement } from 'claude-code'
import type { On } from '../kit/on'
import { spentLine, tokensOf } from '../kit/tokens'
import { choice, claudeDir, isHidden, isManual, isOn } from '../kit/config'
import { HANDOFF_AFTER } from '../kit/features'
import { ACCENT_TEXT, INK, MUTED, hairlineSvg, hairlineText, markSvg } from '../kit/brand'

const ID = 'handoff' as const
const OFF_LINE = 'Handoff is off. Turn it on in the Mods tab.'

/** The default threshold; with the window known, 80% of it when that is lower. */
export const HANDOFF_DEFAULT_TOKENS = 250_000

type Run = {
  step: 'reading' | 'writing' | 'saving' | 'ready' | 'failed'
  path: string
  words: number
  text: string
  error: string
}

const CONTEXT = atom({ plugin: 'bonnevie-kit', key: 'handoffContext' } as const, { tokens: 0, window: 0 })
const HIDDEN_AT = atom({ plugin: 'bonnevie-kit', key: 'handoffHiddenAt' } as const, 0)
const RUN = atom({ plugin: 'bonnevie-kit', key: 'handoffRun' } as const, null as Run | null)

const STEP_LABEL: Record<Run['step'], string> = {
  reading: 'Reading the chat',
  writing: 'Writing',
  saving: 'Saving',
  ready: 'ready',
  failed: 'failed',
}
const STEP_FRAC: Record<Run['step'], number> = { reading: 0.2, writing: 0.55, saving: 0.9, ready: 1, failed: 0 }

// ---------------------------------------------------------------- helpers

/** "262k" for 262_144; "900" under a thousand. */
export function kTokens(n: number) {
  return n >= 1000 ? `${Math.round(n / 1000)}k` : String(Math.max(0, Math.round(n)))
}

export function threshold(window: number) {
  return window > 0 ? Math.min(HANDOFF_DEFAULT_TOKENS, Math.floor(window * 0.8)) : HANDOFF_DEFAULT_TOKENS
}

const pad = (n: number) => String(n).padStart(2, '0')
function stamp(ms: number) {
  const d = new Date(ms)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`
}
function readable(ms: number) {
  const d = new Date(ms)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export function slugOf(text: string) {
  const words = text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter(w => w.length > 1)
    .slice(0, 6)
  const slug = words.join('-').slice(0, 40).replace(/-+$/, '')
  return slug || 'chat'
}

const countWords = (text: string) => (text.trim() ? text.trim().split(/\s+/).length : 0)

const EDIT_TOOLS = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit'])

type Msg = { role: 'user' | 'assistant'; text: string; toolUses?: { tool: string; input: Record<string, unknown> }[] }

function filesTouched(messages: readonly Msg[]) {
  const seen = new Set<string>()
  for (const m of messages) {
    for (const u of m.toolUses ?? []) {
      if (!EDIT_TOOLS.has(String(u.tool))) continue
      const p = u.input?.file_path ?? u.input?.notebook_path
      if (typeof p === 'string' && p) seen.add(p)
    }
  }
  return [...seen]
}

const clip = (text: string, n: number) => (text.length > n ? `${text.slice(0, n)}...` : text)

function draftOf(messages: readonly Msg[], files: readonly string[], at: number) {
  const users = messages.filter(m => m.role === 'user' && m.text.trim())
  const first = users[0]?.text ?? ''
  const last = users.at(-1)?.text ?? ''
  return [
    '# Handoff (draft)',
    '',
    `Saved ${readable(at)}. The full handoff is still being written; this draft keeps the essentials in case it does not finish.`,
    '',
    '## First request',
    '',
    clip(first.trim(), 1500) || '(none)',
    '',
    '## Latest request',
    '',
    clip(last.trim(), 1500) || '(none)',
    '',
    '## Files touched',
    '',
    files.length ? files.map(f => `- ${f}`).join('\n') : '- none recorded',
    '',
  ].join('\n')
}

function instructions(files: readonly string[]) {
  return [
    'Write a handoff of this whole conversation so that a fresh chat, with no memory of it, can carry on the work.',
    'Answer with the handoff alone, in Markdown, with no preamble, using exactly these sections:',
    '',
    '# Handoff: <a title of a few words>',
    '## Goal',
    '## Done',
    '## Left to do',
    '## Decisions (each with its reason)',
    '## Files touched (paths)',
    '## Open questions',
    '## Next step (one concrete action)',
    '',
    'Be specific: names, paths, commands, numbers, what was tried and failed. Plain words, no emoji. Under 900 words.',
    files.length ? `Files edited in this chat, from the tool log: ${files.join(', ')}.` : '',
    'You have no tools. Answer straight away.',
  ]
    .filter(Boolean)
    .join('\n')
}

function transcriptText(messages: readonly Msg[], limit = 300_000) {
  const lines = messages.map(m => {
    const tools = (m.toolUses ?? []).map(u => `[${u.tool}]`).join(' ')
    return `${m.role === 'user' ? 'USER' : 'ASSISTANT'}: ${m.text}${tools ? ` ${tools}` : ''}`
  })
  const all = lines.join('\n\n')
  return all.length > limit ? `(earlier part cut)\n${all.slice(all.length - limit)}` : all
}

async function freePath($: EngineInterface, dir: string, base: string) {
  let path = `${dir}/${base}.md`
  for (let n = 2; n < 50 && (await $.fs.exists(path).catch(() => false)); n++) path = `${dir}/${base}-${n}.md`
  return path
}

async function appendLog($: EngineInterface, dir: string, line: string) {
  const path = `${dir}/handoff.log`
  let old = ''
  try {
    if (await $.fs.exists(path)) old = String(await $.fs.read(path))
  } catch {
    old = ''
  }
  await $.fs.write(path, `${old}${line}\n`).catch(() => undefined)
}

// ---------------------------------------------------------------- the flow

export type HandoffResult = { ok: boolean; path: string; words: number; error?: string }

let running: Promise<HandoffResult> | null = null

/** Writes a handoff of the whole chat. Shared by the band, /refresh, the refresh tool and Cache Clock. */
export function startHandoff($: EngineInterface): Promise<HandoffResult> {
  if (!isOn(ID)) {
    $.ui.toast(OFF_LINE)
    return Promise.resolve({ ok: false, path: '', words: 0, error: OFF_LINE })
  }
  if (running) return running
  running = runHandoff($).finally(() => {
    running = null
  })
  return running
}

async function setRun($: EngineInterface, run: Run | null) {
  await update($, RUN, () => run)
}

async function runHandoff($: EngineInterface): Promise<HandoffResult> {
  const at = await $.clock.now()
  const dir = `${await claudeDir($)}/handoffs`
  const sessionId = await $.session.id().catch(() => '')
  let run: Run = { step: 'reading', path: '', words: 0, text: '', error: '' }
  await setRun($, run)

  let messages: Msg[] = []
  try {
    messages = ((await $.session.messages()) as unknown as Msg[]) ?? []
  } catch {
    messages = []
  }
  const files = filesTouched(messages)
  const firstUser = messages.find(m => m.role === 'user' && m.text.trim())?.text ?? ''
  let path = ''
  try {
    path = await freePath($, dir, `${stamp(at)}-${slugOf(firstUser)}`)
    await $.fs.write(path, draftOf(messages, files, at))
  } catch (err) {
    path = ''
    void err
  }

  run = { ...run, step: 'writing', path }
  await setRun($, run)

  const ask = instructions(files)
  let text = ''
  let via = 'fork'
  let failure = ''
  const fork = await $.model.fork({ prompt: ask }).catch(err => ({ isAnswered: false as const, reason: String(err) }))
  // What the handoff's model call used, shown after it is written (Miggy 2026-12-10).
  let used = 0
  let usedModel = await $.session.model().catch(() => 'sonnet')
  if (fork.isAnswered) used += tokensOf(fork.usage)
  if (fork.isAnswered && fork.text.trim()) {
    text = fork.text.trim()
  } else {
    via = 'complete'
    failure = 'reason' in fork ? String(fork.reason) : 'no reply'
    if (messages.length) {
      const model = await $.session.model().catch(() => 'sonnet')
      const done = await $.model
        .complete({
          model,
          system: 'You write handoff notes that let a fresh chat continue earlier work.',
          prompt: `${ask}\n\nThe conversation:\n\n${transcriptText(messages)}`,
          maxTokens: 4000,
        })
        .catch(err => ({ isAnswered: false as const, reason: String(err) }))
      if (done.isAnswered) {
        used += tokensOf(done.usage)
        usedModel = model
      }
      if (done.isAnswered && done.text.trim()) text = done.text.trim()
      else failure = 'reason' in done ? String(done.reason) : 'no reply'
    }
  }

  if (!text) {
    const error = failure === 'nothing-to-fork' ? 'nothing to hand off yet' : `the model call failed (${failure})`
    run = { ...run, step: 'failed', error }
    await setRun($, run)
    await appendLog($, dir, `${readable(at)} | ${sessionId} | failed | ${path || '-'} | ${error}`)
    return { ok: false, path, words: 0, error }
  }

  run = { ...run, step: 'saving' }
  await setRun($, run)
  const body = `${text}\n\n---\nWritten ${readable(at)} from chat ${sessionId || 'unknown'} by the BonnevieLabs™ Kit.${sessionId ? ` That chat reopens with: claude --resume ${sessionId}` : ''}\n`
  try {
    if (!path) path = await freePath($, dir, `${stamp(at)}-${slugOf(firstUser)}`)
    await $.fs.write(path, body)
  } catch (err) {
    const error = `could not save (${String(err).slice(0, 80)})`
    run = { ...run, step: 'failed', error, text: body }
    await setRun($, run)
    await appendLog($, dir, `${readable(at)} | ${sessionId} | failed | ${path || '-'} | ${error}`)
    return { ok: false, path, words: 0, error }
  }
  const words = countWords(text)
  const { tokens } = await read($, CONTEXT)
  run = { step: 'ready', path, words, text: body, error: '' }
  await setRun($, run)
  const spent = spentLine('Handoff', used, [usedModel])
  if (spent) $.ui.toast(spent)
  await appendLog($, dir, `${readable(at)} | ${sessionId} | ready | ${path} | ${words} words | ${kTokens(tokens)} context | via ${via}`)
  return { ok: true, path, words }
}

// ---------------------------------------------------------------- actions

function openerFor(home: string, path: string): string[] {
  if (/^[a-zA-Z]:\//.test(home) || home.includes('\\')) return ['cmd', '/c', 'start', '', path]
  if (home.startsWith('/Users/')) return ['open', path]
  return ['xdg-open', path]
}

async function openFile($: EngineInterface, path: string) {
  if (!path) return
  const home = (await $.env.get('HOME').catch(() => undefined)) ?? (await $.env.get('USERPROFILE').catch(() => undefined)) ?? ''
  try {
    const r = await $.process.run(openerFor(home, path), { timeoutMs: 10_000 })
    if (r.exitCode !== 0) $.ui.toast(`Saved at ${path}`)
  } catch {
    $.ui.toast(`Saved at ${path}`)
  }
}

function newChatPrompt(run: Run) {
  return `Continue the work from this handoff. It is also saved at ${run.path}.\n\n${run.text}`
}

/** The longest prompt put in the app's link; a longer handoff goes as a pointer to its file. */
const LINK_PROMPT_MAX = 4000

/** The Claude desktop app's own link for a new Claude Code chat: prompt filled in, same folder. */
export function newChatLink(prompt: string, folder: string) {
  return `claude://code/new?q=${encodeURIComponent(prompt)}${folder ? `&folder=${encodeURIComponent(folder)}` : ''}&source=bonnevie-kit`
}

export function linkOpenerFor(home: string, url: string): string[] {
  // Windows: no cmd in between, which would cut the link at its first "&".
  if (/^[a-zA-Z]:\//.test(home) || home.includes('\\')) return ['rundll32', 'url.dll,FileProtocolHandler', url]
  if (home.startsWith('/Users/')) return ['open', url]
  return ['xdg-open', url]
}

/** Opens a claude:// link with the system's opener, only in the desktop app (in VS Code, on a phone or in the
 *  terminal the link would open a chat somewhere the person is not looking). A Mac is told by its system folder,
 *  not by where home is. Returns whether the opener ran. */
export async function openAppLink($: EngineInterface, surface: string | undefined, url: string): Promise<boolean> {
  if (surface !== 'desktop') return false
  try {
    const home = (await $.env.get('HOME').catch(() => undefined)) || (await $.env.get('USERPROFILE').catch(() => undefined)) || ''
    let argv = linkOpenerFor(home, url)
    if (argv[0] === 'xdg-open' && (await $.fs.exists('/System/Library/CoreServices').catch(() => false))) argv = ['open', url]
    return (await $.process.run(argv, { timeoutMs: 10_000 })).exitCode === 0
  } catch {
    return false
  }
}

/**
 * New chat: this chat is left exactly as it is. On the desktop the app's own link opens a
 * separate new chat with the handoff filled in; the person presses Return there. In the
 * terminal, or where the link does not open, the handoff is copied to paste into a new chat.
 */
async function newChat($: EngineInterface, surface: string | undefined) {
  const run = await read($, RUN)
  if (!run || run.step !== 'ready') return
  const text = newChatPrompt(run)
  const copied = await $.ui.copy({ text, surface: surface as never }).catch(() => ({ isCopied: false }))
  const pasteLine = copied.isCopied ? 'The handoff is copied: start a new chat and paste it.' : `The handoff is saved at ${run.path}.`
  if (surface === 'terminal') {
    $.ui.toast(`${pasteLine} This chat stays as it is.`)
    return
  }
  const prompt =
    text.length <= LINK_PROMPT_MAX ? text : `Continue the work from the handoff saved at ${run.path}. Read that file first, then carry on from its next step.`
  const folder = await $.session.cwd().catch(() => '')
  let opened = false
  try {
    opened = await openAppLink($, surface, newChatLink(prompt, folder))
  } catch {
    opened = false
  }
  const sessionId = await $.session.id().catch(() => '')
  await appendLog($, `${await claudeDir($)}/handoffs`, `${readable(await $.clock.now())} | ${sessionId} | new chat ${opened ? 'opened, this chat kept' : 'did not open, copied'} | ${run.path}`)
  $.ui.toast(opened ? 'New chat filled in: press Return there. This chat stays as it is.' : `Could not open a new chat. ${pasteLine} This chat stays as it is.`)
}

/**
 * Replace: /clear, then the handoff as the first prompt, in this same chat. The old
 * conversation leaves the app's list; `claude --resume <id>` in a terminal reopens it.
 * Where /clear can't run, copy and say so.
 */
async function replaceChat($: EngineInterface, surface: string | undefined) {
  const run = await read($, RUN)
  if (!run || run.step !== 'ready') return
  const text = newChatPrompt(run)
  const oldId = await $.session.id().catch(() => '')
  try {
    await appendLog($, `${await claudeDir($)}/handoffs`, `${readable(await $.clock.now())} | ${oldId} | replaced by the handoff | ${run.path} | reopen with: claude --resume ${oldId}`)
    await $.command.run({ command: 'clear' })
    await $.prompt.submit({ text })
  } catch {
    await $.ui.copy({ text, surface: surface as never }).catch(() => undefined)
    $.ui.toast('Handoff copied. Start a new chat and paste it.')
  }
}

async function copyRun($: EngineInterface, surface: string | undefined) {
  const run = await read($, RUN)
  if (!run?.text) return
  const r = await $.ui.copy({ text: run.text, surface: surface as never }).catch(() => ({ isCopied: false }))
  $.ui.toast(r.isCopied ? 'Handoff copied.' : `Could not copy. It is saved at ${run.path}`)
}

async function closeRun($: EngineInterface) {
  const { tokens } = await read($, CONTEXT)
  await update($, HIDDEN_AT, () => Math.max(1, tokens))
  await setRun($, null)
}

// ---------------------------------------------------------------- drawing

type Els = ReturnType<EngineInterface['ui']['resolve']>
type AnyEls = Els & { Svg?: unknown }
type Ctor = (p: Record<string, unknown>) => RenderElement
type Table = { Box: Ctor; Text: Ctor; Button: Ctor; Svg?: Ctor }

/** One quiet band segment: a label (INK, medium), a detail (MUTED), an optional hairline, quiet buttons. The band adds the b. mark. */
export function bandLine(
  els: AnyEls,
  surface: string,
  parts: {
    label: string
    detail?: string
    detailAccent?: boolean
    frac?: number
    hairlinePx?: number
    buttons?: { key: string; label: string; onPress: () => unknown; note?: string }[]
  },
): RenderElement {
  const { Box, Text, Button, Svg } = els as unknown as Table
  const desktop = surface !== 'terminal' && Svg !== undefined
  const px = parts.hairlinePx ?? 48
  const kids: RenderElement[] = []
  kids.push(
    <Text size="footnote" color={INK} weight="medium">
      {parts.label}
    </Text>,
  )
  if (parts.detail)
    kids.push(
      desktop ? (
        <Text size="footnote" color={parts.detailAccent ? ACCENT_TEXT : MUTED} tabular>
          {parts.detail}
        </Text>
      ) : parts.detailAccent ? (
        <Text color={ACCENT_TEXT}>{parts.detail}</Text>
      ) : (
        <Text dimColor>{parts.detail}</Text>
      ),
    )
  if (parts.frac !== undefined) {
    if (desktop && Svg) kids.push(<Svg source={hairlineSvg(px, parts.frac)} alt="" width={px} height={2} />)
    else {
      const [on, rest] = hairlineText(Math.max(4, Math.round(px / 6)), parts.frac)
      kids.push(
        <Text>
          <Text color={ACCENT_TEXT}>{on}</Text>
          <Text dimColor>{rest}</Text>
        </Text>,
      )
    }
  }
  for (const b of parts.buttons ?? []) {
    kids.push(<Button key={b.key} plain label={b.label} onPress={b.onPress} />)
    // A muted word or two that belongs to the button: "Keep warm saves 95%".
    if (b.note)
      kids.push(
        desktop ? (
          <Text key={`${b.key}-note`} size="footnote" color={MUTED} tabular>
            {b.note}
          </Text>
        ) : (
          <Text key={`${b.key}-note`} dimColor>
            {b.note}
          </Text>
        ),
      )
  }
  return (
    <Box flexDirection="row" alignItems="center" gap={1}>
      {kids}
    </Box>
  )
}

/** Stacks this feature's line over what the rest of the kit's chain drew. */
export async function stackBand(
  els: AnyEls,
  mine: RenderElement | null,
  below: Promise<RenderElement>,
): Promise<RenderElement> {
  const rest = await below
  if (!mine) return rest
  const { Box } = els as unknown as Table
  return (
    <Box flexDirection="column">
      {mine}
      {rest}
    </Box>
  )
}

async function drawHandoff($: EngineInterface, e: { surface: string; props: { isWorking: boolean; hasSurvey: boolean } }, els: AnyEls) {
  if (!isOn(ID) || e.props.hasSurvey) return null
  const run = await read($, RUN)
  const surface = e.surface
  if (run) {
    if (run.step === 'ready')
      return bandLine(els, surface, {
        label: 'Handoff',
        detail: `· ready · ${run.words} words`,
        buttons: [
          // The Mods tab's "After a handoff" picks which one shows: keep this chat (the default) or replace it.
          choice(ID, HANDOFF_AFTER) === 'replace'
            ? { key: 'handoff-replace', label: 'Replace this chat', onPress: () => replaceChat($, surface) }
            : { key: 'handoff-new', label: 'New chat', onPress: () => newChat($, surface) },
          { key: 'handoff-copy', label: 'Copy', onPress: () => copyRun($, surface) },
          { key: 'handoff-open', label: 'Open', onPress: () => openFile($, run.path) },
          { key: 'handoff-close', label: 'Close', onPress: () => closeRun($) },
        ],
      })
    if (run.step === 'failed')
      return bandLine(els, surface, {
        label: 'Handoff',
        detail: `· failed · ${run.error}`,
        buttons: [
          ...(run.path ? [{ key: 'handoff-open', label: 'Open draft', onPress: () => openFile($, run.path) }] : []),
          { key: 'handoff-close', label: 'Close', onPress: () => setRun($, null) },
        ],
      })
    return bandLine(els, surface, { label: 'Handoff', detail: `· ${STEP_LABEL[run.step]}`, frac: STEP_FRAC[run.step] })
  }
  // The offer: auto mode, shown, idle, past the threshold, not hidden in this chat.
  if (isManual(ID) || isHidden(ID) || e.props.isWorking) return null
  const ctx = await read($, CONTEXT)
  const hiddenAt = await read($, HIDDEN_AT)
  if (hiddenAt > 0 || ctx.tokens < threshold(ctx.window)) return null
  return bandLine(els, surface, {
    label: 'Context',
    detail: `· ${kTokens(ctx.tokens)}`,
    buttons: [
      { key: 'handoff-refresh', label: 'Refresh', onPress: () => startHandoff($) },
      // No Hide here: whether Handoff shows is the Mods switch alone (Miggy 2026-12-10: the band's Hide fought it).
    ],
  })
}

// ---------------------------------------------------------------- register

const TOOL_DESCRIPTION =
  'Writes a handoff of this whole chat (goal, done, left, decisions, files, open questions, next step) to a file, ' +
  'then offers to continue in a fresh chat. Call it only when the user asks to hand off, refresh, or move the work ' +
  'to a new chat. It takes a minute; answer with the path it returns.'

async function refreshContext($: EngineInterface) {
  try {
    const { context } = await $.session.usage()
    await update($, CONTEXT, () => ({ tokens: context.tokens ?? 0, window: context.window ?? 0 }))
  } catch {
    // keep the last reading
  }
}

export function registerHandoff(on: On) {
  // Every hook carries a matcher: the kit's modules share one `on`, where an event may be
  // hooked without one only once (register.tsx holds that for session.start).
  on('session.start', { cwd: /^/ }, async ($, e, next) => {
    const started = await next(e)
    try {
      await $.command.register({ name: 'refresh', description: 'Write a handoff of this chat and move to a fresh one.' })
      await $.tool.register({ name: 'refresh', description: TOOL_DESCRIPTION, inputSchema: { type: 'object', properties: {} } })
    } catch {
      // registration refused: the band still works
    }
    return started
  })

  on('turn.complete', { turnId: /^/ }, async ($, e, next) => {
    if (e.agentId === undefined) await refreshContext($)
    return next(e)
  })

  // A /compact or /clear empties the window: start the offer over.
  on('session.compact', { trigger: /^/ }, async ($, e, next) => {
    const done = await next(e)
    await update($, CONTEXT, () => ({ tokens: 0, window: 0 }))
    await update($, HIDDEN_AT, () => 0)
    return done
  })

  on('command.run', { command: 'refresh' }, async $ => {
    if (!isOn(ID)) return { text: OFF_LINE }
    if (running) return { text: 'A handoff is already being written.' }
    $.clock.after(0, () => {
      void startHandoff($)
    })
    return { text: 'Writing a handoff of this chat. The band above the prompt shows when it is ready.' }
  })

  on('tool.call', { tool: 'mcp__bonnevie-kit__refresh' }, async $ => {
    if (!isOn(ID)) return { result: OFF_LINE }
    const r = await startHandoff($)
    return {
      result: r.ok
        ? `Handoff saved at ${r.path} (${r.words} words). The band above the prompt offers New chat (it keeps or replaces this chat, as the Mods tab says), Copy and Open.`
        : `The handoff did not finish: ${r.error ?? 'unknown error'}.${r.path ? ` A draft is at ${r.path}.` : ''}`,
    }
  })

}

/** This feature's segment of the band above the prompt (kit/band.tsx draws the b. mark and the row). */
export async function handoffBand($: EngineInterface, e: RenderInput<'AbovePrompt'>) {
  return drawHandoff($, e, $.ui.resolve(e) as AnyEls)
}
