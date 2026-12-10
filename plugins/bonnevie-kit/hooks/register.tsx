// BonnevieLabs™ Kit: one plugin, many features. Each feature lives in features/ and
// registers its own hooks on the same `on`. The shared switch file is polled once here.
import type { Register } from 'claude-code'
import { startSwitchPolling } from './kit/config'
import { registerTasks } from './features/tasks'
import { registerHelpers } from './features/helpers'
import { registerHub } from './features/hub'
import { registerThink } from './features/think'
import { registerPing } from './features/ping'
import { registerCacheclock } from './features/cacheclock'
import { registerHandoff } from './features/handoff'
import { registerBrief } from './features/brief'
import { registerPolish } from './features/polish'
import { registerRules } from './features/rules'
import { registerScreenshare } from './features/screenshare'
import { registerBand } from './kit/band'
import { registerUpdates } from './features/updates'

export const register: Register = (on, options) => {
  // A matcher every event passes: the engine refuses two matcher-less hooks on one event,
  // and features hook session.start too.
  on('session.start', { isInteractive: [true, false] }, async ($, e, next) => {
    try {
      await startSwitchPolling($)
    } catch {
      // Features fall back to their defaults (on, shown, auto).
    }
    return next(e)
  })
  registerHub(on)
  // The one band above the prompt: features add their segments to it (kit/band.tsx).
  registerBand(on)
  registerTasks(on)
  registerHelpers(on)
  registerPing(on, options)
  registerCacheclock(on)
  registerHandoff(on)
  registerBrief(on)
  registerPolish(on)
  // After Refine: hooks nest in registration order, first outermost, so Polish holds a prompt before Think sees
  // it, and Think suggests only on what actually goes out (a polished resend, or one with nothing to fix).
  registerThink(on)
  registerRules(on)
  registerScreenshare(on)
  registerUpdates(on)
}
