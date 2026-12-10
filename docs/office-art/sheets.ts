// Usage: PA=<pixel-agents clone> OUT=<dump.py output folder> bun sheets.ts
const PA = process.env.PA!
const OUT = process.env.OUT!
const { CharacterRenderer } = await import(PA+'/webview-ui/src/characters/renderer.ts')
const { decodeWardrobe, parseWardrobeManifest } = await import(PA+'/webview-ui/src/characters/wardrobe.ts')
const { EYE_FOLDERS } = await import(PA+'/webview-ui/src/characters/slots.ts')
const { DEFAULT_CHARACTER_PROFILES } = await import(PA+'/core/src/defaultCharacterProfiles.ts')
const manifest = await Bun.file(PA+'/webview-ui/src/characters/art/wardrobe.json').json()
const idx = await Bun.file(OUT+'/art.json').json()
const blob = new Uint8Array(await Bun.file(OUT+'/art.bin').arrayBuffer())
const files = new Map()
for (const [k,[o,w,h]] of Object.entries(idx) as any) files.set(k,{width:w,height:h,data:new Uint8ClampedArray(blob.slice(o,o+w*h*4))})
const r = new CharacterRenderer(decodeWardrobe(parseWardrobeManifest(manifest), files, EYE_FOLDERS))
let i=0
for (const p of DEFAULT_CHARACTER_PROFILES) { await Bun.write(OUT+'/char_'+(i++)+'.raw', r.sheet(p)); console.log(p.name) }
