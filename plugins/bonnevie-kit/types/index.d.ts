// The kit's $.state contract. Every value lives under the plugin's name. Each feature
// owns one block below and names its keys with its own prefix (tasks*, helpers*, ...).
// Builders: edit only your block.

declare module 'claude-code' {
  interface PluginState {
    'bonnevie-kit': {
      // --- hub ---
      /** Which tab the hub pane shows. */
      hubTab: 'tasks' | 'helpers' | 'mods'
      // --- tasks ---
      /** Claude's to-do list in this chat (the plan tool, or a mirrored TodoWrite); null before the first. */
      tasksPlan: Shaped<{
        title?: string
        steps: { text: string; status: 'pending' | 'in_progress' | 'completed' }[]
        source: 'plan' | 'todo'
        updatedAt: number
      } | null>
      /** `/tasks` was used in this chat (manual mode shows the band after it). */
      tasksSummoned: boolean
      tasksOpen: boolean
      briefSliding: boolean
      modsHelp: string
      modsOpen: string
      /** The hub has opened by itself on a plan once in this chat. */
      tasksAutoOpened: boolean
      // --- helpers ---
      /** The subagents of this chat, oldest first, as cards. */
      helpersList: Shaped<{
        id: string
        description: string
        type: string
        model: string
        status: 'running' | 'done' | 'failed' | 'stopped'
        startedAt: number
        durationMs: number
        tokens: number
        costUsd: number
        steps: string[]
        stepCount: number
      }[]>
      /** A clock ($.clock ms) live cards redraw from while one runs. */
      helpersNow: number
      helpersBoss: boolean
      // --- think ---
      /** How this chat reasons: 'off', 'auto', or a thinker's id ('socrates', 'munger', ...). */
      thinkMode: string
      /** A thinker for the next prompt only; '' for none. */
      thinkOnce: string
      /** The picker row is open above the prompt. */
      thinkIsPicking: boolean
      // --- ping ---
      /** Whether this chat pings the phone: not at all, once at the next turn end, or at every turn end that matters. */
      pingMode: 'off' | 'once' | 'on'
      /** A question Claude put in the band: "Ping your phone when <about>?" */
      pingOffer: { about: string } | null
      /** A turn has run long enough to offer a ping on its own. */
      pingLongRun: boolean
      /** The last thing that went out, for the band: "sent 14:02" (local time). */
      pingLastSent: string
      // --- cacheclock ---
      /** The main thread's last model response: when it finished ($.clock ms) and the context it carried (tokens, 0 when unknown). null before the first. */
      cacheclockLast: { at: number; tokens: number } | null
      /** The prompt-cache lifetime in ms: set by /cacheclock ttl, else read from the chat's replies, else the engine's on a model switch, else 5 min. */
      cacheclockTtlMs: number
      /** The `at` of the cold period the person hid with Hide; the band returns after the next response. */
      cacheclockDismissed: number
      /** A ticking clock ($.clock ms) the band redraws from while it is on screen. */
      cacheclockTick: number
      /** Keep warm in progress: the one ping "Keep warm" sends (auto false), or Auto with its count and its break-even limit. null when idle. */
      cacheclockWarm: { auto: boolean; pings: number; limit: number; sending: boolean; fails: number; spent?: number } | null
      /** The band is showing Auto's cost warning, waiting for Start or Cancel. */
      cacheclockAsk: boolean
      // --- handoff ---
      /** The live context fill: tokens the next request re-sends, and the model's window (0 when unknown). */
      handoffContext: { tokens: number; window: number }
      /** The person pressed Hide on the offer at this many tokens; it stays hidden for this chat. 0 when not hidden. */
      handoffHiddenAt: number
      /** The run in progress or finished: its step, the file, its word count, or why it failed. null when none. */
      handoffRun: {
        step: 'reading' | 'writing' | 'saving' | 'ready' | 'failed'
        path: string
        words: number
        text: string
        error: string
      } | null
      // --- polish (part of Refine, the brief feature) ---
      /** The wording Polish last put in the reply box: sending it as is is not checked again. */
      polishLastFill: string
      // --- brief ---
      /** `/brief` alone was run: the next prompt sent in this chat is shaped, then this clears. */
      briefArmed: boolean
      // --- rules ---
      /** The latest rule drafted from a correction, waiting for Everywhere / This project / Skip. */
      rulesDraft: { rule: string } | null
      /** Manual mode: `/rules` asked to show the band for the draft. */
      rulesShow: boolean
      /** The last save, for the "Saved · <path>" line: the file and how it is shown. */
      rulesSaved: { path: string; shown: string; note: string } | null
      // --- screenshare ---
      /** Masking is on for this chat. */
      screenshareOn: boolean
      /** Names the person added with `/screenshare add <name>` (mirrors $.store so drawings redraw). */
      screenshareNames: string[]
      // --- updates ---
      /** The updates line above the prompt: the first-run question, a new version, its progress, or what's new. null when none. */
      updatesBand:
        | { kind: 'choose' }
        | { kind: 'available'; version: string; line: string }
        | { kind: 'running'; version: string }
        | { kind: 'downloaded'; version: string; line: string }
        | { kind: 'failed'; version: string }
        | { kind: 'new'; version: string; line: string }
        | null
    }
  }
}
