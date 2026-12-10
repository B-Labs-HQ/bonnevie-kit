# Office art: how `hooks/kit/officeArt.ts` is made

The Helpers Office view uses Pixel Agents' art (github.com/pixel-agents-hq/pixel-agents, MIT; characters based on JIK-A-4, MetroCity). Built 2026-12-10 from Pixel Agents' `main` (shallow clone). Needs Python 3 with Pillow and Bun.

1. Clone Pixel Agents somewhere outside this repo: `git clone --depth 1 https://github.com/pixel-agents-hq/pixel-agents <PA>`.
2. `python3 dump.py <PA>/webview-ui/src/characters/art <OUT>/art` decodes the wardrobe PNGs to raw RGBA (`art.bin` + `art.json`).
3. `PA=<PA> OUT=<OUT> bun sheets.ts`: runs Pixel Agents' own `CharacterRenderer` on its six default profiles and writes `char_N.raw` (128x96 RGBA sheets). `art.py` adds a seventh, Nova: Dress with its clothes hue-shifted. Then turn each into `char_N.png` (Pillow `Image.frombytes('RGBA', (128, 96), raw)`).
4. `python3 art.py <PA> <OUT>`: writes `hooks/kit/officeArt.ts` with the six sheets, Pixel Agents' furniture (desk, computers, benches, chair, sofas, coffee table, tables, shelves, paintings, plants, clock, bin, coffee) and its floors coloured as in its default office (wood `floor_6` h25 s48 b-43 c-88, lounge `floor_0` h209 s39 b-25 c-80, kitchen checker `floor_8` h209 s0 b-16 c-8), the b. in blue and white, and the pieces it draws itself in Pixel Agents' style: dartboard, kitchen counter, fridge, coffee machine, glass case on a pedestal, books, red brick, lime wash, a cognac Togo sofa, Togo chairs (front and back), server racks, a bean bag, an arc floor lamp, a filing cabinet, walnut versions of the tables and desks, and four kitchen floors coloured from Pixel Agents' floor patterns (terracotta, sage, slate, oak).

5. The b. (`GRAFFITI`, and `GRAFFITI_WHITE` for the brick wall) is layered from the approved `mark-blue-{ring,letter,dot}.png` (BonnevieLabs™ brand files, not in this repo), cropped and scaled to 28 px with crisp alpha. Never redraw it.

Sheet layout: rows down, up, right; frames walk1-3, type1-2, read1-2, seated; 16x32 each.
