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

  test.each([
    'Bricolage Grotesque Variable',
    'Inter Variable',
    'Open Sans Variable',
    'IBM Plex Mono'
  ])('declares the %s font', (family) => {
    expect(css).toMatch(new RegExp(`@font-face\\{font-family:"?${family}"?;`))
  })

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
})
