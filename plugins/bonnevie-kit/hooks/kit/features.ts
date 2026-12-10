// Every feature in the kit, in the order the Mods tab lists them. One switch file is
// shared by every chat: <config>/mods/switches.json (see config.ts). Keys:
//   "<id>": false            the feature is off: it draws, injects and sends nothing
//   "<id>:hidden": true      on, but its band/pane stays out of sight
//   "<id>:mode": "manual"    it never offers or acts by itself; only its command runs it
// Absent keys mean on (unless offByDefault), shown, auto. `hidden` lists features hidden by default.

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
  /** Mods that call the model say so beside their ? in red ("uses"); Cache Clock, which cuts cost, says "saves". */
  tokens?: 'uses' | 'saves'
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
  /** Off until the person turns it on (stored as "<id>": true once on). */
  offByDefault?: boolean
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
  title: 'Old session',
  values: [
    { value: 'keep', label: 'Keep session', note: 'Opens a new session. This one stays in your list.' },
    { value: 'replace', label: 'Replace session', note: 'Carries on in this session. The old one reopens with claude --resume.' },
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
  { id: 'tasks', title: 'Tasks', what: "Claude's to-do list, live.", command: '/todo', hasMode: true, hasHide: true },
  { id: 'helpers', title: 'Helpers', what: 'Your subagents at work, live, with their cost.', command: '/helpers', hasMode: true, hasHide: true },
  { id: 'think', offByDefault: true, title: 'Think', what: 'A thinking lens for real questions.', command: '/think', hasMode: true, hasHide: false, tokens: 'uses' },
  { id: 'handoff', title: 'Handoff', what: 'Carries on in a new session when this one fills up.', command: '/refresh', hasMode: true, hasHide: true, choices: [HANDOFF_AFTER], tokens: 'uses' },
  { id: 'brief', title: 'Refine', what: 'Polishes short prompts, structures long ones.', command: '/structure', hasMode: true, hasHide: false, tokens: 'uses' },
  { id: 'rules', title: 'Lessons', what: 'You choose what goes into Claude\'s memory.', command: '/rules', hasMode: true, hasHide: false, tokens: 'uses' },
  { id: 'ping', offByDefault: true, title: 'Phone Alerts', what: 'Alerts your phone when a job finishes.', command: '/ping', hasMode: true, hasHide: false },
  { id: 'cacheclock', title: 'Cache Clock', what: 'How long your cache stays cheap.', command: '/cacheclock', hasMode: false, hasHide: true, choices: [CACHE_KEEPWARM], tokens: 'saves' },
  { id: 'screenshare', title: 'Screen Share', what: 'Hides emails, numbers and names on screen.', command: '/screenshare', hasMode: false, hasHide: false },
  { id: 'updates', title: 'Updates', what: 'Keeps the kit up to date.', command: '/kitupdate', hasMode: false, hasHide: false, choices: [UPDATES_INSTALL] },
  { id: 'autoopen', title: 'Open on start', what: 'Opens this pane in every new chat.', command: '/kit', hasMode: false, hasHide: false },
]
