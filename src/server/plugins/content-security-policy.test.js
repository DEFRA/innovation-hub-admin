import { formActionSources } from './content-security-policy.js'
import { createServer } from '#/server/server.js'
import { signedIn } from '#/test-helpers/auth.js'

describe('#contentSecurityPolicy', () => {
  let server

  beforeAll(async () => {
    server = await createServer()
    await server.initialize()
  })

  afterAll(async () => {
    await server.stop({ timeout: 0 })
  })

  test.each([
    ['a page', '/', 200],
    ['an unknown page', '/not-a-page', 404]
  ])('sets the strict policy on %s', async (_name, url, statusCode) => {
    const response = await server.inject({
      method: 'GET',
      url,
      auth: signedIn()
    })
    const policy = response.headers['content-security-policy']

    expect(response.statusCode).toBe(statusCode)
    expect(policy.split(';').sort()).toEqual([
      "base-uri 'self'",
      "connect-src 'self'",
      "default-src 'self'",
      "font-src 'self'",
      // The local uploader, from UPLOADER_FORM_ACTION's local default
      "form-action 'self' http://localhost:7337",
      "frame-ancestors 'none'",
      "img-src 'self'",
      "object-src 'none'",
      "script-src 'self'",
      "style-src 'self'",
      "worker-src 'self'"
    ])
  })

  test('allows no inline code, nonces or other origins, but the local uploader for forms', async () => {
    const response = await server.inject({
      method: 'GET',
      url: '/',
      auth: signedIn()
    })
    const policy = response.headers['content-security-policy']
    const others = policy
      .split(';')
      .filter((directive) => !directive.trim().startsWith('form-action'))
      .join(';')

    expect(policy).not.toMatch(/unsafe-|nonce-|sha256-|data:/)
    expect(others).not.toMatch(/https?:/)
  })
})

describe('#formActionSources', () => {
  test('is this service alone without a local uploader', () => {
    expect(
      formActionSources({ cdpEnvironment: 'dev', uploaderFormAction: null })
    ).toEqual(['self'])
  })

  test('adds the local uploader’s origin locally', () => {
    expect(
      formActionSources({
        cdpEnvironment: 'local',
        uploaderFormAction: 'http://localhost:7337/upload-and-scan'
      })
    ).toEqual(['self', 'http://localhost:7337'])
  })

  test.each(['dev', 'test', 'prod'])(
    'refuses a local uploader in CDP’s %s environment',
    (cdpEnvironment) => {
      expect(() =>
        formActionSources({
          cdpEnvironment,
          uploaderFormAction: 'http://localhost:7337'
        })
      ).toThrow(
        `UPLOADER_FORM_ACTION is for local development only, not ${cdpEnvironment}`
      )
    }
  )
})
