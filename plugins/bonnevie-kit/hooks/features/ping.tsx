// Feature: ping. Puts a short line on the person's phone through their own Telegram bot
// when a chat they said yes to finishes, needs their answer, or fails. Ported from
// jmb-mods/ping and made portable; spec in docs/DESIGN.md ("ping").
//
// The rule that matters: nothing goes to the phone from a chat where the person did not
// say yes (the band or /ping). The model cannot get round it: `notify` refuses while the
// chat's mode is off.
//
// Setup: the person's own bot. The token and chat id come from `/ping setup` (saved in
// the plugin store on this computer) or from the plugin's userConfig fields
// (`pingBotToken`, kept in secure storage, and `pingChatId`). Sending is one HTTPS call
// to the Telegram Bot API through $.http.fetch; nothing else runs on the host.
//
// Switches (kit/config.ts): off = nothing drawn, nothing sent, the tools and /ping
// refuse. Manual = no offers of its own (the long-turn band, the offer tool); /ping
// still turns pings on and notify still works.
import { atom, read, update } from 'claude-code'
import type { ElementTable, EngineInterface, RenderInput, PluginOptions } from 'claude-code'

import { INK, MUTED } from '../kit/brand'
import { isManual, isOn, refreshSwitches, setSwitch, switches } from '../kit/config'
import type { On } from '../kit/on'

type PingMode = 'off' | 'once' | 'on'
type Creds = { token: string; chatId: string }

const ID = 'ping'
const OFF_TEXT = 'Phone Alerts is off. Turn it on in the Mods tab.'
const API = 'https://api.telegram.org'

// The b. mark where the surface draws Svg; the terminal has none.

const mode = atom({ plugin: 'bonnevie-kit', key: 'pingMode' } as const, 'off' as PingMode)
const offer = atom({ plugin: 'bonnevie-kit', key: 'pingOffer' } as const, null as { about: string } | null)
const longRun = atom({ plugin: 'bonnevie-kit', key: 'pingLongRun' } as const, false)
const lastSent = atom({ plugin: 'bonnevie-kit', key: 'pingLastSent' } as const, '')

/** A turn this long offers a ping on its own. */
const LONG_MS = 60_000
/** In "on" mode a quick reply is not worth a ping unless it needs the person. */
const WORTH_MS = 45_000
/** A question left unanswered this long pings. */
const ASK_WAIT_MS = 60_000
/** Never two pings closer than this (a burst of turns, a loop gone wrong). */
const GAP_MS = 20_000
const SNIPPET = 380

// The plugin store is shared by every feature of the kit: keys carry the feature id.
const CREDS_KEY = 'ping:telegram'
const modeKey = (sid: string) => `ping:mode:${sid}`

// One module holds every feature, and the engine refuses a second matcher-less hook on
// the same event (register.tsx already holds session.start). A matcher that every
// input passes keeps each feature's hook its own.
const ANY_START = { isInteractive: [true, false] } as const
const ANY_PROMPT = { wait: [true, false] } as const
const ANY_TURN = { turnId: /(?:)/ } as const
const ANY_END = { reason: ['answer', 'aborted', 'refusal', 'error'] } as const

// Module variables start over on a reload; what the band draws lives in $.state.
let opts: PluginOptions = {}
let sid = ''
let label = ''
let running = false
let ready = false
let longTimer: { cancel: () => void } | undefined
let askThisTurn = ''
let lastAt = 0

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '')
const looksLikeToken = (t: string) => /^\d{5,}:[A-Za-z0-9_-]{30,}$/.test(t)

/** The bot token and chat id: /ping setup first, then the userConfig fields. */
async function creds($: EngineInterface): Promise<Partial<Creds>> {
  const saved = (await $.store.get(CREDS_KEY).catch(() => undefined)) as Partial<Creds> | undefined
  let token = str(saved?.token) || str(opts.pingBotToken)
  let chatId = str(saved?.chatId) || str(opts.pingChatId)
  if (!token || !chatId) {
    // A chat id typed in /config reaches us here too (the token field is secret, so it is not listed).
    const rows = await $.config.list().catch(() => [])
    const row = (k: string) => str(rows.find(r => r.key === `bonnevie-kit.${k}`)?.value)
    token ||= row('pingBotToken')
    chatId ||= row('pingChatId')
  }
  return { token: token || undefined, chatId: chatId || undefined }
}

async function refreshReady($: EngineInterface) {
  const c = await creds($)
  ready = Boolean(c.token && c.chatId)
  return ready
}

type TgReply = { ok: boolean; status: number; description?: string; result?: unknown }

/** One Bot API call. Never puts the token in what it returns. */
async function telegram($: EngineInterface, token: string, method: string, body: Record<string, unknown> = {}): Promise<TgReply> {
  try {
    const r = await $.http.fetch(`${API}/bot${token}/${method}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
    let j: { ok?: boolean; description?: string; result?: unknown } = {}
    try {
      j = JSON.parse(r.text) as typeof j
    } catch {
      // Not JSON: the status says enough.
    }
    return { ok: r.ok && j.ok !== false, status: r.status, description: j.description, result: j.result }
  } catch {
    return { ok: false, status: 0, description: 'could not reach Telegram' }
  }
}

const why = (r: TgReply) =>
  r.status === 401 || r.status === 404
    ? 'Telegram did not accept the bot token'
    : r.status === 403
      ? 'the bot cannot write to that chat (send the bot a message first, and do not block it)'
      : r.status === 400 && /chat not found/i.test(r.description ?? '')
        ? 'Telegram does not know that chat id'
        : (r.description ?? 'could not reach Telegram').slice(0, 160)

const SETUP_STEPS = [
  'Set up phone pings with your own Telegram bot (about two minutes):',
  '1. In Telegram, open @BotFather, send /newbot and follow the steps. It gives you a bot token that looks like 123456789:AA...',
  '2. Open your new bot (BotFather links to it) and send it any message, such as "hi".',
  '3. Back here, run /ping setup <token>. The kit finds your chat, saves both on this computer and sends a test ping.',
  'To keep the token out of the chat, put it in /config instead (BonnevieLabs Kit, "Ping: Telegram bot token", kept in secure storage), send the bot a message, then run /ping setup.',
].join('\n')

const NOT_SET_UP = 'Phone pings are not set up yet. Run /ping setup to connect your Telegram.'

/** The chat id of the newest message sent to the bot (a private chat when there is one). */
async function findChat($: EngineInterface, token: string): Promise<{ chatId?: string; reply: TgReply }> {
  const reply = await telegram($, token, 'getUpdates', { limit: 100, allowed_updates: ['message'] })
  if (!reply.ok || !Array.isArray(reply.result)) return { reply }
  type Chat = { id?: number | string; type?: string }
  const chats: Chat[] = (reply.result as { message?: { chat?: Chat }; edited_message?: { chat?: Chat } }[])
    .map(u => (u.message ?? u.edited_message)?.chat)
    .filter((c): c is Chat => c !== undefined && c.id !== undefined)
  const pick = [...chats].reverse().find(c => c.type === 'private') ?? chats.at(-1)
  return { chatId: pick ? String(pick.id) : undefined, reply }
}

async function project($: EngineInterface) {
  const cwd = await $.session.cwd().catch(() => '')
  return cwd.split(/[\\/]/).filter(Boolean).pop() ?? 'claude'
}

/** The chat's first prompt, short: tells the person which of their chats this is. */
async function chatLabel($: EngineInterface) {
  if (label) return label
  const rows = await $.session.messages().catch(() => [])
  const first = Array.isArray(rows) ? rows.find(r => r.role === 'user' && r.text.trim()) : undefined
  const t = (first?.text ?? '').replace(/<[^>]+>[\s\S]*?<\/[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
  label = t.length > 70 ? `${t.slice(0, 69)}…` : t
  return label
}

const plain = (s: string) =>
  s
    .replace(/```[\s\S]*?```/g, ' [code] ')
    .replace(/[*_`#>]/g, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()

const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s)
const pad = (n: number) => String(n).padStart(2, '0')
/** The person's local time, "14:02". */
const hhmm = (ms: number) => {
  const d = new Date(ms)
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`
}

async function send($: EngineInterface, text: string, force = false): Promise<string> {
  const now = await $.clock.now()
  if (!force && now - lastAt < GAP_MS) return 'skipped: another ping went out seconds ago'
  const c = await creds($)
  if (!c.token || !c.chatId) return 'not sent: not set up (run /ping setup)'
  const r = await telegram($, c.token, 'sendMessage', { chat_id: c.chatId, text, disable_web_page_preview: true })
  if (!r.ok) return `not sent: ${why(r)}`
  lastAt = now
  await update($, lastSent, () => hhmm(now))
  return 'sent'
}

async function headline($: EngineInterface, what: string) {
  const l = await chatLabel($)
  return `${await project($)} · ${what}${l ? `\n“${l}”` : ''}`
}

async function setMode($: EngineInterface, m: PingMode) {
  await update($, mode, () => m)
  if (m !== 'off') await update($, longRun, () => false)
  if (sid) await $.store.set(modeKey(sid), m).catch(() => undefined)
}

async function setup($: EngineInterface, args: string): Promise<string> {
  const words = args.split(/\s+/).filter(Boolean)
  if (words[0]?.toLowerCase() === 'clear') {
    await $.store.delete(CREDS_KEY).catch(() => undefined)
    await refreshReady($)
    return ready
      ? 'Cleared what /ping setup saved. A token and chat id in /config still apply.'
      : 'Cleared. Phone pings are not set up now.'
  }
  const typedToken = words.find(looksLikeToken)
  const typedChat = words.find(w => /^-?\d+$/.test(w))
  if (words.length && !typedToken && !typedChat) {
    return `That does not look like a bot token (digits, a colon, then a long code).\n\n${SETUP_STEPS}`
  }
  const had = await creds($)
  const token = typedToken ?? had.token
  if (!token) return SETUP_STEPS

  const me = await telegram($, token, 'getMe')
  if (!me.ok) return `Not saved: ${why(me)}. Copy the token again from @BotFather and run /ping setup <token>.`
  const botName = str((me.result as { username?: string } | undefined)?.username)

  let chatId = typedChat ?? (typedToken ? undefined : had.chatId)
  if (!chatId) {
    const found = await findChat($, token)
    if (!found.reply.ok && found.reply.status === 409) {
      return 'This bot has a webhook set, so the kit cannot read its messages. Run /ping setup <token> <chat id> with your chat id instead.'
    }
    chatId = found.chatId
  }
  if (!chatId) {
    if (typedToken) await $.store.set(CREDS_KEY, { token }).catch(() => undefined)
    return `Token ${typedToken ? 'saved' : 'found'}. Now open ${botName ? `@${botName}` : 'your bot'} in Telegram, send it any message, then run /ping setup again.`
  }
  await $.store.set(CREDS_KEY, { token, chatId }).catch(() => undefined)
  await refreshReady($)
  const said = await send($, `${await headline($, 'ping is set up')}\n\nPings from Claude Code arrive here.`, true)
  return said === 'sent'
    ? `Phone pings are set up${botName ? ` with @${botName}` : ''}. A test ping is on its way. Turn them on in a chat with /ping (once) or /ping on.`
    : `Saved, but the test ping was ${said}.`
}

/** The kit's tools are listed as mcp__<plugin>__<name>. */
const TOOL_OFFER = 'mcp__bonnevie-kit__offer' as const
const TOOL_NOTIFY = 'mcp__bonnevie-kit__notify' as const

export function registerPing(on: On, options: PluginOptions = {}) {
  opts = options

  on('session.start', ANY_START, async ($, e, next) => {
    sid = await $.session.id().catch(() => '')
    if (sid) {
      const saved = await $.store.get(modeKey(sid)).catch(() => undefined)
      if (saved === 'once' || saved === 'on') await update($, mode, () => saved as PingMode)
    }
    await refreshReady($).catch(() => undefined)
    // Before 1.0.0 Phone Alerts was on by default and an on switch was never saved. Someone who set up a bot then
    // keeps it on after the new default (off) arrives: a ready bot with no saved switch is saved as on, once.
    try {
      await refreshSwitches($)
      if (ready && switches().ping === undefined) await setSwitch($, 'ping', 'on', true)
    } catch {
      // Alerts still follow the default.
    }
    await $.command.register({
      name: 'ping',
      description:
        'Phone pings on Telegram for this chat: "/ping" pings once when this turn or the next ends, "/ping on" at every turn end that matters, "/ping off", "/ping test", "/ping setup" connects your own Telegram bot',
      argumentHint: '[on|off|test|setup]',
      immediate: true,
    }).catch(() => undefined) // another plugin may own the name already: never take the session down
    await $.tool.register({
      name: 'offer',
      description:
        "Ask the person, in one tap above the prompt, whether to ping their phone about something in this chat. " +
        'Use it when they are about to wait on something: a long build or deploy, a background session, a result that lands later, ' +
        'or work only they can do next. Not for normal back-and-forth, and at most once per thing. ' +
        'Do not also ask in your text; the band asks for you.',
      inputSchema: {
        type: 'object',
        properties: { about: { type: 'string', description: 'What the ping would be about, a few words: "the deploy finishes", "the tests pass".' } },
        required: ['about'],
      },
      isDeferred: false,
    })
    await $.tool.register({
      name: 'notify',
      description:
        "Ping the person's phone now with one short line (Telegram). Works only in a chat where they turned pings on; otherwise it is refused and you should use offer. " +
        'Use it for what they would want to know away from the screen: a job they are waiting on finished or failed, you are blocked on them. Never for routine progress. ' +
        'The turn-end ping is automatic, so do not call this just because you are finishing.',
      inputSchema: {
        type: 'object',
        properties: { text: { type: 'string', description: 'One or two plain sentences, the news first.' } },
        required: ['text'],
      },
      isDeferred: false,
    })
    return next(e)
  })

  on('prompt.submit', ANY_PROMPT, async ($, e, next) => {
    // The person typing again answers (or ignores) whatever the band was asking.
    if (!e.isMeta) {
      await update($, offer, () => null)
      await update($, longRun, () => false)
    }
    return next(e)
  }).catch(($, e, next) => next(e))

  on('turn.start', ANY_TURN, async ($, e, next) => {
    if (!isOn(ID) || e.agentId !== undefined) return next(e)
    running = true
    askThisTurn = ''
    await refreshReady($).catch(() => undefined)
    longTimer?.cancel()
    longTimer = $.clock.after(LONG_MS, () => {
      void (async () => {
        if (!running || !isOn(ID) || isManual(ID) || !ready) return
        if ((await read($, mode)) !== 'off' || (await read($, offer)) !== null) return
        await update($, longRun, () => true)
      })().catch(() => undefined)
    })
    return next(e)
  })

  on('turn.complete', ANY_END, async ($, e, next) => {
    const r = await next(e)
    if (e.agentId !== undefined) return r
    running = false
    longTimer?.cancel()
    longTimer = undefined
    await update($, longRun, () => false)
    const m = await read($, mode)
    if (!isOn(ID) || m === 'off' || e.isAborted) return r
    const answer = plain(e.answer ?? '')
    const ask = askThisTurn
    const needsYou = Boolean(ask) || /\?\s*$/.test(answer.slice(-200).split(/(?<=[.!])\s/).pop() ?? '')
    const failed = e.reason === 'error' || e.reason === 'refusal'
    if (m === 'on' && !needsYou && !failed && e.durationMs < WORTH_MS) return r
    const head = await headline($, failed ? 'stopped on an error' : needsYou ? 'needs you' : 'done')
    const body = cut(needsYou && ask ? ask : answer, SNIPPET)
    const said = await send($, `${head}\n\n${body}`, true)
    if (m === 'once' && said === 'sent') await setMode($, 'off')
    if (said !== 'sent') $.ui.toast(`Phone ping ${said}`)
    return r
  })

  // The kit's own tools, and the questions that wait on the person.
  on('tool.call', { tool: [TOOL_OFFER, TOOL_NOTIFY, 'AskUserQuestion', 'mcp__ccd_turn__wrap_up'] }, async ($, e, next) => {
    const tool = e.tool as string
    const args = e as unknown as Record<string, unknown>
    const arg = (k: string) => str(args[k])

    const mine = tool === TOOL_OFFER || tool === TOOL_NOTIFY
    if (mine && !isOn(ID)) return { result: `${OFF_TEXT} Do not retry.` } as never

    if (tool === TOOL_OFFER) {
      if ((await read($, mode)) !== 'off') return { result: 'Pings are already on in this chat. Carry on.' } as never
      if (isManual(ID)) {
        return { result: 'Not offered: ping offers are manual in this setup; the person turns pings on with /ping themselves. Do not retry or ask in your text.' } as never
      }
      if (!(await refreshReady($))) {
        return { result: 'Not offered: phone pings are not set up. If the person wants them, tell them once to run /ping setup. Do not retry.' } as never
      }
      const about = cut(arg('about') || 'this is done', 80)
      await update($, offer, () => ({ about }))
      await update($, longRun, () => false)
      return { result: 'Asked the person in the band above the prompt. Do not ask again in your text.' } as never
    }
    if (tool === TOOL_NOTIFY) {
      if ((await read($, mode)) === 'off') {
        return { result: `Not sent: the person has not turned pings on in this chat. If they would want one, call ${TOOL_OFFER}.` } as never
      }
      const text = arg('text')
      if (!text) return { result: 'Not sent: empty text.' } as never
      const said = await send($, `${await headline($, 'update')}\n\n${cut(text, 600)}`)
      return { result: said === 'sent' ? "Sent to the person's phone." : `Ping ${said}.` } as never
    }

    if (e.agentId !== undefined || !isOn(ID)) return next(e)

    // The desktop app's end-of-turn question: the turn-end ping says it.
    if (tool === 'mcp__ccd_turn__wrap_up' && arg('ask')) askThisTurn = arg('ask')

    // A question dialog: if the person has not answered in a minute and pings are on, tell the phone.
    if (tool === 'AskUserQuestion' && (await read($, mode)) !== 'off') {
      const qs = Array.isArray(args.questions) ? (args.questions as { question?: string }[]) : []
      const q = qs.map(x => x.question ?? '').filter(Boolean).join(' / ')
      askThisTurn = q || 'a question'
      const timer = $.clock.after(ASK_WAIT_MS, () => {
        void (async () => {
          await send($, `${await headline($, 'waiting on your answer')}\n\n${cut(q, SNIPPET)}`, true)
        })().catch(() => undefined)
      })
      try {
        return await next(e)
      } finally {
        timer.cancel()
      }
    }
    return next(e)
  }).catch(($, e, next) => next(e))

  on('command.run', { command: 'ping' }, async ($, e) => {
    if (!isOn(ID)) return { text: OFF_TEXT }
    const raw = e.args.trim()
    const [first = '', ...rest] = raw.split(/\s+/)
    const arg = first.toLowerCase()
    if (arg === 'setup') return { text: await setup($, rest.join(' ')) }
    if (arg === 'off') {
      await setMode($, 'off')
      await update($, offer, () => null)
      return { text: 'Phone pings are off for this chat.' }
    }
    if (!(await refreshReady($))) return { text: `${NOT_SET_UP}\n\n${SETUP_STEPS}` }
    if (arg === 'on') {
      await setMode($, 'on')
      return { text: 'Phone pings on for this chat: when a turn ends after real work, needs your answer, or fails.' }
    }
    if (arg === 'test') {
      const said = await send($, `${await headline($, 'test ping')}\n\nIf you can read this on your phone, pings work.`, true)
      return { text: said === 'sent' ? 'Test ping sent. Check Telegram.' : `Test ping ${said}.` }
    }
    if (arg && arg !== 'once') return { text: 'Say /ping, /ping on, /ping off, /ping test or /ping setup.' }
    await setMode($, 'once')
    return { text: running ? 'Will ping your phone when this turn ends.' : 'Will ping your phone when the next turn ends.' }
  })

}

/** This feature's segment of the band above the prompt (kit/band.tsx draws the b. mark and the row). */
export async function pingBand($: EngineInterface, e: RenderInput<'AbovePrompt'>) {
  if (!isOn(ID) || e.props.hasSurvey) return null
  const m = await read($, mode)
  const o = await read($, offer)
  const long = await read($, longRun)
  const sent = await read($, lastSent)
  const manual = isManual(ID)
  const els = $.ui.resolve(e)
  const { Box, Button, Text } = els
  const desk = e.surface !== 'terminal'
  const ink = desk ? { color: INK } : {}
  const muted = desk ? { color: MUTED } : { dimColor: true }
  // One quiet segment: the label, quiet text buttons (the band adds the b. mark).
  const row = (text: string, primary: boolean, buttons: JSX.Element[]) => (
    <Box flexDirection="row" alignItems="center" gap={1}>
      <Text size="footnote" wrap="truncate-end" {...(primary ? { ...ink, weight: 'medium' as const } : muted)}>
        {text}
      </Text>
      {buttons}
    </Box>
  )

  if (o && m === 'off' && !manual && ready) {
    return row(`Ping your phone when ${o.about}?`, true, [
      <Button key="offer-once" label="Yes" plain dimColor onPress={async () => { await setMode($, 'once'); await update($, offer, () => null) }} />,
      <Button key="offer-on" label="Every update" plain dimColor onPress={async () => { await setMode($, 'on'); await update($, offer, () => null) }} />,
      <Button key="offer-no" label="No" plain dimColor onPress={() => update($, offer, () => null)} />,
    ])
  }
  if (long && m === 'off' && !manual && ready) {
    return row('Ping your phone when this is done?', true, [
      <Button key="long-yes" label="Ping me" plain dimColor onPress={() => setMode($, 'once')} />,
      <Button key="long-no" label="Not now" plain dimColor onPress={() => update($, longRun, () => false)} />,
    ])
  }
  if (m !== 'off') {
    const what = m === 'once' ? 'Ping when this finishes' : 'Pings on'
    return row(`${what}${sent ? ` · sent ${sent}` : ''}`, false, [
      <Button key="stop" label={m === 'once' ? 'Cancel' : 'Stop'} plain dimColor onPress={() => setMode($, 'off')} />,
    ])
  }
  return null
}
