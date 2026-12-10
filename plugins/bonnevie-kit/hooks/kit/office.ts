// The Helpers office: one square pixel-art room where every helper works at its own desk,
// in Pixel Agents' own art and colours (navy walls, wood floor, their furniture and cast).
// Ours on top: the BonnevieLabs b. sprayed in blue on the wall, and the BonnevieLabs AI
// star in a small framed stand on the bookshelf. Each helper acts out what it is doing:
// types when it writes or runs a command, reads when it reads or searches, sits still while
// it thinks; its screen is on while it works and goes off when it is done; a helper that
// failed fades. Free desks stay empty. Frames switch with CSS inside the SVG, so it runs as
// an image and holds still for people who ask for less motion.
// A person can restyle the room with "Design your office" (Mods): their office.json is read
// by `officeConfig` and only ever adds to or recolours this room; anything it gets wrong is
// ignored. Art and idea: Pixel Agents (github.com/pixel-agents-hq/pixel-agents, MIT),
// characters based on JIK-A-4, MetroCity. Spec: docs/DESIGN.md ("helpers"), decision 0010.
import { STAR_PATH } from './mascot'
import { CHARACTERS, CHARACTER_NAMES, FURNITURE } from './officeArt'

export type OfficeStatus = 'running' | 'done' | 'failed' | 'stopped'
export type Activity = 'thinking' | 'typing' | 'reading' | 'running' | 'done' | 'failed'

/** What a helper is doing now, from its status and its latest step's plain words. */
export function activityOf(status: OfficeStatus, lastStep: string | undefined): Activity {
  if (status === 'done') return 'done'
  if (status === 'failed' || status === 'stopped') return 'failed'
  const s = (lastStep ?? '').trim()
  if (!s) return 'thinking'
  if (/^(Read|Searched|Listed|Fetched)\b/.test(s)) return 'reading'
  if (/^Ran\b/.test(s)) return 'running'
  return 'typing'
}

export const ACTIVITY_WORDS: Record<Activity, string> = {
  thinking: 'Thinking',
  typing: 'Writing',
  reading: 'Reading',
  running: 'Running a command',
  done: 'Done',
  failed: 'Failed',
}

// ---- the person's own design (office.json) ---------------------------------------

export type FurnitureKey = keyof typeof FURNITURE
export const KITCHEN_FLOORS = ['checker', 'terracotta', 'sage', 'slate', 'oak'] as const
export type KitchenFloor = (typeof KITCHEN_FLOORS)[number]
export const STAR_STYLES = ['outline', 'blue', 'spot', 'silver'] as const
export type StarStyle = (typeof STAR_STYLES)[number]
type Art = { w: number; h: number; png: string }

/** A person's office.json, after checking: only what parsed cleanly is kept. */
export type OfficeConfig = {
  /** Wall colour (hex), and the dark band along its top. */
  wall?: string
  wallTop?: string
  /** A 16x16 floor tile (base64 PNG), and/or a colour laid over the floor. */
  floorPng?: string
  floorTint?: string
  floorTintOpacity?: number
  /** The room's look: house (default) or pixel. */
  theme?: 'house' | 'pixel'
  /** The kitchen floor. */
  kitchen?: KitchenFloor
  /** How the star in its case is lit. */
  star?: StarStyle
  /** The wood of the tables and desks. */
  wood?: 'walnut' | 'oak'
  /** The b. on the wall; on unless false. */
  graffiti: boolean
  /** Their own characters (128x96 sheets in Pixel Agents' layout), used before the built-in cast. */
  characters: { name: string; png: string }[]
  /** Extra things in the room: a built-in piece or their own pixel art, at a spot or on a desk. */
  items: { art: Art; x?: number; y?: number; desk?: number }[]
}

export const DEFAULT_OFFICE: OfficeConfig = { graffiti: true, characters: [], items: [] }

const HEX = /^#[0-9a-fA-F]{6}$/
const B64 = /^[A-Za-z0-9+/=\s]+$/
/** A design may add this much art in all (base64 characters), so the room stays light. */
const CUSTOM_ART_MAX = 30_000

/** Reads an office.json text into a config; anything missing or wrong falls back to the default. */
export function officeConfig(raw: string | undefined): OfficeConfig {
  const cfg: OfficeConfig = { graffiti: true, characters: [], items: [] }
  if (!raw) return cfg
  let j: Record<string, unknown>
  try {
    const v = JSON.parse(raw) as unknown
    if (!v || typeof v !== 'object' || Array.isArray(v)) return cfg
    j = v as Record<string, unknown>
  } catch {
    return cfg
  }
  const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
  let budget = CUSTOM_ART_MAX
  const png = (v: unknown) => {
    const s = str(v).replace(/^data:image\/png;base64,/, '').replace(/\s+/g, '')
    if (!s || !B64.test(s) || s.length > budget) return ''
    budget -= s.length
    return s
  }
  const wall = (j.wall ?? {}) as Record<string, unknown>
  const floor = (j.floor ?? {}) as Record<string, unknown>
  if (HEX.test(str(wall.color))) cfg.wall = str(wall.color)
  if (HEX.test(str(wall.top))) cfg.wallTop = str(wall.top)
  const fp = png(floor.png)
  if (fp) cfg.floorPng = fp
  if (HEX.test(str(floor.tint))) {
    cfg.floorTint = str(floor.tint)
    const o = Number(floor.tintOpacity)
    cfg.floorTintOpacity = Number.isFinite(o) ? Math.max(0, Math.min(1, o)) : 0.35
  }
  if (j.theme === 'house' || j.theme === 'pixel') cfg.theme = j.theme
  else if (j.theme === 'brick') cfg.theme = 'house'
  if ((KITCHEN_FLOORS as readonly unknown[]).includes(j.kitchen)) cfg.kitchen = j.kitchen as KitchenFloor
  if ((STAR_STYLES as readonly unknown[]).includes(j.star)) cfg.star = j.star as StarStyle
  if (j.wood === 'walnut' || j.wood === 'oak') cfg.wood = j.wood
  if (j.graffiti === false) cfg.graffiti = false
  if (Array.isArray(j.characters)) {
    for (const c of j.characters.slice(0, 6)) {
      const o = (c ?? {}) as Record<string, unknown>
      const p = png(o.png)
      if (p) cfg.characters.push({ name: str(o.name).slice(0, 24) || 'Guest', png: p })
    }
  }
  if (Array.isArray(j.items)) {
    for (const it of j.items.slice(0, 24)) {
      const o = (it ?? {}) as Record<string, unknown>
      const key = str(o.furniture) as FurnitureKey
      let art: Art | undefined = key && key in FURNITURE && key !== 'GRAFFITI' ? FURNITURE[key] : undefined
      if (!art) {
        const p = png(o.png)
        const w = Math.round(Number(o.w))
        const h = Math.round(Number(o.h))
        if (p && w > 0 && h > 0 && w <= 64 && h <= 64) art = { w, h, png: p }
      }
      if (!art) continue
      const n = (v: unknown) => (v !== undefined && v !== null && Number.isFinite(Number(v)) ? Math.round(Number(v)) : undefined)
      const desk = n(o.desk)
      cfg.items.push({ art, x: n(o.x), y: n(o.y), ...(desk !== undefined && desk >= 1 ? { desk } : {}) })
    }
  }
  return cfg
}

// ---- who sits where ---------------------------------------------------------------

export type Cast = { names: string[]; sheets: string[] }

/** The cast for a room: the person's own characters first, then Pixel Agents' six. */
export function castOf(cfg: OfficeConfig): Cast {
  return {
    names: [...cfg.characters.map(c => c.name), ...CHARACTER_NAMES],
    sheets: [...cfg.characters.map(c => c.png), ...CHARACTERS],
  }
}

const hash = (id: string) => {
  let h = 0
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return h
}

/**
 * A character for each helper, in desk order: the same helper keeps the same one, and no two
 * share one while the cast lasts. The person's own characters go to the first desks.
 */
export function castFor(ids: readonly string[], cast: Cast, own = 0, reserved?: number): number[] {
  const n = cast.sheets.length
  const used = new Set<number>(reserved === undefined ? [] : [reserved])
  return ids.map((id, i) => {
    let c = i < own ? i : own + (hash(id) % Math.max(1, n - own))
    for (let k = 0; k < n && used.has(c); k++) c = (c + 1) % n
    used.add(c)
    if (used.size >= n) {
      used.clear()
      if (reserved !== undefined) used.add(reserved)
    }
    return c
  })
}

// ---- the room -----------------------------------------------------------------------
//
// One wide room, left to right: the office (the boss desk against the wall, facing the team,
// and nine helper desks in three rows facing it, with an aisle on the right), a wall with a
// doorway, then the lounge (sofas round a coffee table, the star in its glass case as the
// centrepiece, a dartboard) with the kitchen strip along its bottom. Sizes are art pixels; the
// SVG scales to the pane. Figures' x, y are the top left of their 16x32 sprite.

export const ROOM_W = 400
export const ROOM_H = 236
const WALL_H = 36
const OFFICE_W = 197
const DIVIDER = 6
const DOOR = [112, 158] as const
/** The kitchen: a checkered corner at the lounge's bottom right. */
const KITCHEN = { x: 312, y: 172 } as const
/** The most helpers with a desk; the most in the lounge and kitchen. */
export const MAX_DESKS = 6
/** The crew: one person per seat, in the lounge until a helper needs their seat. */
export const CREW = MAX_DESKS

/**
 * The room's look. house (the default, Miggy's pick): brick wall with the b. in white, lime-wash
 * floor throughout, Persian carpets under every table and the star's pedestal. pixel: Pixel Agents' own navy wall, wood
 * office floor and blue lounge.
 */
export type Theme = 'house' | 'pixel'
export const THEMES: readonly Theme[] = ['house', 'pixel']
type Look = { wall: string; wallTile?: 'BRICK'; wallTop: string; office: 'WOOD' | 'LIMEWASH'; lounge: 'CARPET' | 'LIMEWASH'; rug?: string; b: 'GRAFFITI' | 'GRAFFITI_WHITE' }
const LOOKS: Record<Theme, Look> = {
  house: { wall: '#9c4a36', wallTile: 'BRICK', wallTop: '#3b3330', office: 'LIMEWASH', lounge: 'LIMEWASH', rug: '#7d8f7a', b: 'GRAFFITI_WHITE' },
  pixel: { wall: '#28374b', wallTop: '#141d27', office: 'WOOD', lounge: 'CARPET', b: 'GRAFFITI' },
}

/** Sheet geometry (Pixel Agents' characterSheet): 16x32 frames; rows down, up, right; left is right mirrored. */
const FW = 16
const FH = 32
export type Dir = 'down' | 'up' | 'right' | 'left'
const ROW: Record<Dir, number> = { down: 0, up: 1, right: 2, left: 2 }
const F = { walk: [0, 1, 2, 1], type: [3, 4], read: [5, 6], seated: 7, stand: 1 } as const

type Pt = readonly [number, number]
const BOSS = { x: 74, y: 42 }
/**
 * The nine helper seats: one long shared table in the middle (two of Pixel Agents' tables end to
 * end, three seats a side, facing each other across it) and three single desks against the left
 * wall. A seat is where its sitter's sprite goes and which way they face.
 */
const TABLE = { x: 74, y: 84 } as const
const LANE_X = 36
const TOP_Y = 54
type Seat = { x: number; y: number; dir: Dir }
const SEATS: readonly Seat[] = [
  ...[85, 119, 153].flatMap(y => [
    { x: 58, y, dir: 'right' as Dir },
    { x: 122, y, dir: 'left' as Dir },
  ]),
]
const seatOf = (i: number): Pt => [SEATS[i]!.x, SEATS[i]!.y]
const seatZ = (i: number) => SEATS[i]!.y + 32
/** The office aisle (right of the desks), and the corridor through the doorway across the lounge. */
const AISLE_X = 172
const CORR_Y = 116

/** Places to be when not at a desk, each with the way in from the corridor. */
export type Spot = { x: number; y: number; dir: Dir; sit: boolean; z: number; via?: readonly Pt[] }
export const SPOTS: readonly Spot[] = [
  { x: 230, y: 36, dir: 'down', sit: true, z: 73, via: [[274, CORR_Y], [274, 26], [230, 26]] }, // Togo sofa, left
  { x: 304, y: 54, dir: 'up', sit: false, z: 86 }, // the dart line
  { x: 340, y: 182, dir: 'up', sit: false, z: 214, via: [[318, CORR_Y], [318, 182]] }, // at the coffee machine
  { x: 225, y: 84, dir: 'up', sit: true, z: 104 }, // Togo chair, left (back to us)
  { x: 344, y: 98, dir: 'down', sit: true, z: 126 }, // bean bag, left
  { x: 246, y: 36, dir: 'down', sit: true, z: 73, via: [[274, CORR_Y], [274, 26], [246, 26]] }, // Togo sofa, right
  { x: 293, y: 140, dir: 'up', sit: false, z: 172 }, // looking at the star
  { x: 362, y: 64, dir: 'up', sit: false, z: 96, via: [[330, CORR_Y], [330, 64]] }, // at the server racks
  { x: 382, y: 182, dir: 'up', sit: false, z: 214, via: [[318, CORR_Y], [318, 182]] }, // at the fridge
  { x: 249, y: 84, dir: 'up', sit: true, z: 104 }, // Togo chair, right
  { x: 210, y: 178, dir: 'right', sit: true, z: 210 }, // cafe table, left
  { x: 368, y: 106, dir: 'down', sit: true, z: 134 }, // bean bag, right
  { x: 258, y: 178, dir: 'left', sit: true, z: 210 }, // cafe table, right
]
const DOOR_IN: Pt = [212, CORR_Y]

/**
 * The way from seat i to the doorway: from the table's right side straight across to the aisle;
 * from its left side or a wall desk, up the lane by the wall, across under the boss desk, then
 * down the aisle and through the door.
 */
function deskToDoor(i: number): Pt[] {
  const { x, y } = SEATS[i]!
  if (x > TABLE.x) return [[x, y], [AISLE_X, y], [AISLE_X, CORR_Y], DOOR_IN]
  return [[x, y], [LANE_X, y], [LANE_X, TOP_Y], [AISLE_X, TOP_Y], [AISLE_X, CORR_Y], DOOR_IN]
}
/** The way from the doorway to spot k. */
function doorToSpot(k: number): Pt[] {
  const s = SPOTS[k]!
  return [DOOR_IN, ...(s.via ?? [[s.x, CORR_Y]]), [s.x, s.y]]
}

/** A stretch of someone's time: walking from one point to the next, or being somewhere. */
export type Leg =
  | { t0: number; t1: number; walk: { from: Pt; to: Pt; dir: Dir } }
  | { t0: number; t1?: number; desk: number }
  | { t0: number; t1?: number; spot: number }
/** Someone in the room. Times in a track are seconds from now (the moment the SVG is drawn). */
export type Figure = { character: number; act: Activity; at: 'boss' } | { character: number; act: Activity; track: Leg[] }

/** Walking speed (art px per second) and the time between moves in the lounge. */
const SPEED = 40
const WANDER_S = 50
const HORIZON_S = 150

const dirOf = (a: Pt, b: Pt): Dir => (b[0] > a[0] ? 'right' : b[0] < a[0] ? 'left' : b[1] < a[1] ? 'up' : 'down')

/** Walk legs along a path starting at time t (s); returns the legs and the arrival time. */
function walk(path: readonly Pt[], t: number): [Leg[], number] {
  const legs: Leg[] = []
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1]!
    const b = path[i]!
    const d = Math.abs(b[0] - a[0]) + Math.abs(b[1] - a[1])
    if (d === 0) continue
    const dt = d / SPEED
    legs.push({ t0: t, t1: t + dt, walk: { from: a, to: b, dir: dirOf(a, b) } })
    t += dt
  }
  return [legs, t]
}

/** A helper as the room needs it: times in ms (the engine clock), ended when it is done or failed. */
export type RoomHelper = { id: string; act: Activity; startedAt: number; endedAt?: number; character?: number }

/**
 * Where everyone is. The crew is six people, one per seat at the long table (crew[m] is seat m's
 * character). With nothing to do they lounge, each moving one spot along every 50 s so no two
 * meet. When a helper starts it takes the lowest free seat, and that seat's person walks from the
 * lounge to it and works; when the helper ends they walk back. Helpers beyond six at once have no
 * seat (the list still shows them). Pure: the same list and time always give the same room, so
 * redrawing never makes anyone jump.
 */
/**
 * Which seat each helper takes when it starts: of the free seats, the one empty longest (never
 * used first, lowest first), so the crew take turns instead of one person doing every job. None
 * past six at once.
 */
export function seatsOf(helpers: readonly Pick<RoomHelper, 'id' | 'startedAt' | 'endedAt'>[]): Map<string, number> {
  const byStart = [...helpers].sort((a, b) => a.startedAt - b.startedAt || (a.id < b.id ? -1 : 1))
  const free: number[] = Array.from({ length: MAX_DESKS }, () => -Infinity)
  const out = new Map<string, number>()
  for (const h of byStart) {
    let i = -1
    for (let k = 0; k < free.length; k++) if (free[k]! <= h.startedAt && (i < 0 || free[k]! < free[i]!)) i = k
    if (i < 0) continue
    free[i] = h.endedAt ?? Infinity
    out.set(h.id, i)
  }
  return out
}

/** Seconds after a job ends by which its person is surely back and sitting in the lounge. */
const SETTLE_S = 60

export function planRoom(helpers: readonly RoomHelper[], nowMs: number, horizonS = HORIZON_S, crew: readonly number[] = [1, 2, 3, 4, 5, 6]): Figure[] {
  const sec = (ms: number) => (ms - nowMs) / 1000
  const byStart = [...helpers].sort((a, b) => a.startedAt - b.startedAt || (a.id < b.id ? -1 : 1))
  // Seats: see seatsOf (the free seat empty longest).
  const seats = seatsOf(byStart)
  const shifts: { t0: number; t1?: number; act: Activity }[][] = Array.from({ length: MAX_DESKS }, () => [])
  for (const h of byStart) {
    const i = seats.get(h.id)
    if (i === undefined) continue
    shifts[i]!.push({ t0: sec(h.startedAt), ...(h.endedAt === undefined ? {} : { t1: sec(h.endedAt) }), act: h.act })
  }
  const toSeat = (k: number, seat: number) => [...doorToSpot(k)].reverse().concat([...deskToDoor(seat)].reverse().slice(1))
  const toSpot = (seat: number, k: number) => [...deskToDoor(seat), ...doorToSpot(k).slice(1)]

  const figures: Figure[] = []
  const W = WANDER_S
  for (let m = 0; m < Math.min(MAX_DESKS, crew.length); m++) {
    const jitter = ((m * 7919) % 40) / 10
    /** Which lounge spot is theirs at `t`: a new one each epoch, moved to `jitter` s into it. */
    const epochAt = (t: number) => Math.floor(((t - jitter) * 1000 + nowMs) / (W * 1000) + 1e-6)
    const canon = (t: number) => (((m * 2 + epochAt(t)) % SPOTS.length) + SPOTS.length) % SPOTS.length
    const moveAt = (k: number) => k * W - nowMs / 1000 + jitter
    /**
     * Where the story starts: the last lounge move this person was sure to be sitting still for
     * (no job running, and any walk back long done). Every redraw finds the same moment, so every
     * redraw tells the same story and nobody jumps. (Starting from "now" made each redraw guess
     * the past a little differently.)
     */
    let k = epochAt(-0.001)
    const mine = shifts[m]!
    for (let guard = 0; guard < 500; guard++) {
      const A = moveAt(k)
      const busy = mine.find(w => w.t0 < A && (w.t1 === undefined || w.t1 > A - SETTLE_S))
      if (!busy) break
      k = epochAt(busy.t0 - 0.001) - 1
    }
    const A = moveAt(k)
    const work = mine.filter(w => w.t0 >= A)
    const track: Leg[] = []
    let t = A
    let at = canon(A - 0.001)
    let act: Activity = 'done'
    /** Walk from where they are to `to`, starting at t. */
    const go = (to: number) => {
      const [legs, there] = walk([...doorToSpot(at)].reverse().concat(doorToSpot(to).slice(1)), t)
      track.push(...legs)
      t = there
      at = to
    }
    /** Lounge until `until`: move to this epoch's spot whenever it is not where they stand. */
    const lounge = (until: number) => {
      for (let guard = 0; guard < 1000 && t < until; guard++) {
        const want = canon(t)
        if (want !== at) { go(want); continue }
        const next = moveAt(epochAt(t) + 1)
        if (next >= until) break
        track.push({ t0: t, t1: next, spot: at })
        t = next
      }
    }
    let open = false
    for (const w of work) {
      if (w.t0 > t) {
        lounge(w.t0)
        // Still walking to a lounge spot when the job came: go to work on arrival.
        if (w.t0 > t) {
          track.push({ t0: t, t1: w.t0, spot: at })
          t = w.t0
        }
      }
      act = w.act
      const [inLegs, sat] = walk(toSeat(at, m), t)
      track.push(...inLegs)
      t = sat
      if (w.t1 === undefined) {
        track.push({ t0: t, desk: m })
        open = true
        break
      }
      const end = Math.max(t, w.t1)
      track.push({ t0: t, t1: end, desk: m })
      t = end
      at = canon(t)
      const [outLegs, back] = walk(toSpot(m, at), t)
      track.push(...outLegs)
      t = back
      act = 'done'
    }
    if (!open) {
      lounge(horizonS)
      track.push({ t0: t, spot: at })
    }
    figures.push({ character: crew[m]!, act, track: trim(track) })
  }
  return figures
}

/** Drop what is over; keep at least the last stretch. */
const trim = (track: Leg[]) => {
  const live = track.filter(l => l.t1 === undefined || l.t1 > 0)
  return live.length ? live : track.slice(-1)
}

const png = (b64: string) => `data:image/png;base64,${b64}`
const r1 = (n: number) => Math.round(n * 100) / 100

/**
 * One SVG document for the whole room. `width` is the drawn width in screen pixels; the height
 * follows the room's shape. Everyone's moves are CSS animations timed from the moment it is drawn.
 */
/** A table or desk sprite in the room's wood. */
const woodKey = (k: 'TABLE' | 'DESK_FRONT' | 'DESK_SIDE' | 'SMALL_TABLE' | 'COFFEE_TABLE', wood: 'walnut' | 'oak') =>
  (wood === 'walnut' ? `${k}_WALNUT` : k) as FurnitureKey

export function officeRoomSvg(figures: readonly Figure[], width: number, cfg: OfficeConfig = DEFAULT_OFFICE, theme: Theme = cfg.theme ?? 'house', nowMs = 0): string {
  /**
   * A looping animation's delay so it is where the clock says, not back at its start: the room is
   * drawn afresh on every redraw, and a loop timed from the drawing would restart each time
   * (TARS snapped back to the start of his patrol every second).
   */
  const ph = (period: number, offset = 0) => `${-r1(((nowMs / 1000) % period) + offset)}s`
  const look = LOOKS[theme]
  const wood = cfg.wood ?? (theme === 'pixel' ? 'oak' : 'walnut')
  const cast = castOf(cfg)
  const A = FURNITURE
  const defs: string[] = []
  const have = new Set<string>()
  const ref = (id: string, a: Art) => {
    if (!have.has(id)) {
      have.add(id)
      defs.push(`<image id="${id}" width="${a.w}" height="${a.h}" href="${png(a.png)}"/>`)
    }
    return id
  }
  const art = (k: keyof typeof A) => ref(`pa-${k.toLowerCase()}`, A[k])
  // The person's own items: each picture is embedded once, however many times it is placed.
  const itemIds = new Map<string, string>()
  const itemRef = (a: Art) => {
    let id = itemIds.get(a.png)
    if (!id) itemIds.set(a.png, (id = `my-it${itemIds.size}`))
    return ref(id, a)
  }
  const use = (id: string, x: number, y: number, extra = '') => `<use href="#${id}" x="${x}" y="${y}"${extra}/>`
  const sheet = (c: number) => ref(`pa-c${c}`, { w: 128, h: 96, png: cast.sheets[c] ?? CHARACTERS[0]! })
  /** One frame of a character, its top left at x, y (0, 0 when it moves by transform). */
  const frame = (c: number, dir: Dir, col: number, x: number, y: number, cls = '') => {
    const inner = `<svg${cls ? ` class="${cls}"` : ''} x="${dir === 'left' ? -x - FW : x}" y="${y}" width="${FW}" height="${FH}" viewBox="${col * FW} ${ROW[dir] * FH} ${FW} ${FH}"><use href="#${sheet(c)}"/></svg>`
    return dir === 'left' ? `<g transform="scale(-1 1)">${inner}</g>` : inner
  }

  // Everything standing in the room is drawn back to front by z (its foot line). Moving figures
  // go in the animated layer; a still picture of now goes in a layer shown only to people who ask
  // for less motion.
  const items: { z: number; svg: string; layer?: 'an' | 'rm' }[] = []
  const put = (z: number, svg: string, layer?: 'an' | 'rm') => items.push({ z, svg, layer })
  let tarsCss = ''
  const base: string[] = []
  const tile = (k: keyof typeof A, x0: number, y0: number, x1: number, y1: number) => {
    const id = art(k)
    const pat = `pt-${k.toLowerCase()}`
    if (!have.has(pat)) {
      have.add(pat)
      defs.push(`<pattern id="${pat}" width="16" height="16" patternUnits="userSpaceOnUse"><use href="#${id}"/></pattern>`)
    }
    base.push(`<rect x="${x0}" y="${y0}" width="${x1 - x0}" height="${y1 - y0}" fill="url(#${pat})"/>`)
  }
  // Floors: office, lounge, kitchen.
  if (cfg.floorPng) {
    const id = ref('my-floor', { w: 16, h: 16, png: cfg.floorPng })
    defs.push(`<pattern id="pt-my" width="16" height="16" patternUnits="userSpaceOnUse"><use href="#${id}"/></pattern>`)
    base.push(`<rect x="0" y="${WALL_H}" width="${OFFICE_W}" height="${ROOM_H - WALL_H}" fill="url(#pt-my)"/>`)
  } else tile(look.office, 0, WALL_H, OFFICE_W, ROOM_H)
  tile(look.lounge, OFFICE_W, WALL_H, ROOM_W, ROOM_H)
  const kfloor = cfg.kitchen ?? (theme === 'pixel' ? 'checker' : 'terracotta')
  tile(kfloor === 'checker' ? 'CHECKER' : (`KITCHEN_${kfloor.toUpperCase()}` as keyof typeof A), KITCHEN.x, KITCHEN.y, ROOM_W, ROOM_H)
  base.push(`<rect x="${KITCHEN.x}" y="${KITCHEN.y}" width="${ROOM_W - KITCHEN.x}" height="1" fill="#000" opacity=".2"/><rect x="${KITCHEN.x}" y="${KITCHEN.y}" width="1" height="${ROOM_H - KITCHEN.y}" fill="#000" opacity=".2"/>`)
  if (cfg.floorTint) base.push(`<rect x="0" y="${WALL_H}" width="${OFFICE_W}" height="${ROOM_H - WALL_H}" fill="${cfg.floorTint}" opacity="${cfg.floorTintOpacity ?? 0.35}"/>`)
  // Persian carpets under every table: the boss desk, the long table, the wall desks (a runner),
  // the Togo set, the cafe table. The pixel look keeps its bare floors.
  if (look.rug) {
    base.push(
      persian(66, 46, 64, 32, RUG_ROSE),
      persian(44, 90, 108, 118, RUG_ROSE),
      persian(214, 40, 68, 76, RUG_LIGHT),
      persian(206, 176, 72, 50, RUG_ROSE),
    )
  }
  // Under the star's pedestal: a Persian carpet too (a dark round rug in the pixel look).
  base.push(look.rug ? persian(275, 112, 52, 32, RUG_ROSE) : `<ellipse cx="301" cy="128" rx="24" ry="11" fill="#2c3036"/>`)
  // The back wall: brick or colour, the dark band on top, a shadow on the floor.
  if (look.wallTile && !cfg.wall) tile(look.wallTile, 0, 0, ROOM_W, WALL_H)
  else base.push(`<rect width="${ROOM_W}" height="${WALL_H}" fill="${cfg.wall ?? look.wall}"/>`)
  base.push(`<rect width="${ROOM_W}" height="5" fill="${cfg.wallTop ?? look.wallTop}"/>`)
  base.push(`<rect y="${WALL_H}" width="${ROOM_W}" height="2" fill="#000" opacity=".22"/>`)
  // The wall between office and lounge, with its doorway.
  const top = cfg.wallTop ?? look.wallTop
  for (const [y0, y1] of [
    [0, DOOR[0]],
    [DOOR[1], ROOM_H],
  ] as const)
    put(y1, `<rect x="${OFFICE_W}" y="${y0}" width="${DIVIDER}" height="${y1 - y0}" fill="${top}"/><rect x="${OFFICE_W + DIVIDER}" y="${Math.max(y0, WALL_H)}" width="2" height="${y1 - Math.max(y0, WALL_H)}" fill="#000" opacity=".18"/>`)

  // Office wall: bookshelf with books on top, the clock, the b. behind the boss, a hanging plant.
  base.push(use(art('BOOKSHELF'), 4, 10), use(art('BOOKS'), 6, 1), use(art('BOOKS'), 20, 1), use(art('CLOCK'), 44, 0))
  if (cfg.graffiti) base.push(`<g opacity=".9">${use(art(look.b), 84, 3)}</g>`)
  // A filing cabinet right of the b.
  put(40, use(art('FILING_CABINET'), 128, 12))
  base.push(use(art('HANGING_PLANT'), 170, 4))
  // Lounge wall: a large painting, the dartboard, a small painting; plants; the server racks.
  base.push(use(art('LARGE_PAINTING'), 324, 0), use(art('DARTBOARD'), 304, 14))
  // Behind the Togo sofa, a framed painting of 2001: A Space Odyssey's monolith under the
  // sun, earth and moon lining up: a nod to the first great movie AI.
  base.push(monolithPainting(229, 4))
  put(67, use(art('PLANT'), 203, 36))
  put(66, use(art('PLANT_2'), 344, 36))
  // The arc lamp stands right of the sofa and leans over it.
  put(68, `<g transform="translate(${2 * 252 + 24} 0) scale(-1 1)">${use(art('ARC_LAMP'), 252, 28)}</g>`)
  put(72, use(art('RACK'), 362, 32) + use(art('RACK'), 378, 32) + rackLights(362, 32, nowMs) + rackLights(378, 32, nowMs))
  // The boss desk: the boss sits behind it, facing the team.
  const boss = figures.find(f => 'at' in f)
  put(BOSS.y + 31, use(art(woodKey('DESK_FRONT', wood)), BOSS.x, BOSS.y) + use(art('COFFEE'), BOSS.x - 2, BOSS.y + 8))
  put(BOSS.y + 31.5, use(art('PC_BACK'), BOSS.x + 30, BOSS.y - 6))
  if (boss) put(BOSS.y + 20, working(boss.character, boss.act, BOSS.x + 10, BOSS.y - 12, 'down'))

  // Which desks have someone working at them now.
  const busyDesk = new Set<number>()
  for (const f of figures) if ('track' in f && f.act !== 'done' && f.act !== 'failed') for (const l of f.track) if ('desk' in l && l.t1 === undefined) busyDesk.add(l.desk)
  // The long table, then each seat: its chair, its computer (a glow on the screen side while
  // someone works there), and for the wall seats their own desk.
  put(90, use(art(woodKey('TABLE', wood)), TABLE.x, TABLE.y) + use(art(woodKey('TABLE', wood)), TABLE.x, TABLE.y + 53))
  const flip = (svg: string, x: number, w: number) => `<g transform="translate(${2 * x + w} 0) scale(-1 1)">${svg}</g>`
  SEATS.forEach((seat, i) => {
    const { x, y } = seat
    const facesLeft = seat.dir === 'left'
    const chair = use(art('CHAIR_SIDE'), x, y + 2)
    put(y + 31, facesLeft ? flip(chair, x, 16) : chair)
    // The computer sits on the near edge of the table (or desk), its screen toward the sitter.
    const pcX = facesLeft ? TABLE.x + 30 : TABLE.x + 2
    const pc = use(art('PC_SIDE'), pcX, y - 4)
    const glow = busyDesk.has(i) ? `<rect x="${facesLeft ? pcX + 15 : pcX}" y="${y + 1}" width="1" height="13" fill="#9fe8ff" class="gw"/>` : ''
    put(91, (facesLeft ? flip(pc, pcX, 16) : pc) + glow)
    for (const it of cfg.items) if (it.desk === i + 1) put(91.5, use(itemRef(it.art), facesLeft ? TABLE.x + 30 - it.art.w : TABLE.x + 18, y + 18 - it.art.h))
  })
  put(234, use(art('BIN'), 0, 220))

  // The lounge: a Togo sofa and two Togo chairs round the coffee table, the star in its glass case,
  // a cafe table by the wall; the kitchen corner: counter with the coffee machine, fridge.
  put(66, use(art('TOGO_SOFA'), 229, 44))
  put(98, use(art(woodKey('COFFEE_TABLE', wood)), 231, 66) + use(art('COFFEE'), 235, 74))
  put(112, use(art('TOGO_BACK'), 223, 98) + use(art('TOGO_BACK'), 247, 98))
  put(131, use(art('PEDESTAL'), 289, 92) + starCase(289, 92, cfg.star ?? 'blue'))
  put(124, use(art('BEANBAG'), 343, 112) + use(art('BEANBAG'), 367, 120))
  put(234, use(art('LARGE_PLANT'), 278, 188))
  // The office's bottom-right corner, by the door: a drinks fridge and a big plant.
  put(181, drinksFridge(181, 150))
  put(236, use(art('LARGE_PLANT'), 163, 190))
  // TARS patrols the lounge: a still robot in the reduced-motion layer, a walking one otherwise.
  {
    const legs = TARS_ROUTE.slice(1).map((p, i) => Math.hypot(p[0] - TARS_ROUTE[i]![0], p[1] - TARS_ROUTE[i]![1]))
    const total = legs.reduce((a, b) => a + b, 0)
    let run = 0
    const frames = TARS_ROUTE.map((p, i) => {
      if (i) run += legs[i - 1]!
      return `${r1((run / total) * 100)}%{transform:translate(${r1(p[0] - 6 * TARS_SCALE)}px,${r1(p[1] - 20 * TARS_SCALE)}px) scale(${TARS_SCALE})}`
    })
    const period = Math.round(total / TARS_SPEED)
    tarsCss = `@keyframes tw{${frames.join('')}}.tw{animation:tw ${period}s linear ${ph(period)} infinite}`
    put(160, `<g class="tw">${tarsBot(true)}</g>`, 'an')
    put(160, `<g transform="translate(${r1(386 - 6 * TARS_SCALE)} ${r1(152 - 20 * TARS_SCALE)}) scale(${TARS_SCALE})">${tarsBot(false)}</g>`, 'rm')
  }
  put(212, use(art(woodKey('SMALL_TABLE', wood)), 226, 180) + use(art('COFFEE'), 234, 184))
  put(206, use(art('COUNTER'), 330, 176) + use(art('COFFEE_MACHINE'), 336, 175) + use(art('COFFEE'), 354, 179))
  put(207, use(art('FRIDGE'), 382, 176))

  // The helpers, moving.
  const kf: string[] = []
  let n = 0
  for (const f of figures) {
    if (!('track' in f)) continue
    const fade = f.act === 'failed' ? ' opacity=".5"' : ''
    for (const l of f.track) {
      const timing = (t1: number | undefined) => {
        const d = r1(l.t0)
        if (t1 === undefined) return d <= 0 ? '' : `animation:v .01s linear ${d}s forwards`
        return `animation:v ${r1(t1 - l.t0)}s linear ${d}s`
      }
      const wrap = (z: number, svg: string, t1: number | undefined) => {
        const st = timing(t1)
        put(z, st ? `<g style="opacity:0;${st}"${fade}>${svg}</g>` : `<g${fade}>${svg}</g>`, 'an')
      }
      if ('walk' in l) {
        const { from, to, dir } = l.walk
        const name = `w${n++}`
        kf.push(`@keyframes ${name}{from{opacity:1;transform:translate(${from[0]}px,${from[1]}px)}to{opacity:1;transform:translate(${to[0]}px,${to[1]}px)}}`)
        const wid = `wk${f.character}${dir[0]}`
        if (!have.has(wid)) {
          have.add(wid)
          defs.push(`<g id="${wid}">${F.walk.map((col, i) => frame(f.character, dir, col, 0, 0, `k${i}`)).join('')}</g>`)
        }
        const legs = `<use href="#${wid}"/>`
        put(Math.max(from[1], to[1]) + FH, `<g style="opacity:0;animation:${name} ${r1(l.t1 - l.t0)}s linear ${r1(l.t0)}s"${fade}>${legs}</g>`, 'an')
      } else if ('desk' in l) {
        const [x, y] = seatOf(l.desk)
        wrap(seatZ(l.desk), working(f.character, f.act, x, y, SEATS[l.desk]!.dir), l.t1)
      } else {
        const s = SPOTS[l.spot]!
        wrap(s.z, frame(f.character, s.dir, s.sit ? F.seated : F.stand, s.x, s.y), l.t1)
      }
    }
    // The still picture of now.
    const cur = f.track.find(l => l.t0 <= 0 && (l.t1 === undefined || l.t1 > 0)) ?? f.track[0]
    if (!cur) continue
    if ('walk' in cur) {
      const p = Math.max(0, Math.min(1, -cur.t0 / (cur.t1 - cur.t0)))
      const x = Math.round(cur.walk.from[0] + (cur.walk.to[0] - cur.walk.from[0]) * p)
      const y = Math.round(cur.walk.from[1] + (cur.walk.to[1] - cur.walk.from[1]) * p)
      put(y + FH, `<g${fade}>${frame(f.character, cur.walk.dir, F.stand, x, y)}</g>`, 'rm')
    } else if ('desk' in cur) {
      const [x, y] = seatOf(cur.desk)
      put(seatZ(cur.desk), `<g${fade}>${frame(f.character, SEATS[cur.desk]!.dir, F.seated, x, y)}</g>`, 'rm')
    } else {
      const s = SPOTS[cur.spot]!
      put(s.z, `<g${fade}>${frame(f.character, s.dir, s.sit ? F.seated : F.stand, s.x, s.y)}</g>`, 'rm')
    }
  }
  // Their own items placed in the room.
  for (const it of cfg.items)
    if (it.desk === undefined) {
      const x = Math.max(0, Math.min(ROOM_W - it.art.w, it.x ?? ROOM_W - it.art.w - 4))
      const y = Math.max(0, Math.min(ROOM_H - it.art.h, it.y ?? ROOM_H - it.art.h - 4))
      put(y + it.art.h, use(itemRef(it.art), x, y))
    }

  /** Someone at a desk: types, reads or sits, by what they are doing. */
  function working(c: number, act: Activity, x: number, y: number, dir: Dir) {
    if (act === 'typing' || act === 'running') return frame(c, dir, F.type[0], x, y, 'fa') + frame(c, dir, F.type[1], x, y, 'fb')
    if (act === 'reading') return frame(c, dir, F.read[0], x, y, 'ra') + frame(c, dir, F.read[1], x, y, 'rb')
    return frame(c, dir, F.seated, x, y)
  }

  items.sort((a, b) => a.z - b.z)
  const layer = (it: (typeof items)[number]) => (it.layer ? `<g class="${it.layer}">${it.svg}</g>` : it.svg)
  const css =
    'image,use,svg{image-rendering:pixelated}' +
    `.fa{animation:a .36s steps(1) ${ph(0.36)} infinite}.fb{animation:b .36s steps(1) ${ph(0.36)} infinite}` +
    `.ra{animation:a 1.4s steps(1) ${ph(1.4)} infinite}.rb{animation:b 1.4s steps(1) ${ph(1.4)} infinite}` +
    '@keyframes a{0%{opacity:1}50%{opacity:0}}@keyframes b{0%{opacity:0}50%{opacity:1}}' +
    `.k0,.k1,.k2,.k3{animation:k .6s steps(1) ${ph(0.6)} infinite}.k1{animation-delay:${ph(0.6, 0.45)}}.k2{animation-delay:${ph(0.6, 0.3)}}.k3{animation-delay:${ph(0.6, 0.15)}}` +
    '@keyframes k{0%{opacity:1}25%{opacity:0}}' +
    '@keyframes v{from,to{opacity:1}}' +
    kf.join('') +
    `.s1,.s2,.s3{animation:s 1.2s steps(1) ${ph(1.2)} infinite}.s2{animation-delay:${ph(1.2, 0.4)}}.s3{animation-delay:${ph(1.2, 0.8)}}` +
    '@keyframes s{0%{opacity:1}33.3%{opacity:0}}' +
    `.st{animation:g 2.4s ease-in-out ${ph(2.4)} infinite}@keyframes g{0%,100%{opacity:.6}50%{opacity:1}}` +
    `.sh{animation:h 2.4s ease-in-out ${ph(2.4)} infinite}@keyframes h{0%,100%{opacity:.55}50%{opacity:1}}` +
    `.sf{animation:f 3.2s ease-in-out ${ph(3.2)} infinite}@keyframes f{0%,100%{transform:translateY(-1px)}50%{transform:translateY(1px)}}` +
    `.gw{animation:w 1.8s ease-in-out ${ph(1.8)} infinite}@keyframes w{0%,100%{opacity:.35}50%{opacity:.9}}` +
    `.bl{animation:l 1.3s steps(1) ${ph(1.3)} infinite}@keyframes l{0%{opacity:1}60%{opacity:.15}}` +
    tarsCss + `.q1{animation:q .8s steps(1) ${ph(0.8)} infinite}.q2{animation:q .8s steps(1) ${ph(0.8, 0.4)} infinite}@keyframes q{0%{transform:translateY(-1px)}50%{transform:none}}` +
    '.rm{display:none}' +
    '@media (prefers-reduced-motion:reduce){.an{display:none}.rm{display:inline}.fa,.ra,.s1,.st,.sh,.sf,.bl,.gw,.k0{animation:none}.fb,.rb,.s2,.s3,.k1,.k2,.k3{animation:none;opacity:0}}'
  const height = Math.round((width * ROOM_H) / ROOM_W)
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${ROOM_W} ${ROOM_H}">` +
    `<defs>${defs.join('')}<clipPath id="pa-room"><rect width="${ROOM_W}" height="${ROOM_H}" rx="5"/></clipPath>` +
    `<filter id="pa-glow" x="-120%" y="-120%" width="340%" height="340%"><feGaussianBlur stdDeviation="1.6"/></filter>` +
    `<radialGradient id="pa-halo"><stop offset="0" stop-color="#fff6e0" stop-opacity=".75"/><stop offset=".55" stop-color="#cfe6ec" stop-opacity=".25"/><stop offset="1" stop-color="#cfe6ec" stop-opacity="0"/></radialGradient>` +
    `<radialGradient id="pa-hal"><stop offset="0" stop-color="#ff5a3c"/><stop offset=".6" stop-color="#c2121a"/><stop offset="1" stop-color="#4a0508"/></radialGradient>` +
    `<radialGradient id="pa-halo-b"><stop offset="0" stop-color="#9fc0ff" stop-opacity=".9"/><stop offset=".5" stop-color="#3d7bff" stop-opacity=".45"/><stop offset="1" stop-color="#3d7bff" stop-opacity="0"/></radialGradient></defs>` +
    `<style>${css}</style>` +
    `<g clip-path="url(#pa-room)">${base.join('')}${items.map(layer).join('')}</g>` +
    `<rect x="1" y="1" width="${ROOM_W - 2}" height="${ROOM_H - 2}" rx="5" fill="none" stroke="#101721" stroke-width="2"/>` +
    `</svg>`
  )
}

/**
 * The BonnevieLabs AI star in its clear glass case on the pedestal at (x, y): small, floating in
 * the middle of the case and bobbing gently. Its style is how it stays readable on a pale floor:
 * outline (a thin dark line round it, like every sprite), blue (a BonnevieLabs-blue glow), spot
 * (a light falling on it from above, over a small dark stand), silver (warm silver, outlined).
 */
function starCase(x: number, y: number, style: StarStyle) {
  // Big enough that every ray stays at least a pixel wide (smaller, the thin rays vanish).
  const s = 0.95
  const cx = x + 4 + 8
  const cy = y + 4 + 10
  const fill = style === 'silver' ? '#CFCAC2' : '#FFFFFF'
  const glow = style === 'blue' ? '#3d7bff' : '#ffffff'
  // A thin dark line round the star so its shape reads (navy inside the blue glow).
  const stroke = ` stroke="${style === 'blue' ? '#1b2a52' : '#3b3733'}" stroke-width="${style === 'blue' ? '.7' : '.6'}" paint-order="stroke"`
  const under =
    style === 'spot'
      ? `<polygon points="${cx - 3},${y + 5} ${cx + 3},${y + 5} ${cx + 7},${y + 22} ${cx - 7},${y + 22}" fill="#fff4cf" opacity=".45"/>` +
        `<ellipse cx="${cx}" cy="${y + 21}" rx="5" ry="1.6" fill="#2c3036"/>`
      : style === 'blue'
        ? `<circle cx="${cx}" cy="${cy}" r="8" fill="url(#pa-halo-b)" class="sh"/>`
        : `<circle cx="${cx}" cy="${cy}" r="7" fill="url(#pa-halo)" class="sh"/>`
  return (
    under +
    `<g class="sf"><g transform="translate(${r1(cx - 6 * s)} ${r1(cy - 6 * s)}) scale(${s})">` +
    `<path class="st" d="${STAR_PATH}" fill="${glow}" filter="url(#pa-glow)"/>` +
    `<path d="${STAR_PATH}" fill="${fill}"${stroke}/></g></g>`
  )
}

type RugColours = { edge: string; guard: string; field: string; motif: string; medallion: string }
const RUG_ROSE: RugColours = { edge: '#b07a60', guard: '#f6efe2', field: '#e8cbb7', motif: '#d29f86', medallion: '#7d8f7a' }
const RUG_LIGHT: RugColours = { edge: '#a8875a', guard: '#f4ecda', field: '#e7d8bb', motif: '#c9a27c', medallion: '#9c4a36' }

/** A Persian carpet: dark edge, cream guard line, patterned field, corner pieces and a centre medallion. */
function persian(x: number, y: number, w: number, h: number, c: RugColours) {
  const cx = x + w / 2
  const cy = y + h / 2
  const m = Math.max(4, Math.min(w, h) * 0.22)
  const id = `pa-rug-${c.field.slice(1)}`
  const corner = (px: number, py: number, sx: number, sy: number) =>
    `<polygon points="${px},${py} ${px + 7 * sx},${py} ${px},${py + 7 * sy}" fill="${c.edge}"/>`
  return (
    `<defs><pattern id="${id}" width="6" height="6" patternUnits="userSpaceOnUse"><rect width="6" height="6" fill="${c.field}"/>` +
    `<path d="M3 1l2 2-2 2-2-2z" fill="${c.motif}"/></pattern></defs>` +
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${c.edge}"/>` +
    `<rect x="${x + 1.5}" y="${y + 1.5}" width="${w - 3}" height="${h - 3}" fill="none" stroke="${c.guard}" stroke-width="1" stroke-dasharray="2 1"/>` +
    `<rect x="${x + 3}" y="${y + 3}" width="${w - 6}" height="${h - 6}" fill="url(#${id})"/>` +
    corner(x + 3, y + 3, 1, 1) + corner(x + w - 3, y + 3, -1, 1) + corner(x + 3, y + h - 3, 1, -1) + corner(x + w - 3, y + h - 3, -1, -1) +
    `<polygon points="${cx},${cy - m} ${cx + m},${cy} ${cx},${cy + m} ${cx - m},${cy}" fill="${c.medallion}"/>` +
    `<polygon points="${cx},${cy - m / 2} ${cx + m / 2},${cy} ${cx},${cy + m / 2} ${cx - m / 2},${cy}" fill="${c.guard}"/>`
  )
}

/** A gilt-framed painting (32x20) of 2001's monolith on the moon, the sun rising over the earth behind it. */
function monolithPainting(x: number, y: number) {
  return (
    `<rect x="${x}" y="${y}" width="32" height="20" fill="#6b4a1e"/><rect x="${x + 1}" y="${y + 1}" width="30" height="18" fill="#c99a3e"/>` +
    `<rect x="${x + 2}" y="${y + 2}" width="28" height="16" fill="#0d1226"/>` +
    `<rect x="${x + 2}" y="${y + 9}" width="28" height="4" fill="#1b2346" opacity=".8"/>` +
    `<circle cx="${x + 16}" cy="${y + 6}" r="2.2" fill="#3f7fbf"/><circle cx="${x + 16.6}" cy="${y + 5.5}" r="2" fill="#0d1226"/>` +
    `<circle cx="${x + 16}" cy="${y + 3.2}" r="1.1" fill="#fff6d6"/><rect x="${x + 13}" y="${y + 3}" width="6" height=".5" fill="#fff6d6" opacity=".6"/>` +
    `<rect x="${x + 5}" y="${y + 4}" width=".6" height=".6" fill="#fff"/><rect x="${x + 25}" y="${y + 7}" width=".6" height=".6" fill="#fff"/><rect x="${x + 9}" y="${y + 9}" width=".6" height=".6" fill="#fff"/>` +
    `<path d="M${x + 2} ${y + 15} Q${x + 10} ${y + 12.5} ${x + 18} ${y + 14} T${x + 30} ${y + 13} V${y + 18} H${x + 2}Z" fill="#8c8478"/>` +
    `<rect x="${x + 15}" y="${y + 10}" width="2.2" height="5" fill="#050505"/><rect x="${x + 15}" y="${y + 10}" width=".5" height="5" fill="#3a3a3a"/>`
  )
}

/**
 * A TARS-style robot (12x20): four brushed-steel slabs side by side with a dark display band.
 * Drawn standing at (0, 0); its outer slabs lift in turn as it walks.
 */
function tarsBot(walking: boolean) {
  const slab = (i: number) =>
    `<rect x="${i * 3 + 0.5}" y=".5" width="2.2" height="18" fill="#9aa0a6"/><rect x="${i * 3 + 0.5}" y=".5" width=".8" height="18" fill="#c3c8cd"/>`
  const outer = (i: number, cls: string) => (walking ? `<g class="${cls}">${slab(i)}</g>` : slab(i))
  return (
    `<ellipse cx="6" cy="19.5" rx="6.5" ry="1.4" fill="#000" opacity=".2"/>` +
    `<rect x="0" y="0" width="12" height="19" fill="#2f3236"/>` +
    outer(0, 'q1') + slab(1) + slab(2) + outer(3, 'q2') +
    `<rect x=".5" y="3" width="11" height="2.6" fill="#141618"/>` +
    `<rect x="1.5" y="3.8" width="1" height=".8" fill="#e9e4da"/><rect x="3.5" y="3.8" width="2" height=".8" fill="#e9e4da"/><rect x="7" y="3.8" width="1" height=".8" fill="#7fd1ff"/><rect x="9" y="3.8" width="1.5" height=".8" fill="#e9e4da"/>`
  )
}

/** TARS's patrol round the lounge (where its feet go), at a slow walk. */
const TARS_ROUTE: Pt[] = [[300, 152], [330, 152], [330, 88], [330, 152], [386, 152], [330, 152], [300, 152]]
const TARS_SPEED = 10
/** TARS stands a head taller than the people, as in the film. */
const TARS_SCALE = 1.7

/** A drinks fridge (16x30): steel frame, glass door, cans and bottles on three shelves. */
function drinksFridge(x: number, y: number) {
  const cans = ['#c8553d', '#e0b04f', '#5d8c5a', '#2d4a6b', '#e9e4da']
  let shelves = ''
  for (let r = 0; r < 3; r++) {
    shelves += `<rect x="${x + 2}" y="${y + 9 + r * 6}" width="12" height=".6" fill="#9aa0a6"/>`
    for (let c = 0; c < 4; c++) shelves += `<rect x="${x + 2.5 + c * 3}" y="${y + 5.5 + r * 6}" width="2" height="3.4" fill="${cans[(r * 4 + c) % cans.length]}"/>`
  }
  return (
    `<rect x="${x}" y="${y}" width="16" height="30" fill="#2b2626"/><rect x="${x + 1}" y="${y + 1}" width="14" height="28" fill="#6c727a"/>` +
    `<rect x="${x + 1.5}" y="${y + 1.5}" width="13" height="2.5" fill="#1b2129"/><rect x="${x + 3}" y="${y + 2.2}" width="10" height="1" fill="#7fd1ff" opacity=".8"/>` +
    `<rect x="${x + 1.5}" y="${y + 4.5}" width="13" height="20" fill="#cfe6ec" opacity=".35"/>` + shelves +
    `<rect x="${x + 1.5}" y="${y + 4.5}" width="13" height="20" fill="none" stroke="#b3b9c0" stroke-width=".6"/>` +
    `<rect x="${x + 12.5}" y="${y + 10}" width=".8" height="8" fill="#d7dbe0"/>`
  )
}

/** Blinking lights down the front of a server rack. */
function rackLights(x: number, y: number, nowMs = 0) {
  let out = ''
  for (let i = 0; i < 8; i++) {
    const c = i % 3 === 0 ? '#5ad1ff' : '#45e07a'
    out += `<rect x="${x + 11}" y="${y + 4 + i * 4}" width="1" height="1" fill="${c}" class="bl" style="animation-delay:-${((nowMs / 1000 + i * 0.37) % 1.3).toFixed(2)}s"/>`
  }
  return out
}

/** The Svg element takes at most 128 KiB: plan a shorter stretch of wandering until the room fits. If it still does
 *  not fit, the person's decorations go before any person does: first their items, then their own floor and
 *  characters. The plain room always fits, so the pane is never refused for size. */
export const SVG_MAX = 131_000
export function officeRoom(helpers: readonly RoomHelper[], boss: Figure | undefined, nowMs: number, width: number, cfg: OfficeConfig = DEFAULT_OFFICE, crew?: readonly number[]): string {
  const plain: OfficeConfig = { ...DEFAULT_OFFICE, ...(cfg.theme ? { theme: cfg.theme } : {}) }
  const lighter = [cfg, { ...cfg, items: [] }, plain]
  for (const c of lighter) {
    for (const h of [HORIZON_S, 80, 30, 0]) {
      const svg = officeRoomSvg([...(boss ? [boss] : []), ...planRoom(helpers, nowMs, h, crew)], width, c, undefined, nowMs)
      if (svg.length < SVG_MAX) return svg
    }
  }
  return officeRoomSvg(boss ? [boss] : [], width, plain, undefined, nowMs)
}
