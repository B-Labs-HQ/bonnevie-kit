// Every feature in the kit, in the order the Mods tab lists them. One switch file is
// shared by every chat: <config>/mods/switches.json (see config.ts). Keys:
//   "<id>": false            the feature is off: it draws, injects and sends nothing
//   "<id>:hidden": true      on, but its band/pane stays out of sight
//   "<id>:mode": "manual"    it never offers or acts by itself; only its command runs it
// Absent keys mean on, shown, auto. `hidden` lists features hidden by default.

export type FeatureId =
  | 'tasks'
  | 'helpers'
  | 'think'
  | 'handoff'
  | 'brief'
  | 'rules'
  | 'ping'
  | 'cacheclock'
  | 'screenshare'
  | 'autoopen'

export type Feature = {
  id: FeatureId
  title: string
  /** One plain sentence: what it does for you. */
  what: string
  /** Its slash command, with the slash. */
  command: string
  /** Has an Auto/Manual switch (it can act by itself). */
  hasMode: boolean
  /** Has a Shown/Hidden switch (it draws a band or a tab). */
  hasHide: boolean
  /** Hidden until the person shows it. */
  hiddenByDefault?: boolean
}

export const FEATURES: readonly Feature[] = [
  { id: 'tasks', title: 'Tasks', what: "Claude's to-do list as a progress line above the prompt and a Tasks tab.", command: '/todo', hasMode: true, hasHide: true },
  { id: 'helpers', title: 'Helpers', what: 'Live cards for subagents: what each is doing, its steps and its cost.', command: '/helpers', hasMode: true, hasHide: true },
  { id: 'think', title: 'Think', what: 'Picks one thinking lens (Socrates, Munger, Popper...) for real questions.', command: '/think', hasMode: true, hasHide: false },
  { id: 'handoff', title: 'Handoff', what: 'Near the context limit, writes a handoff and moves the work to a fresh chat.', command: '/refresh', hasMode: true, hasHide: true },
  { id: 'brief', title: 'Brief', what: 'Turns a long, messy prompt into a clear brief before it is sent.', command: '/shape', hasMode: true, hasHide: false },
  { id: 'rules', title: 'Rules', what: 'When you correct Claude, saves the fix as a rule it keeps.', command: '/rules', hasMode: true, hasHide: false },
  { id: 'ping', title: 'Ping', what: 'Pings your phone on Telegram when a long job finishes.', command: '/ping', hasMode: true, hasHide: false },
  { id: 'cacheclock', title: 'Cache Clock', what: "Counts down until this chat's cache goes cold and replies get slower and pricier.", command: '/cacheclock', hasMode: false, hasHide: true, hiddenByDefault: true },
  { id: 'screenshare', title: 'Screen Share', what: 'Covers emails, phone numbers, amounts and names while you record.', command: '/screenshare', hasMode: false, hasHide: false },
  { id: 'autoopen', title: 'Open on start', what: 'Opens this pane beside the chat when a new chat starts, so you never need /kit.', command: '/kit', hasMode: false, hasHide: false },
]
