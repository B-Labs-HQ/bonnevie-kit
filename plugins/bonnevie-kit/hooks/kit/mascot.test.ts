import { expect, test } from 'claude-code/testing'
import { mascotSvg } from './mascot'

test('the mascot: running moves and glows, done rests grey, failed tips over and fades', async () => {
  const run = mascotSvg('running')
  expect(run).toMatch(/@keyframes/)
  expect(run).toMatch(/prefers-reduced-motion/)
  expect(run).toMatch(/#ADA89F/)
  expect(mascotSvg('done')).not.toMatch(/animation/)
  expect(mascotSvg('failed')).toMatch(/opacity="\.45"/)
  for (const s of ['running', 'done', 'failed'] as const) expect(mascotSvg(s).length).toBeLessThan(131072)
})
