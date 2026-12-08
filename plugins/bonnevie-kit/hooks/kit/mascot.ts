// The Helpers mascot: a small silver star, drawn from the star BonnevieLabs uses for
// its AI (the one that bursts out of the b. on the team cards). One per helper card.
// Working, it turns and breathes with a soft glow; done, it rests in grey; failed, it
// tips over and fades. Spec: docs/DESIGN.md ("helpers"), decision 0002.
import { ACCENT, ACCENT_LIGHT } from './brand'

export type MascotState = 'running' | 'done' | 'failed'

/** Six uneven rays on a 12x12 grid, the long one pointing down-right. */
export const STAR_PATH =
  'M1.54 0.60 C2.95 2.95 4.02 2.68 4.02 2.68 C4.02 2.68 5.05 3.06 6.68 0.90 ' +
  'C5.05 3.06 5.66 3.86 5.66 3.86 C5.66 3.86 5.78 4.86 10.58 5.62 C5.78 4.86 5.44 5.67 5.44 5.67 ' +
  'C5.44 5.67 4.77 6.24 7.40 11.40 C4.77 6.24 3.72 6.44 3.72 6.44 C3.72 6.44 2.73 6.03 2.62 6.16 ' +
  'C2.73 6.03 2.20 5.34 2.20 5.34 C2.20 5.34 2.03 4.50 1.42 4.48 C2.03 4.50 2.29 3.61 2.29 3.61 ' +
  'C2.29 3.61 2.95 2.95 1.54 0.60 Z'

/** The star's body, where it turns about. */
const CX = 3.92
const CY = 4.56
const GREY = '#9C9A94'
/** One breath: slow enough to read as calm, never a spinner. */
const BREATH_S = 2.4

const open = '<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 12 12">'

/** The mascot as an SVG document for one helper state. The animation is CSS, so it runs as an image. */
export function mascotSvg(state: MascotState): string {
  if (state === 'running') {
    return (
      open +
      '<defs><filter id="g" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="0.7"/></filter></defs>' +
      `<style>.s{fill:${ACCENT_LIGHT}}@media (prefers-color-scheme:dark){.s{fill:${ACCENT}}}` +
      `.b{transform-origin:${CX}px ${CY}px;animation:t ${BREATH_S}s ease-in-out infinite}` +
      '@keyframes t{0%,100%{transform:rotate(0deg) scale(.86)}50%{transform:rotate(18deg) scale(1)}}' +
      `.h{animation:o ${BREATH_S}s ease-in-out infinite}@keyframes o{0%,100%{opacity:.15}50%{opacity:.6}}` +
      '@media (prefers-reduced-motion:reduce){.b,.h{animation:none}}</style>' +
      `<g class="b"><path class="s h" d="${STAR_PATH}" filter="url(#g)"/><path class="s" d="${STAR_PATH}"/></g></svg>`
    )
  }
  if (state === 'done') return `${open}<path d="${STAR_PATH}" fill="${GREY}"/></svg>`
  return (
    open +
    `<g transform="rotate(-24 ${CX} ${CY}) translate(${CX} ${CY}) scale(.8) translate(${-CX} ${-CY})">` +
    `<path d="${STAR_PATH}" fill="${GREY}" opacity=".45"/></g></svg>`
  )
}

export const MASCOT_ALT: Record<MascotState, string> = {
  running: 'Working',
  done: 'Done',
  failed: 'Failed',
}
