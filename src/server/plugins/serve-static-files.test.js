import { readFileSync } from 'node:fs'
import path from 'node:path'

import { createServer } from '#/server/server.js'
import { statusCodes } from '#/server/common/constants/status-codes.js'
import { config } from '#/config/config.js'
import { signedIn } from '#/test-helpers/auth.js'

// The built files, from Vite's manifest: npm run build:frontend comes before the tests
const manifest = JSON.parse(
  readFileSync(
    path.join(config.get('root'), '.public/.vite/manifest.json'),
    'utf8'
  )
)
const built = (source) => manifest[source].file.replace(/^assets\//, '')
const stylesheet = built('src/client/stylesheets/application.scss')
const script = built('src/client/javascripts/application.js')
const font = Object.values(manifest)
  .map(({ file }) => file)
  .find((file) => file.endsWith('.woff2'))
  .replace(/^assets\//, '')

describe('#serveStaticFiles', () => {
  let server

  beforeAll(async () => {
    server = await createServer()
    await server.initialize()
  })

  afterAll(async () => {
    await server.stop({ timeout: 0 })
  })

  const get = (url, auth) => server.inject({ method: 'GET', url, auth })

  test('Should serve favicon as expected', async () => {
    const { statusCode } = await get('/favicon.ico')

    expect(statusCode).toBe(statusCodes.noContent)
  })

  describe('open, under /public', () => {
    test('serves the stylesheet without a session', async () => {
      const response = await get(`/public/assets/${stylesheet}`)

      expect(response.statusCode).toBe(statusCodes.ok)
      expect(response.headers['content-type']).toMatch(/^text\/css/)
    })

    test('serves the fonts without a session', async () => {
      const response = await get(`/public/assets/${font}`)

      expect(response.statusCode).toBe(statusCodes.ok)
      expect(response.headers['content-type']).toBe('font/woff2')
    })

    test.each([
      ['a script', () => `/public/assets/${script}`],
      ['a source map', () => `/public/assets/${script}.map`],
      ['the manifest', () => '/public/.vite/manifest.json'],
      ['a file outside the built assets', () => '/public/../package.json'],
      ['the folder', () => '/public/assets/']
    ])('does not serve %s', async (_name, url) => {
      const response = await get(url(), signedIn())

      expect(response.statusCode).toBe(statusCodes.notFound)
    })
  })

  describe('protected, under /assets', () => {
    test.each([
      ['a script', () => script],
      ['the stylesheet', () => stylesheet]
    ])(
      'answers 401 with no body for %s without a session',
      async (_name, file) => {
        const response = await get(`/assets/${file()}`)

        expect(response.statusCode).toBe(statusCodes.unauthorized)
        expect(response.payload).toBe('')
        expect(response.headers.location).toBeUndefined()
      }
    )

    test('serves a built file to a signed-in person', async () => {
      const response = await get(`/assets/${stylesheet}`, signedIn())

      expect(response.statusCode).toBe(statusCodes.ok)
      expect(response.headers['content-type']).toMatch(/^text\/css/)
    })

    test('serves the script to a signed-in person', async () => {
      const response = await get(`/assets/${script}`, signedIn())

      // The script is empty until the site has one, which hapi answers with 204
      expect([statusCodes.ok, statusCodes.noContent]).toContain(
        response.statusCode
      )
    })
  })
})
