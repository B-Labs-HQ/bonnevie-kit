import type { Register } from 'claude-code'
/** The `on` every feature registers its hooks with (the same one register.tsx gets). */
export type On = Parameters<Register>[0]
