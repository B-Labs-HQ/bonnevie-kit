import { expect, test } from 'claude-code/testing'
import { activityOf, castFor, castOf, DEFAULT_OFFICE, officeConfig, officeRoom, officeRoomSvg, planRoom, seatsOf, ROOM_H, ROOM_W, SPOTS } from './office'
import type { Leg, RoomHelper } from './office'
import { CHARACTERS, FURNITURE } from './officeArt'
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any

test('the office: what a helper does picks its pose, from its latest step', async () => {
  expect(activityOf('running', undefined)).toBe('thinking')
  expect(activityOf('running', 'Read config.ts')).toBe('reading')
  expect(activityOf('running', 'Searched for TOKEN')).toBe('reading')
  expect(activityOf('running', 'Ran npm test')).toBe('running')
  expect(activityOf('running', 'Edited a.ts')).toBe('typing')
  expect(activityOf('done', 'Ran x')).toBe('done')
  expect(activityOf('failed', 'Ran x')).toBe('failed')
})

test('the room: one wide office, lounge and kitchen; the boss at his desk; a long table for six', async () => {
  const room = officeRoomSvg([{ character: 0, act: 'typing', at: 'boss' }], 360)
  expect(room).toMatch(new RegExp(`viewBox="0 0 ${ROOM_W} ${ROOM_H}"`))
  expect(room).toMatch(/width="360" height="212"/)
  expect((room.match(/href="#pa-desk_front(_walnut)?"/g) ?? []).length, 'the boss desk').toBe(1)
  expect((room.match(/href="#pa-table(_walnut)?"/g) ?? []).length, 'one long table of two').toBe(2)
  expect((room.match(/href="#pa-desk_side(_walnut)?"/g) ?? []).length, 'no wall desks').toBe(0)
  expect((room.match(/href="#pa-pc_side"/g) ?? []).length, 'six computers').toBe(6)
  expect(room).toMatch(/href="#pa-togo_sofa"/)
  expect(room).toMatch(/href="#pa-rack"/)
  expect(room).toMatch(/href="#pa-pedestal"/)
  expect(room).toMatch(/href="#pa-counter"/)
  expect(room).toMatch(/href="#pa-graffiti_white"/)
  expect(room).toMatch(/class="fa"/)
  expect(room).toMatch(/prefers-reduced-motion/)
  expect(officeRoomSvg([], 360, DEFAULT_OFFICE, 'pixel')).toMatch(/href="#pa-graffiti"/)
})

test('the room: a crew of six lounges; the seat-mate of a helper walks in to work and back out after', async () => {
  const now = 1_000_000
  const crew = [1, 2, 3, 4, 5, 6]
  const idle = planRoom([], now, undefined, crew) as { character: number; track: Leg[] }[]
  expect(idle.map(f => f.character), 'all six, even with no helpers').toEqual(crew)
  expect(idle.every(f => f.track.every(l => !('desk' in l))), 'nobody works').toBe(true)

  const working = planRoom([{ id: 'a', act: 'typing', startedAt: now - 1_000 }], now, undefined, crew) as { character: number; track: Leg[] }[]
  const a = working.find(f => f.character === 1)!
  expect(a.track.some(l => 'walk' in l), 'the person of seat 0 is walking in').toBe(true)
  expect(a.track.at(-1)).toMatchObject({ desk: 0 })
  expect(a.track.at(-1)!.t1).toBeUndefined()
  expect(working.filter(f => f.track.some(l => 'desk' in l)).length, 'only one goes to work').toBe(1)

  const done = { id: 'b', act: 'done' as const, startedAt: now - 60_000, endedAt: now - 2_000 }
  const b = (planRoom([done], now, undefined, crew) as { character: number; track: Leg[] }[]).find(f => f.character === 1)!
  expect(b.track.some(l => 'walk' in l && l.t0 < 0), 'on the way back out').toBe(true)
  expect(b.track.some(l => 'spot' in l), 'and ends in the lounge').toBe(true)
  // Planning again a second later gives the same moves, a second sooner: nobody jumps.
  const again = (planRoom([done], now + 1_000, undefined, crew) as { character: number; track: Leg[] }[]).find(f => f.character === 1)!
  const first = b.track.find(l => 'spot' in l && l.t0 > -1)!
  const later = again.track.find(l => 'spot' in l && l.t0 > -2)!
  expect(Math.abs(later.t0 - (first.t0 - 1))).toBeLessThan(0.01)
})

test('the room: helpers one after another go to different seats, and a helper starting moves nobody back', async () => {
  const now = 3_000_000
  const seq = [
    { id: 'h1', act: 'done' as const, startedAt: now - 300_000, endedAt: now - 250_000 },
    { id: 'h2', act: 'done' as const, startedAt: now - 200_000, endedAt: now - 150_000 },
    { id: 'h3', act: 'typing' as const, startedAt: now - 100_000 },
  ]
  const seats = seatsOf(seq)
  expect(new Set(seats.values()).size, 'three different crew members').toBe(3)

  // Where is everyone a moment before a new helper starts? The same with or without it.
  const at = (track: Leg[], t: number) => {
    const l = track.find(l => l.t0 <= t && (l.t1 === undefined || l.t1 > t))
    // Where they are, not how long they stay: a stay may end sooner once a job is coming.
    return JSON.stringify(l ? ('walk' in l ? { t0: l.t0, walk: l.walk } : 'spot' in l ? { spot: l.spot } : { desk: l.desk }) : null)
  }
  for (const startIn of [-0.5, 7, 23]) {
    const before = planRoom([], now, undefined, [1, 2, 3, 4, 5, 6]) as { track: Leg[] }[]
    const after = planRoom([{ id: 'n', act: 'typing', startedAt: now + startIn * 1000 }], now, undefined, [1, 2, 3, 4, 5, 6]) as { track: Leg[] }[]
    for (let m = 0; m < 6; m++) {
      const t = startIn - 0.01
      expect(at(after[m]!.track, t), `crew ${m} just before a start at ${startIn}s`).toBe(at(before[m]!.track, t))
    }
  }
})

test('the room: redrawn any time later, with helpers ending or starting between, nobody jumps', async () => {
  const pos = (track: Leg[], t: number) => {
    const l = track.find(l => l.t0 <= t + 1e-9 && (l.t1 === undefined || l.t1 > t + 1e-9)) as Any
    if (!l) return 'none'
    if ('walk' in l) {
      const f = (t - l.t0) / (l.t1 - l.t0)
      return `w${(l.walk.from[0] + (l.walk.to[0] - l.walk.from[0]) * f).toFixed(1)},${(l.walk.from[1] + (l.walk.to[1] - l.walk.from[1]) * f).toFixed(1)}`
    }
    return 'spot' in l ? `s${l.spot}` : `d${l.desk}`
  }
  let seed = 11
  const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648
  for (let trial = 0; trial < 150; trial++) {
    const base = 10_000_000 + Math.floor(rnd() * 1e8)
    const hs: RoomHelper[] = Array.from({ length: Math.floor(rnd() * 10) }, (_, i) => ({ id: `h${i}`, act: 'typing', startedAt: base - Math.floor(rnd() * 300_000) }))
    const dt = 1 + Math.floor(rnd() * 30)
    const later: RoomHelper[] = hs.map(h => (rnd() < 0.4 ? { ...h, endedAt: base + Math.floor(rnd() * dt * 1000) } : h))
    if (rnd() < 0.4) later.push({ id: 'new', act: 'typing', startedAt: base + Math.floor(rnd() * dt * 1000) })
    const changed = later.filter((h, i) => h.id === 'new' || h.endedAt !== hs[i]?.endedAt).map(h => (h.id === 'new' ? h.startedAt : h.endedAt!))
    const until = (Math.min(...changed, base + 140_000) - base) / 1000
    const a = planRoom(hs, base, 150) as { track: Leg[] }[]
    const b = planRoom(later, base + dt * 1000, 150) as { track: Leg[] }[]
    for (let m = 0; m < 6; m++)
      for (let t = dt; t < until - 0.01; t += 0.7) expect(pos(b[m]!.track, t - dt), `trial ${trial} crew ${m} at ${t.toFixed(1)}s`).toBe(pos(a[m]!.track, t))
  }
})

test('the room: idle helpers never share a spot, and a full room stays under the Svg limit', async () => {
  const now = 5_000_000
  const hs = [
    ...Array.from({ length: 9 }, (_, i) => ({ id: `w${i}`, act: 'typing' as const, startedAt: now - 100_000 + i, character: i % 6 })),
    ...Array.from({ length: 15 }, (_, i) => ({ id: `d${i}`, act: 'done' as const, startedAt: now - 900_000 + i * 1000, endedAt: now - 800_000 + i * 20_000, character: i % 6 })),
  ]
  const figs = planRoom(hs, now) as { track: Leg[] }[]
  const resting = figs.map(f => f.track.find(l => 'spot' in l && l.t0 <= 0 && (l.t1 === undefined || l.t1 > 0))).filter(Boolean) as { spot: number }[]
  expect(new Set(resting.map(l => l.spot)).size).toBe(resting.length)
  expect(resting.length).toBeLessThanOrEqual(SPOTS.length)
  expect(officeRoom(hs, { character: 0, act: 'typing', at: 'boss' }, now, 400).length).toBeLessThan(131_000)
})

test('the room: an office.json full of heavy items still fits, and the helpers stay in it', async () => {
  const keys = Object.keys(FURNITURE).filter(k => k !== 'GRAFFITI')
  const heavy = keys.map(k => ({ k, n: (FURNITURE as Any)[k].png.length })).sort((a, b) => b.n - a.n)
  const items = Array.from({ length: 24 }, (_, i) => ({ furniture: heavy[i % 10]!.k, x: (i * 15) % 380, y: 40 + (i % 5) * 30 }))
  const cfg = officeConfig(JSON.stringify({ items }))
  expect(cfg.items.length).toBe(24)
  const now = 5_000_000
  const hs = ['a', 'b', 'c'].map((id, i) => ({ id, act: 'typing' as const, startedAt: now - 60_000 + i }))
  const boss = { character: 0, act: 'typing' as const, at: 'boss' as const }
  const full = officeRoom(hs, boss, now, 400, cfg)
  expect(full.length).toBeLessThan(131_000)
  expect(full, 'the helpers are drawn, not dropped for the decorations').not.toBe(officeRoom([], boss, now, 400, cfg))
})

test('the office: the same helper keeps its character, no two alike while the cast lasts', async () => {
  const cast = castOf(DEFAULT_OFFICE)
  expect(cast.sheets.length).toBe(CHARACTERS.length)
  const a = castFor(['a1', 'a2', 'a3', 'a4', 'a5', 'a6'], cast)
  expect(new Set(a).size).toBe(6)
  expect(castFor(['a1'], cast)[0]).toBe(castFor(['a1'], cast)[0])
  expect(castFor(['a1', 'a2', 'a3', 'a4', 'a5'], cast, 0, 0), 'nobody wears the boss').not.toContain(0)
})

test('office.json: good parts are used, anything wrong is ignored', async () => {
  expect(officeConfig(undefined)).toEqual(DEFAULT_OFFICE)
  expect(officeConfig('not json')).toEqual(DEFAULT_OFFICE)
  const c = officeConfig(
    JSON.stringify({
      wall: { color: '#112233', top: 'red' },
      floor: { tint: '#734728', tintOpacity: 4 },
      graffiti: false,
      characters: [{ name: 'Maya', png: 'iVBORw0KGgo=' }, { name: 'Bad', png: '<script>' }],
      items: [{ furniture: 'COFFEE', desk: 1 }, { furniture: 'NOPE' }, { furniture: 'GRAFFITI' }, { png: 'iVBORw0KGgo=', w: 999, h: 4 }],
    }),
  )
  expect(c.wall).toBe('#112233')
  expect(c.wallTop).toBeUndefined()
  expect(c.floorTint).toBe('#734728')
  expect(c.floorTintOpacity).toBe(1)
  expect(c.graffiti).toBe(false)
  expect(c.characters.map(x => x.name)).toEqual(['Maya'])
  expect(c.items.length).toBe(1)
  expect(c.items[0]!.desk).toBe(1)
  const cast = castOf(c)
  expect(cast.names[0]).toBe('Maya')
  const room = officeRoomSvg([{ character: 0, act: 'typing', at: 'boss' }], 200, c)
  expect(room).not.toMatch(/graffiti/)
  expect(room).toMatch(/fill="#112233"/)
  expect(officeConfig('{"theme":"pixel"}').theme).toBe('pixel')
  expect(officeConfig('{"theme":"neon"}').theme).toBeUndefined()
})
