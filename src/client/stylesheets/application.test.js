import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { build } from 'vite'

describe('#application stylesheet build', () => {
  let outDir
  let css
  let assets

  beforeAll(async () => {
    outDir = await mkdtemp(path.join(tmpdir(), 'stylesheet-build-'))
    await build({
      configFile: 'vite.config.js',
      logLevel: 'silent',
      build: { outDir, emptyOutDir: true }
    })
    assets = await readdir(path.join(outDir, 'assets'))
    const stylesheet = assets.find(
      (file) => file.startsWith('applicationCss-') && file.endsWith('.css')
    )
    css = await readFile(path.join(outDir, 'assets', stylesheet), 'utf8')
  })

  afterAll(async () => {
    await rm(outDir, { recursive: true, force: true })
  })

  // The same families the reader's site declares, so its tokens name fonts this service has
  test.each(['Bricolage Grotesque', 'Inter', 'Open Sans', 'IBM Plex Mono'])(
    'declares the %s font',
    (family) => {
      expect(css).toMatch(new RegExp(`@font-face\\{font-family:"?${family}"?;`))
    }
  )

  test('serves every font file from the service itself', () => {
    const urls = [...css.matchAll(/url\(([^)]+)\)/g)].map(([, url]) => url)

    expect(urls.length).toBeGreaterThan(0)
    for (const url of urls) {
      expect(url).toMatch(/^\/public\/assets\/[\w-]+\.woff2?$/)
      expect(assets).toContain(path.basename(url))
    }
  })

  test('loads nothing from elsewhere and inlines nothing', () => {
    expect(css).not.toMatch(/https?:|data:|govuk/)
  })
  // The reader's site's tokens, from the frontend's site/_foundations.scss. A change there is
  // made here too, so the two services keep one look.
  const siteTokens = {
    '--background': '#f7f1e6',
    '--foreground': '#171513',
    '--muted': '#676058',
    '--line': '#171513',
    '--offwhite': '#fffdf7',
    '--yellow': '#ffe456',
    '--space-sm': '.75rem',
    '--space-md': '1rem',
    '--space-lg': '1.5rem',
    '--space-xl': '2.4rem',
    '--radius-card': '8px',
    '--font-display':
      '"Bricolage Grotesque", "Arial Black", system-ui, sans-serif',
    '--font-body': '"Inter", arial, helvetica, sans-serif',
    '--font-mono': '"IBM Plex Mono", "SFMono-Regular", consolas, monospace'
  }

  test.each(Object.entries(siteTokens))(
    'holds the site’s %s',
    (token, value) => {
      const root = css.match(/:root\{([^}]*)\}/)[1]
      const declared = Object.fromEntries(
        root.split(';').map((declaration) => {
          const [name, ...rest] = declaration.split(':')
          return [name, rest.join(':')]
        })
      )

      expect(declared[token]).toBe(value)
    }
  )

  test('has the site’s header, pill buttons, cards and text fields', () => {
    for (const rule of [
      '.site-header{',
      '.wordmark{',
      '.eyebrow{',
      '.text-button{',
      '.app-card{',
      '.app-textarea{',
      '.skip-link{'
    ]) {
      expect(css).toContain(rule)
    }
  })
})
