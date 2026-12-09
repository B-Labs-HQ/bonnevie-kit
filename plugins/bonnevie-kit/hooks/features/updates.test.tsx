// updates: version compare, the first-run question, Ask (Update / Later), By itself, and what's new.
import { expect, mock, test } from 'claude-code/testing'
import { compareVersions, linesBetween, parseChanges, CHANGES_URL } from './updates'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any
type World = {
  json?: string
  local: string
  remote: string
  store: Record<string, unknown>
  runs: string[][]
  runFails?: boolean
  fetches: number
}

const HOME = '/Users/test'
const SW = `${HOME}/.claude/mods/switches.json`
const ROOT = '/plugins/bonnevie-kit'

const changes = (top: string) =>
  JSON.stringify([
    { version: top, line: `new in ${top}` },
    { version: '0.1.8', line: 'new in 0.1.8' },
    { version: '0.1.7', line: 'new in 0.1.7' },
  ])

function engine(on: Any, w: World) {
  on('session.start', async (_: unknown, e: { cwd: string }) => ({ cwd: e.cwd }) as never)
  on('command.register', async () => ({ value: undefined }) as never)
  on('tool.register', async () => ({ value: { tool: 'x' } }) as never)
  on('env.get', async (_: unknown, e: { name: string }) => ({ value: e.name === 'HOME' ? HOME : undefined }) as never)
  on('fs.exists', async (_: unknown, e: { path: string }) => ({ value: e.path === SW && w.json !== undefined }) as never)
  on('fs.read', async (_: unknown, e: { path: string }) => {
    if (e.path === SW && w.json !== undefined) return { value: w.json } as never
    if (e.path.endsWith('/.claude-plugin/plugin.json')) return { value: JSON.stringify({ version: w.local }) } as never
    if (e.path.endsWith('/CHANGES.json')) return { value: changes(w.local) } as never
    throw new Error(`ENOENT ${e.path}`)
  })
  on('fs.write', async (_: unknown, e: { path: string; text: string }) => {
    if (e.path === SW) w.json = e.text
    return { value: undefined } as never
  })
  on('http.fetch', async (_: unknown, e: { url: string }) => {
    w.fetches += 1
    if (e.url !== CHANGES_URL) return { value: { status: 404, ok: false, headers: {}, text: '' } } as never
    return { value: { status: 200, ok: true, headers: {}, text: changes(w.remote) } } as never
  })
  on('process.run', async (_: unknown, e: { argv: string[] }) => {
    w.runs.push([...e.argv])
    return { value: { exitCode: w.runFails ? 1 : 0, stdout: '', stderr: '' } } as never
  })
  on('store.get', async (_: unknown, e: { key: string }) => ({ value: w.store[e.key] }) as never)
  on('store.set', async (_: unknown, e: { key: string; value: unknown }) => {
    w.store[e.key] = e.value
    return { value: undefined } as never
  })
  on('session.id', async () => ({ value: 'sid' }) as never)
  on('session.surfaces', async () => ({ value: ['desktop'] }) as never)
  on('ui.open', async () => ({ value: { isPlaced: true } }) as never)
  on('command.run', async () => ({ text: '' }) as never)
}

const START = { cwd: '/w', surface: 'desktop', isInteractive: true } as never
const band = ($: Any) => $.ui.mount({ plugin: 'bonnevie-kit', surface: 'desktop', component: 'AbovePrompt', props: { hasSurvey: false } })
let clock: Any
const settle = async (_$: Any) => {
  for (let i = 0; i < 5; i++) await clock.advance(1)
}

test('versions compare by number, and what is new is listed between two versions', async () => {
  expect(compareVersions('0.1.10', '0.1.9')).toBe(1)
  expect(compareVersions('0.1.8', '0.1.8')).toBe(0)
  expect(compareVersions('0.1.7', '0.2')).toBe(-1)
  const c = parseChanges(changes('0.1.9'))
  expect(c[0]?.version).toBe('0.1.9')
  expect(linesBetween(c, '0.1.7', '0.1.9')).toBe('new in 0.1.9 · new in 0.1.8')
  expect(parseChanges('not json')).toEqual([])
})

test('first chat: asks once how to update; "Ask me" then offers a newer version; Later skips it', async ($: Any, on: Any) => {
  const w: World = { local: '0.1.8', remote: '0.1.9', store: {}, runs: [], fetches: 0 }
  engine(on, w)
  clock = mock.clock(on, { now: 1_000 })
  await $.session.start(START)
  await settle($)
  let b = await band($)
  expect(await b.find({ type: 'Text', text: 'Kit updates' })).toBeDefined()
  expect(w.fetches, 'no check before a choice').toBe(0)
  await b.press({ key: 'updates-ask' })
  await settle($)
  expect(w.store['updates:asked'], 'answered once, never asked again').toBe(true)
  await b.unmount()
  b = await band($)
  expect(await b.find({ type: 'Text', text: 'Kit 0.1.9 is out' })).toBeDefined()
  expect(await b.find({ type: 'Text', text: /new in 0\.1\.9/ })).toBeDefined()
  await b.press({ key: 'updates-later' })
  await settle($)
  expect(w.store['updates:later']).toBe('0.1.9')
  expect(w.runs).toEqual([])
})

test('Update runs the marketplace update then the plugin update, and says it loads next chat', async ($: Any, on: Any) => {
  const w: World = { json: JSON.stringify({ 'updates:install': 'ask' }), local: '0.1.8', remote: '0.1.9', store: { 'updates:seen': '0.1.8' }, runs: [], fetches: 0 }
  engine(on, w)
  clock = mock.clock(on, { now: 1_000 })
  await $.session.start(START)
  await settle($)
  const b = await band($)
  await b.press({ key: 'updates-install' })
  await settle($)
  expect(w.runs.map(r => r.slice(1).join(' '))).toEqual(['plugin marketplace update bonnevielabs', 'plugin update bonnevie-kit@bonnevielabs'])
  await b.unmount()
  const b2 = await band($)
  expect(await b2.find({ type: 'Text', text: 'Kit 0.1.9 downloaded' })).toBeDefined()
})

test('By itself: a newer version is installed with no question; a failure says how to finish', async ($: Any, on: Any) => {
  const w: World = { json: JSON.stringify({ 'updates:install': 'auto' }), local: '0.1.8', remote: '0.1.9', store: { 'updates:seen': '0.1.8' }, runs: [], fetches: 0, runFails: true }
  engine(on, w)
  clock = mock.clock(on, { now: 1_000 })
  await $.session.start(START)
  await settle($)
  expect(w.runs.length).toBe(1)
  const b = await band($)
  expect(await b.find({ type: 'Text', text: 'Update did not finish' })).toBeDefined()
})

test("after an update, the first chat says what's new until OK; nothing when up to date", async ($: Any, on: Any) => {
  const w: World = { json: JSON.stringify({ 'updates:install': 'ask' }), local: '0.1.9', remote: '0.1.9', store: { 'updates:seen': '0.1.7' }, runs: [], fetches: 0 }
  engine(on, w)
  clock = mock.clock(on, { now: 1_000 })
  await $.session.start(START)
  await settle($)
  let b = await band($)
  expect(await b.find({ type: 'Text', text: 'Updated to 0.1.9' })).toBeDefined()
  expect(await b.find({ type: 'Text', text: /new in 0\.1\.9 · new in 0\.1\.8/ })).toBeDefined()
  await b.press({ key: 'updates-seen' })
  await settle($)
  expect(w.store['updates:seen']).toBe('0.1.9')
  await b.unmount()
  b = await band($)
  expect(await b.find({ type: 'Text', text: /0\.1\.9/ })).toBeUndefined()
})

test('off in the Mods tab: no question, no check', async ($: Any, on: Any) => {
  const w: World = { json: JSON.stringify({ updates: false }), local: '0.1.8', remote: '0.1.9', store: {}, runs: [], fetches: 0 }
  engine(on, w)
  clock = mock.clock(on, { now: 1_000 })
  await $.session.start(START)
  await settle($)
  const b = await band($)
  expect(await b.find({ type: 'Text', text: 'Kit updates' })).toBeUndefined()
  expect(w.fetches).toBe(0)
})
