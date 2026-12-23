import { readFile } from 'node:fs/promises'

// Every pairing of text and background the admin's pages and components use, from the tokens
// themselves, so a change to a token is checked here (WCAG 2.2 AA: 4.5:1 for text, 3:1 for the
// focus outline and control borders)
const pairings = [
  ['foreground', 'background', 4.5, 'text on the page'],
  ['foreground', 'offwhite', 4.5, 'text on a card, field or banner'],
  ['muted', 'background', 4.5, 'hints and eyebrows on the page'],
  ['muted', 'offwhite', 4.5, 'hints on a card'],
  ['error', 'background', 4.5, 'error messages on the page'],
  ['error', 'offwhite', 4.5, 'error summary links and warning buttons'],
  ['offwhite', 'error', 4.5, 'a warning button under the pointer'],
  ['offwhite', 'foreground', 4.5, 'main buttons, dark tags and the skip link'],
  ['foreground', 'cyan', 4.5, 'a banner’s title'],
  ['foreground', 'green', 4.5, 'a success banner’s title'],
  ...[
    'yellow',
    'green',
    'cyan',
    'blue',
    'coral',
    'pink',
    'lavender',
    'orange'
  ].map((colour) => ['foreground', colour, 4.5, `a ${colour} tag`]),
  ['foreground', 'background', 3, 'the focus outline'],
  ['line', 'offwhite', 3, 'a field’s border'],
  ['error', 'offwhite', 3, 'a field’s border when its answer is wrong']
]

function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((start) => {
    const channel = parseInt(hex.slice(start, start + 2), 16) / 255
    return channel <= 0.03928
      ? channel / 12.92
      : ((channel + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contrast(first, second) {
  const [lighter, darker] = [luminance(first), luminance(second)].sort(
    (a, b) => b - a
  )
  return (lighter + 0.05) / (darker + 0.05)
}

describe('colour contrast', () => {
  let colours

  beforeAll(async () => {
    const tokens = await readFile(
      new URL('./foundations/_tokens.scss', import.meta.url),
      'utf8'
    )
    colours = Object.fromEntries(
      [...tokens.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6});/gi)].map(
        ([, name, value]) => [name, value]
      )
    )
  })

  test.each(pairings)(
    '%s on %s reaches %s:1, for %s',
    (text, background, minimum) => {
      expect(colours[text]).toBeDefined()
      expect(colours[background]).toBeDefined()
      expect(
        contrast(colours[text], colours[background])
      ).toBeGreaterThanOrEqual(minimum)
    }
  )
})
