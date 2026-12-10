// The brief for "Design your office": written to <config>/mods/office/GUIDE.md when the
// button is pressed, and the new chat is told to read it first. Spec: docs/DESIGN.md
// ("helpers", Design your office), decision 0010.
import { FURNITURE } from './officeArt'

export const OFFICE_PROMPT =
  'Help me design my BonnevieLabs office (the pixel-art office in the Helpers tab of the BonnevieLabs Kit). ' +
  'Read GUIDE.md in this folder first and follow it. Then ask me what I would like to change.'

const pieces = Object.keys(FURNITURE)
  .filter(k => !['GRAFFITI', 'WOOD', 'PC_ON_1', 'PC_ON_2', 'PC_ON_3', 'PC_OFF', 'DESK_FRONT'].includes(k))
  .join(', ')

export const OFFICE_GUIDE = `# Design your BonnevieLabs office

You are helping someone restyle the pixel-art office in the Helpers tab of the BonnevieLabs Kit.
Each of their Claude Code helpers (subagents) sits at a desk in that room while it works.
The office reads this folder. You change it only by writing JSON and PNG data here.

## How the office reads this folder

- \`office.json\` is their design. It is read every few seconds.
- \`office.draft.json\` is a preview. While it exists, the Helpers tab shows it instead of office.json, with the line "Preview of your office draft".
- Anything the office cannot read, or reads wrong, is ignored and the default is used. A bad edit never breaks the kit.

## The way to work

1. Ask what they want: a colour, a floor, their own avatar, a drink on a desk, a plant, a poster, a new character.
2. Write the change to \`office.draft.json\`, starting from a copy of office.json if it exists. Tell them to look at the Helpers tab. If no helper is working, the room still shows with empty desks.
3. When they say keep it: copy office.json to office.json.bak (if office.json exists), rename office.draft.json to office.json, and say it is saved. When they say no: change the draft, or delete it.
4. Keep it small and reversible. Never touch anything outside this folder.

## office.json

\`\`\`json
{
  "theme": "house",
  "wall": { "color": "#28374b", "top": "#141d27" },
  "floor": { "png": "<base64 PNG, 16x16 tile>", "tint": "#734728", "tintOpacity": 0.3 },
  "graffiti": true,
  "characters": [{ "name": "Maya", "png": "<base64 PNG, 128x96 sheet>" }],
  "items": [
    { "furniture": "COFFEE", "desk": 1 },
    { "furniture": "LARGE_PLANT", "x": 4, "y": 140 },
    { "png": "<base64 PNG>", "w": 16, "h": 16, "desk": 2 }
  ]
}
\`\`\`

Every key is optional.

- **theme:** the room's look. \`house\` (the default): red brick wall, the b. in white, lime-wash floor throughout, Persian carpets under every table and the star's pedestal. \`pixel\`: Pixel Agents' own navy wall, wood office floor and blue lounge.
- **kitchen:** the kitchen floor: \`terracotta\` (default), \`checker\` (default in pixel), \`sage\`, \`slate\` or \`oak\`.
- **star:** how the star in its clear glass case reads: \`blue\` (default, a BonnevieLabs-blue glow and a thin navy outline), \`outline\`, \`spot\` (a light from above) or \`silver\`.
- **wood:** the tables and desks: \`walnut\` (default in house) or \`oak\`.
- **wall.color / wall.top:** hex colours for the wall (instead of the theme's) and the dark band along its top.
- **floor.png:** your own 16x16 tile for the office floor. **floor.tint:** a colour laid over the office floor, at **tintOpacity** (0 to 1, default 0.35).
- **graffiti:** false hides the BonnevieLabs b. on the wall (white on the brick of \`house\`, blue on \`pixel\`'s wall). Never redraw or recolour the b.
- **characters:** up to 6 of their own characters. The first one is the boss (the main chat, at the big desk); the rest join Pixel Agents' cast as helpers. The name shows in the list under the office.
- **items:** up to 24 things in the room. Each is either a built-in piece by name (\`furniture\`) or their own pixel art (\`png\` with its \`w\` and \`h\`, at most 64x64). It goes on a seat's desk (\`desk\`: 1 to 6, the long table's seats, left then right, top to bottom) or at a spot (\`x\`, \`y\` in room pixels; the room is 400 wide and 236 tall: the office is the left 197, the lounge the right 197, the kitchen the lounge's bottom-right corner).
- Built-in pieces: ${pieces}.
- All custom art together may be at most 30,000 base64 characters (about 22 KB of PNG). Keep PNGs small: pixel art at its real size, saved with optimisation.

## A character sheet

A character is one 128x96 PNG with a transparent background, in Pixel Agents' layout. It has 3 rows of 8 frames, each frame 16 wide and 32 tall.

- **Rows:** facing down (toward us), facing up (away from us), facing right.
- **Frames, left to right:** walk 1, walk 2, walk 3, type 1, type 2, read 1, read 2, seated.

The office uses every row: helpers sit sideways at the long table, facing left or right (type, read or seated frames), the boss faces down, everyone walks between the office, lounge and kitchen (walk frames in all directions; left is the right row mirrored) and sits or stands there. So make every row.

The seven built-in characters (Pixel Agents' six plus Nova, a recoloured Dress) are in \`cast/\` as base64 text (\`cast/Miguel.png.b64\` and so on). Decode one and edit it: change hair, clothes or skin colours with Python and Pillow. That is the easiest way to make someone's avatar. Keep the outline and shading style. To draw from scratch, match their size and style: 16x32 frames, dark outlines, 3 to 4 shades per colour.

## Taste

- Keep it pixel art, crisp, at real pixel size. No smooth gradients, photos or emoji.
- Keep the room chill. Pixel Agents' muted navy, warm wood and soft greens are the house look. Add colour in small accents.
- The BonnevieLabs b. on the wall and the AI star in its glass case in the lounge are part of the room. Leave them as they are.
- Show the person each change in the preview before saving it.

## Credits

The office art is from Pixel Agents (github.com/pixel-agents-hq/pixel-agents, MIT). The characters are based on JIK-A-4's MetroCity pack.
`
