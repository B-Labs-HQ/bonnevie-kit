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
  | 'updates'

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
  /** Extra choices, each one button in the Mods tab that steps through its values (the first is the default). */
  choices?: readonly Choice[]
}

/** Stored as "<feature id>:<key>": "<value>" in the switch file; absent = the first value. */
export type Choice = {
  key: string
  /** What the choice is about, shown before the button: "After a handoff". */
  title: string
  values: readonly { value: string; label: string; note: string }[]
}

export const HANDOFF_AFTER: Choice = {
  key: 'after',
  title: 'Old chat',
  values: [
    { value: 'keep', label: 'Keep chat', note: 'Opens a new chat. This one stays in your list.' },
    { value: 'replace', label: 'Replace chat', note: 'Continues in this chat. The old one reopens with claude --resume.' },
  ],
}

export const CACHE_KEEPWARM: Choice = {
  key: 'keepwarm',
  title: 'Keep warm',
  values: [
    { value: 'buttons', label: 'On press', note: 'Keep warm and Auto on the clock.' },
    { value: 'auto', label: 'Always', note: 'Auto after every reply. Stops before it costs more than going cold.' },
    { value: 'off', label: 'Off', note: 'Clock only.' },
  ],
}

export const UPDATES_INSTALL: Choice = {
  key: 'install',
  title: 'New versions',
  values: [
    { value: 'ask', label: 'Ask me', note: 'Shows a new version above the prompt with Update and Later.' },
    { value: 'auto', label: 'By itself', note: 'Downloads new versions when a chat starts. They load in your next chat.' },
  ],
}

export const FEATURES: readonly Feature[] = [
  { id: 'tasks', title: 'Tasks', what: "Claude's to-do list above the prompt.", command: '/todo', hasMode: true, hasHide: true },
  { id: 'helpers', title: 'Helpers', what: 'Live cards for subagents and what they cost.', command: '/helpers', hasMode: true, hasHide: true },
  { id: 'think', title: 'Think', what: 'A thinking lens (Socrates, Munger...) for real questions.', command: '/think', hasMode: true, hasHide: false },
  { id: 'handoff', title: 'Handoff', what: 'Moves the work to a fresh chat near the context limit.', command: '/refresh', hasMode: true, hasHide: true, choices: [HANDOFF_AFTER] },
  { id: 'brief', title: 'Brief', what: 'Turns a long, messy prompt into a clear brief.', command: '/shape', hasMode: true, hasHide: false },
  { id: 'rules', title: 'Rules', what: 'Saves your corrections as rules Claude keeps.', command: '/rules', hasMode: true, hasHide: false },
  { id: 'ping', title: 'Ping', what: 'Pings your phone when a long job finishes.', command: '/ping', hasMode: true, hasHide: false },
  { id: 'cacheclock', title: 'Cache Clock', what: 'Time left before the cache goes cold, and keep warm.', command: '/cacheclock', hasMode: false, hasHide: true, choices: [CACHE_KEEPWARM] },
  { id: 'screenshare', title: 'Screen Share', what: 'Covers emails, numbers and names while you record.', command: '/screenshare', hasMode: false, hasHide: false },
  { id: 'updates', title: 'Updates', what: "Keeps the kit current and says what's new.", command: '/kitupdate', hasMode: false, hasHide: false, choices: [UPDATES_INSTALL] },
  { id: 'autoopen', title: 'Open on start', what: 'Opens this pane when a new chat starts.', command: '/kit', hasMode: false, hasHide: false },
]
