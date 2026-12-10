# Builds hooks/kit/officeArt.ts: Pixel Agents' cast, furniture and floors (MIT), the BonnevieLabs b.
# from the approved labs-splash mark, and the few pieces Pixel Agents has no art for, drawn here
# in its style (dartboard, kitchen counter, fridge, coffee machine, glass pedestal, books, brick
# wall, lime-wash floor). See README.md. Run: python3 art.py <pixel-agents checkout> <dir with char_N.png>
import base64, colorsys, io, os, random, sys
from PIL import Image, ImageDraw

PA = sys.argv[1] if len(sys.argv) > 1 else os.environ.get('PA', '')
CHARS = sys.argv[2] if len(sys.argv) > 2 else os.environ.get('CHARS', '')
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../plugins/bonnevie-kit/hooks/kit/officeArt.ts')
A = f'{PA}/webview-ui/public/assets'


def b64(im):
    """PNG as base64, as a palette PNG when that is lossless and smaller."""
    b = io.BytesIO()
    im.save(b, 'PNG', optimize=True)
    best = b.getvalue()
    if im.mode == 'RGBA' and im.getcolors(256) is not None:
        p = io.BytesIO()
        q = im.quantize(colors=256, method=Image.Quantize.FASTOCTREE)
        if list(q.convert('RGBA').getdata()) == list(im.getdata()):
            q.save(p, 'PNG', optimize=True)
            if len(p.getvalue()) < len(best):
                best = p.getvalue()
    return base64.b64encode(best).decode()


def colorize(im, h, s, bb, c):
    """Pixel Agents' colorizeSprite: luminance, contrast around .5, brightness, then HSL."""
    im = im.convert('RGBA')
    px = im.load()
    for y in range(im.height):
        for x in range(im.width):
            r, g, b_, a = px[x, y]
            if a == 0:
                continue
            l = (0.299 * r + 0.587 * g + 0.114 * b_) / 255
            l = 0.5 + (l - 0.5) * ((100 + c) / 100)
            l = max(0, min(1, l + bb / 200))
            R, G, B = colorsys.hls_to_rgb(h / 360, l, s / 100)
            px[x, y] = (round(R * 255), round(G * 255), round(B * 255), a)
    return im


def hexc(s, a=255):
    s = s.lstrip('#')
    return (int(s[0:2], 16), int(s[2:4], 16), int(s[4:6], 16), a)


# ---- Pixel Agents ----------------------------------------------------------------
names = ['Miguel', 'Dress', 'Arby', 'Aura', 'Santino', 'Bob']
sheets = [Image.open(f'{CHARS}/char_{i}.png').convert('RGBA') for i in range(6)]


def reclothe(im, shift):
    """A seventh crew member, as Pixel Agents does for repeats: the clothes' hue turned, skin and hair kept."""
    import colorsys
    im = im.copy()
    px = im.load()
    for y in range(im.height):
        for x in range(im.width):
            r, g, b, a = px[x, y]
            if not a:
                continue
            h, sat, v = colorsys.rgb_to_hsv(r / 255, g / 255, b / 255)
            if sat > 0.3 and not (0.0 <= h <= 0.14 or h >= 0.95):
                r2, g2, b2 = colorsys.hsv_to_rgb((h + shift) % 1, sat, v)
                px[x, y] = (round(r2 * 255), round(g2 * 255), round(b2 * 255), a)
    return im


sheets.append(reclothe(sheets[1], 0.45))
names.append('Nova')
chars = [b64(im) for im in sheets]
furn = {
    'DESK_FRONT': 'DESK/DESK_FRONT', 'PC_ON_1': 'PC/PC_FRONT_ON_1', 'PC_ON_2': 'PC/PC_FRONT_ON_2',
    'PC_ON_3': 'PC/PC_FRONT_ON_3', 'PC_OFF': 'PC/PC_FRONT_OFF', 'PC_BACK': 'PC/PC_BACK', 'PC_SIDE': 'PC/PC_SIDE', 'DESK_SIDE': 'DESK/DESK_SIDE', 'CHAIR_SIDE': 'WOODEN_CHAIR/WOODEN_CHAIR_SIDE', 'BENCH': 'CUSHIONED_BENCH/CUSHIONED_BENCH',
    'CHAIR_BACK': 'CUSHIONED_CHAIR/CUSHIONED_CHAIR_BACK', 'PLANT': 'PLANT/PLANT', 'PLANT_2': 'PLANT_2/PLANT_2',
    'LARGE_PLANT': 'LARGE_PLANT/LARGE_PLANT', 'BOOKSHELF': 'DOUBLE_BOOKSHELF/DOUBLE_BOOKSHELF',
    'SHELF': 'BOOKSHELF/BOOKSHELF', 'CLOCK': 'CLOCK/CLOCK', 'HANGING_PLANT': 'HANGING_PLANT/HANGING_PLANT',
    'PAINTING': 'SMALL_PAINTING/SMALL_PAINTING', 'PAINTING_2': 'SMALL_PAINTING_2/SMALL_PAINTING_2',
    'LARGE_PAINTING': 'LARGE_PAINTING/LARGE_PAINTING', 'BIN': 'BIN/BIN', 'WHITEBOARD': 'WHITEBOARD/WHITEBOARD',
    'COFFEE': 'COFFEE/COFFEE', 'CACTUS': 'CACTUS/CACTUS', 'POT': 'POT/POT',
    'SOFA_FRONT': 'SOFA/SOFA_FRONT', 'SOFA_BACK': 'SOFA/SOFA_BACK', 'SOFA_SIDE': 'SOFA/SOFA_SIDE',
    'COFFEE_TABLE': 'COFFEE_TABLE/COFFEE_TABLE', 'SMALL_TABLE': 'SMALL_TABLE/SMALL_TABLE_FRONT',
    'TABLE': 'TABLE_FRONT/TABLE_FRONT', 'STOOL': 'WOODEN_BENCH/WOODEN_BENCH',
}
art = {k: Image.open(f'{A}/furniture/{v}.png').convert('RGBA') for k, v in furn.items()}
# Floors, coloured as in Pixel Agents' default office: wood (office), blue (lounge), checker (kitchen).
art['WOOD'] = colorize(Image.open(f'{A}/floors/floor_6.png'), 25, 48, -43, -88)
art['CARPET'] = colorize(Image.open(f'{A}/floors/floor_0.png'), 209, 39, -25, -80)
art['CHECKER'] = colorize(Image.open(f'{A}/floors/floor_8.png'), 209, 0, -16, -8)

# ---- the BonnevieLabs b., from the approved mark (never redrawn) ------------------------
LS = os.path.expanduser('~/Projects/tools/labs-splash')
g = Image.new('RGBA', (320, 320))
for part in ('ring', 'letter', 'dot'):
    g.alpha_composite(Image.open(f'{LS}/mark-blue-{part}.png').convert('RGBA'))
g = g.crop((8, 8, 312, 312)).resize((28, 28), Image.LANCZOS)
g.putalpha(g.getchannel('A').point(lambda a: 255 if a > 110 else 0))
art['GRAFFITI'] = g
w = Image.new('RGBA', g.size, (244, 240, 232, 0))
w.putalpha(g.getchannel('A'))
art['GRAFFITI_WHITE'] = w

# ---- pieces Pixel Agents has no art for, drawn in its style --------------------------
OUTL = hexc('#2b2626')  # Pixel Agents' outline ink


def canvas(wd, ht):
    im = Image.new('RGBA', (wd, ht))
    return im, ImageDraw.Draw(im)


# Dartboard, hung on the wall (16x16).
im, d = canvas(16, 16)
d.ellipse((1, 1, 14, 14), fill=OUTL)
d.ellipse((2, 2, 13, 13), fill=hexc('#1f1b1b'))
for i, (x, y) in enumerate([(7, 3), (11, 7), (7, 11), (3, 7), (10, 4), (10, 10), (4, 10), (4, 4)]):
    d.point((x, y), fill=hexc('#e9dfc8') if i % 2 else hexc('#c23b33'))
d.ellipse((4, 4, 11, 11), fill=hexc('#e9dfc8'))
d.ellipse((5, 5, 10, 10), fill=hexc('#2f8a4a'))
d.ellipse((6, 6, 9, 9), fill=hexc('#1f1b1b'))
d.rectangle((7, 7, 8, 8), fill=hexc('#c23b33'))
art['DARTBOARD'] = im

# Kitchen counter, front view (48x32): stone top, white cabinets with handles.
im, d = canvas(48, 32)
d.rectangle((0, 11, 47, 31), fill=OUTL)
d.rectangle((1, 12, 46, 15), fill=hexc('#d9d3c7'))
d.line((1, 16, 46, 16), fill=hexc('#a69f92'))
d.rectangle((1, 17, 46, 30), fill=hexc('#ece8e1'))
for x in (16, 32):
    d.line((x, 17, x, 30), fill=hexc('#b9b3a8'))
for x in (7, 23, 39):
    d.rectangle((x, 20, x + 2, 20), fill=hexc('#7a746b'))
d.line((1, 30, 46, 30), fill=hexc('#c9c3b8'))
art['COUNTER'] = im

# Fridge (16x32).
im, d = canvas(16, 32)
d.rectangle((1, 2, 14, 31), fill=OUTL)
d.rectangle((2, 3, 13, 30), fill=hexc('#e4e7ea'))
d.line((2, 13, 13, 13), fill=hexc('#9aa1a8'))
d.rectangle((11, 6, 11, 10), fill=hexc('#8b9299'))
d.rectangle((11, 16, 11, 22), fill=hexc('#8b9299'))
d.line((3, 4, 3, 12), fill=hexc('#ffffff'))
d.line((13, 3, 13, 30), fill=hexc('#c5cbd1'))
art['FRIDGE'] = im

# Coffee machine, sits on the counter (16x16).
im, d = canvas(16, 16)
d.rectangle((3, 2, 12, 15), fill=OUTL)
d.rectangle((4, 3, 11, 14), fill=hexc('#3a3434'))
d.rectangle((4, 3, 11, 5), fill=hexc('#5a5252'))
d.rectangle((6, 8, 9, 8), fill=hexc('#1c1818'))
d.rectangle((6, 11, 9, 13), fill=hexc('#efe9df'))
d.point((10, 4), fill=hexc('#e04a3f'))
art['COFFEE_MACHINE'] = im

# Glass case on a pedestal, for the star (24x40): the star itself is drawn over it as vector.
im, d = canvas(24, 40)
d.rectangle((3, 26, 20, 39), fill=OUTL)
d.rectangle((4, 27, 19, 38), fill=hexc('#d8d2c6'))
d.line((4, 27, 19, 27), fill=hexc('#f0ebe2'))
d.line((19, 28, 19, 38), fill=hexc('#b5aea1'))
d.line((4, 28, 4, 38), fill=hexc('#e6e0d5'))
d.rectangle((2, 24, 21, 25), fill=hexc('#8c8579'))
d.rectangle((4, 4, 19, 23), outline=hexc('#cfe6ec', 220), fill=hexc('#cfe6ec', 40))
d.line((6, 6, 6, 12), fill=hexc('#ffffff', 170))
d.line((7, 6, 9, 6), fill=hexc('#ffffff', 150))
d.line((17, 16, 17, 21), fill=hexc('#ffffff', 90))
d.rectangle((4, 3, 19, 3), fill=hexc('#8c8579'))
art['PEDESTAL'] = im

# Togo couch (Ligne Roset's low pleated sofa, a staple of modern tech offices), cognac leather.
TOGO = {'line': hexc('#4a2a17'), 'base': hexc('#b8743f'), 'hi': hexc('#d69c63'), 'lo': hexc('#8f5530')}


def togo(w, h, back_h, seats):
    im, d = canvas(w, h)
    t = TOGO
    # Backrest: a fat rounded roll along the top, folded into puffs.
    d.rounded_rectangle((0, 0, w - 1, back_h + 2), radius=4, fill=t['line'])
    d.rounded_rectangle((1, 1, w - 2, back_h + 1), radius=3, fill=t['base'])
    for i in range(1, seats * 2):
        x = round(i * (w - 2) / (seats * 2))
        d.line((x, 2, x, back_h), fill=t['lo'])
    d.line((3, 2, w - 4, 2), fill=t['hi'])
    # Seat: low and wide, with the deep horizontal pleats.
    d.rounded_rectangle((0, back_h, w - 1, h - 1), radius=4, fill=t['line'])
    d.rounded_rectangle((1, back_h + 1, w - 2, h - 2), radius=3, fill=t['base'])
    for y in range(back_h + 4, h - 2, 3):
        d.line((3, y, w - 4, y), fill=t['lo'])
        d.line((3, y - 1, w - 4, y - 1), fill=t['hi'])
    return im


art['TOGO_SOFA'] = togo(36, 22, 8, 2)
art['TOGO_CHAIR'] = togo(20, 20, 7, 1)
# A Togo chair seen from behind: the rounded back roll, pleated.
im, d = canvas(20, 14)
d.rounded_rectangle((0, 0, 19, 13), radius=5, fill=TOGO['line'])
d.rounded_rectangle((1, 1, 18, 12), radius=4, fill=TOGO['base'])
for y in (4, 7, 10):
    d.line((3, y, 16, y), fill=TOGO['lo'])
    d.line((3, y - 1, 16, y - 1), fill=TOGO['hi'])
art['TOGO_BACK'] = im

# Server rack (16x40): black cabinet, mesh door, rows of drive bays; its lights blink in the room.
im, d = canvas(16, 40)
d.rectangle((0, 0, 15, 39), fill=hexc('#121417'))
d.rectangle((1, 1, 14, 37), fill=hexc('#23272d'))
for y in range(3, 35, 4):
    d.rectangle((2, y, 13, y + 2), fill=hexc('#2f343b'))
    d.line((2, y, 13, y), fill=hexc('#3c424a'))
    d.point((11, y + 1), fill=hexc('#1f6f3a'))
d.rectangle((1, 38, 14, 39), fill=hexc('#0b0c0e'))
d.line((14, 1, 14, 37), fill=hexc('#3a3f46'))
art['RACK'] = im

# Bean bag (18x14), olive canvas, slumped.
im, d = canvas(18, 14)
d.ellipse((0, 2, 17, 13), fill=hexc('#2c2f22'))
d.ellipse((1, 3, 16, 12), fill=hexc('#6b7a4f'))
d.ellipse((3, 0, 14, 8), fill=hexc('#2c2f22'))
d.ellipse((4, 1, 13, 7), fill=hexc('#7f8f60'))
d.line((5, 2, 9, 2), fill=hexc('#98a878'))
d.line((3, 11, 14, 11), fill=hexc('#55613d'))
art['BEANBAG'] = im

# Arc floor lamp (24x40): marble base, steel arc, warm shade.
im, d = canvas(24, 40)
d.ellipse((0, 35, 8, 39), fill=hexc('#2b2626'))
d.ellipse((1, 35, 7, 38), fill=hexc('#e9e4da'))
d.line((4, 35, 4, 9), fill=hexc('#8d9096'))
d.arc((4, 2, 22, 20), 180, 270, fill=hexc('#8d9096'))
d.line((13, 2, 17, 3), fill=hexc('#8d9096'))
d.polygon([(14, 4), (21, 4), (23, 9), (12, 9)], fill=hexc('#2b2626'))
d.polygon([(15, 5), (20, 5), (22, 8), (13, 8)], fill=hexc('#f2c46b'))
art['ARC_LAMP'] = im

# A row of books for the top of a shelf (16x16).
im, d = canvas(16, 16)
cols = ['#8a3b33', '#2f5d7c', '#c9a24a', '#3f6b45', '#6d4c7d', '#b5562f']
x = 1
for i, c in enumerate(cols):
    h = 9 - (i * 3) % 4
    d.rectangle((x, 15 - h, x + 1, 15), fill=hexc(c))
    d.point((x, 15 - h + 2), fill=hexc('#e9dfc8'))
    x += 2
d.polygon([(13, 15), (14, 7), (15, 8), (15, 15)], fill=hexc('#2f5d7c'))
art['BOOKS'] = im

# Red brick wall tile (16x16): bricks 8x4 in a running bond, with mortar and a little variation.
rnd = random.Random(7)
im, d = canvas(16, 16)
d.rectangle((0, 0, 15, 15), fill=hexc('#b8a99a'))
for row in range(4):
    y = row * 4
    off = 0 if row % 2 == 0 else -4
    for bx in range(off, 16, 8):
        base = rnd.choice(['#9c4a36', '#a8523b', '#8f4331', '#a14d38'])
        d.rectangle((max(0, bx), y, min(15, bx + 6), y + 2), fill=hexc(base))
        if 0 <= bx < 16:
            d.line((max(0, bx), y, min(15, bx + 6), y), fill=hexc('#b9624a'))
art['BRICK'] = im

# Lime-wash floor tile (16x16): warm off-white, softly mottled.
rnd = random.Random(3)
im = Image.new('RGBA', (16, 16))
px = im.load()
for yy in range(16):
    for xx in range(16):
        v = rnd.choice([0, 0, 0, 1, 1, 2, -1])
        r, g_, b_ = 226 - 3 * v, 219 - 3 * v, 206 - 3 * v
        px[xx, yy] = (r, g_, b_, 255)
for xx in range(16):
    px[xx, 15] = (206, 198, 184, 255)
art['LIMEWASH'] = im

# Walnut versions of the wooden tables and desks: the same sprites, wood pixels darkened and cooled.
import colorsys
def walnut(im):
    im = im.copy()
    px = im.load()
    for y in range(im.height):
        for x in range(im.width):
            r, g, b, a = px[x, y]
            if not a:
                continue
            h, sat, v = colorsys.rgb_to_hsv(r / 255, g / 255, b / 255)
            if 0.03 < h < 0.14 and sat > 0.25:
                r2, g2, b2 = colorsys.hsv_to_rgb(h * 0.85, min(1, sat * 0.95), v * 0.6)
                px[x, y] = (round(r2 * 255), round(g2 * 255), round(b2 * 255), a)
    return im
for k in ('TABLE', 'DESK_FRONT', 'DESK_SIDE', 'SMALL_TABLE', 'COFFEE_TABLE'):
    art[k + '_WALNUT'] = walnut(art[k])

# Filing cabinet (16x26): three grey steel drawers with handles and label slots.
im, d = canvas(16, 26)
d.rectangle((0, 0, 15, 25), fill=OUTL)
d.rectangle((1, 1, 14, 24), fill=hexc('#8e949c'))
d.line((1, 1, 14, 1), fill=hexc('#b3b9c0'))
for i in range(3):
    y0 = 2 + i * 7
    d.rectangle((2, y0, 13, y0 + 6), fill=hexc('#a3a9b0'))
    d.line((2, y0 + 6, 13, y0 + 6), fill=hexc('#6c727a'))
    d.rectangle((5, y0 + 1, 10, y0 + 2), fill=hexc('#e9e4da'))
    d.rectangle((6, y0 + 4, 9, y0 + 4), fill=OUTL)
art['FILING_CABINET'] = im

# Kitchen floors to choose from: Pixel Agents' floor patterns, coloured.
art['KITCHEN_TERRACOTTA'] = colorize(Image.open(f'{A}/floors/floor_2.png'), 16, 55, -8, -35)
art['KITCHEN_SAGE'] = colorize(Image.open(f'{A}/floors/floor_4.png'), 140, 20, 8, -40)
art['KITCHEN_SLATE'] = colorize(Image.open(f'{A}/floors/floor_1.png'), 210, 10, -55, -45)
art['KITCHEN_OAK'] = colorize(Image.open(f'{A}/floors/floor_6.png'), 32, 40, 6, -70)

# ---- write --------------------------------------------------------------------------
out = [
    '// GENERATED by docs/office-art/art.py. Do not edit by hand.',
    "// Pixel Agents (github.com/pixel-agents-hq/pixel-agents, MIT): the six default characters, composed by its own",
    "// renderer (pixel art based on JIK-A-4, MetroCity), its furniture, and its floors coloured as in its default office.",
    '// The BonnevieLabs b. comes from the approved mark-blue parts in tools/labs-splash, never redrawn. DARTBOARD, COUNTER,',
    "// FRIDGE, COFFEE_MACHINE, PEDESTAL, BOOKS, BRICK and LIMEWASH are drawn by art.py in Pixel Agents' style.",
    '// A sheet is 128x96: rows down, up, right; frames walk1-3, type1-2, read1-2, seated (16x32 each).',
    '',
    'export const CHARACTER_NAMES = ["%s"] as const' % '", "'.join(names),
    'export const CHARACTERS: readonly string[] = [',
]
out += ['  "%s",' % c for c in chars]
out += [']', 'export const FURNITURE = {']
for k, im in art.items():
    out.append('  %s: { w: %d, h: %d, png: "%s" },' % (k, im.width, im.height, b64(im)))
out.append('} as const')
open(OUT, 'w').write('\n'.join(out) + '\n')
print('wrote', OUT, sum(len(x) for x in out))
