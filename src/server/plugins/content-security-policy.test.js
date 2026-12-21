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
      "form-action 'self'",
      "frame-ancestors 'none'",
      "img-src 'self'",
      "object-src 'none'",
      "script-src 'self'",
      "style-src 'self'",
      "worker-src 'self'"
    ])
  })

  test('allows no inline code, nonces or other origins', async () => {
    const response = await server.inject({
      method: 'GET',
      url: '/',
      auth: signedIn()
    })
    const policy = response.headers['content-security-policy']

    expect(policy).not.toMatch(/unsafe-|nonce-|sha256-|https?:|data:/)
  })
})
