import { MockProvider, WebIdentityTokenProvider } from '@defra/hapi-auth-oidc'

import { createServer } from '#/server/server.js'
import { config } from '#/config/config.js'
import { getBackendClient } from '#/server/common/helpers/backend-client.js'
import {
  createClientAssertionProvider,
  endSession,
  roles,
  startSession
} from './auth.js'

const backend = { get: vi.fn() }

vi.mock('#/server/common/helpers/backend-client.js', () => ({
  getBackendClient: vi.fn()
}))

// A made-up access token: the session only reads its expiry
function accessToken(expiresInSec) {
  const part = (value) =>
    Buffer.from(JSON.stringify(value)).toString('base64url')
  const exp = Math.floor(Date.now() / 1000) + expiresInSec

  return `${part({ alg: 'none' })}.${part({ name: 'Test Admin', exp })}.`
}

const admin = {
  oid: '00000000-0000-4000-8000-000000000002',
  name: 'Test Admin',
  email: 'admin@example.com',
  roles: [roles.reader, roles.admin]
}

describe('#createClientAssertionProvider', () => {
  test('locally, names the client in a made-up JWT for the stub', async () => {
    const provider = createClientAssertionProvider({
      cdpEnvironment: 'local',
      clientId: 'made-up-client',
      issuer: 'http://localhost:8180/entra',
      federatedTokenAudience: 'api://AzureADTokenExchange'
    })
    const [header, payload, signature] = (
      await provider.getCredentials()
    ).split('.')

    expect(provider).toBeInstanceOf(MockProvider)
    expect(JSON.parse(Buffer.from(header, 'base64url'))).toEqual({
      alg: 'RS256',
      typ: 'JWT'
    })
    expect(JSON.parse(Buffer.from(payload, 'base64url'))).toEqual({
      iss: 'made-up-client',
      sub: 'made-up-client',
      aud: 'http://localhost:8180/entra',
      exp: 4102444800,
      jti: 'local'
    })
    expect(signature).not.toBe('')
  })

  test('in CDP, uses an AWS web identity token for Entra', () => {
    const provider = createClientAssertionProvider({
      cdpEnvironment: 'dev',
      clientId: 'made-up-client',
      issuer: 'https://made-up-tenant.example.com/v2.0',
      federatedTokenAudience: 'api://AzureADTokenExchange'
    })

    expect(provider).toBeInstanceOf(WebIdentityTokenProvider)
    expect(provider.audience).toEqual(['api://AzureADTokenExchange'])
  })
})

describe('#auth', () => {
  let server
  let refreshToken
  const lifetimeMs = config.get('auth.sessionLifetimeMs')

  beforeAll(async () => {
    server = await createServer()
    server.route([
      {
        // Stands in for the sign-in callback, which stores the session
        method: 'POST',
        path: '/test/sign-in',
        options: { auth: false, plugins: { crumb: false } },
        handler(request, h) {
          const { claims, expiresInSec = 3600, ageMs = 0 } = request.payload
          startSession(
            request,
            {
              claims,
              accessToken: accessToken(expiresInSec),
              refreshToken: 'made-up-refresh-token',
              expiresIn: expiresInSec
            },
            Date.now() - ageMs
          )
          return h.response().code(204)
        }
      },
      {
        method: 'GET',
        path: '/test/whoami',
        handler: (request) => ({
          credentials: request.auth.credentials,
          accessToken: request.auth.artifacts.accessToken
        })
      },
      {
        method: 'GET',
        path: '/test/sign-out',
        handler(request, h) {
          endSession(request)
          return h.response().code(204)
        }
      },
      {
        method: 'POST',
        path: '/test/protected-form',
        options: { plugins: { crumb: false } },
        handler: () => 'posted'
      },
      {
        // Under /public, which the request logs skip
        method: 'GET',
        path: '/public/test/protected-asset',
        handler: () => 'asset bytes'
      },
      {
        method: 'GET',
        path: '/test/try-sign-in',
        options: { auth: { mode: 'try' } },
        handler: (request) => ({
          isAuthenticated: request.auth.isAuthenticated
        })
      },
      {
        method: 'GET',
        path: '/test/protected-file',
        options: { plugins: { auth: { redirect: false } } },
        handler: () => 'file bytes'
      }
    ])
    await server.initialize()
    refreshToken = vi.spyOn(
      server.plugins['hapi-auth-oidc'].oidc,
      'ensureValidToken'
    )
  })

  afterAll(async () => {
    await server.stop({ timeout: 0 })
  })

  beforeEach(async () => {
    getBackendClient.mockReturnValue(backend)
    // Never revoked, unless a test says otherwise
    backend.get.mockResolvedValue({ statusCode: 404, payload: null })
    await server.methods.sessionRevokedAt.cache.drop(admin.oid)
    refreshToken.mockImplementation(async (_request, token) => ({
      token,
      refreshed: false
    }))
  })

  async function signIn(payload) {
    const response = await server.inject({
      method: 'POST',
      url: '/test/sign-in',
      payload: { claims: admin, ...payload }
    })
    const cookie = response.headers['set-cookie']
      .find((value) => value.startsWith('session='))
      .split(';')[0]

    return { response, cookie }
  }

  const get = (url, cookie) =>
    server.inject({ url, headers: cookie ? { cookie } : {} })

  describe('without a session', () => {
    test.each([
      ['/', '/auth/sign-in?redirect=%2F'],
      ['/test/whoami?a=1', '/auth/sign-in?redirect=%2Ftest%2Fwhoami%3Fa%3D1']
    ])('sends a page request for %s to sign-in', async (url, location) => {
      const response = await get(url)

      expect(response.statusCode).toBe(302)
      expect(response.headers.location).toBe(location)
    })

    test('refuses a form post with 401', async () => {
      const response = await server.inject({
        method: 'POST',
        url: '/test/protected-form'
      })

      expect(response.statusCode).toBe(401)
    })

    test('answers a route that does not redirect with 401 and no body', async () => {
      const response = await get('/test/protected-file')

      expect(response.statusCode).toBe(401)
      expect(response.payload).toBe('')
    })

    test('sets no session cookie', async () => {
      const response = await get('/')

      expect(response.headers['set-cookie']).toBeUndefined()
    })

    test('lets a route that only tries sign-in decide for itself', async () => {
      const response = await get('/test/try-sign-in')

      expect(response.statusCode).toBe(200)
      expect(response.result).toEqual({ isAuthenticated: false })
    })

    test.each(['/health', '/access-refused'])(
      'leaves the open page %s open',
      async (url) => {
        const response = await get(url)

        expect(response.headers.location).toBeUndefined()
        expect(response.statusCode).not.toBe(401)
      }
    )
  })

  describe('with a session', () => {
    test('keeps the session server-side, in a Lax, HttpOnly cookie', async () => {
      const { response } = await signIn()
      const cookie = response.headers['set-cookie'].find((value) =>
        value.startsWith('session=')
      )

      expect(cookie).toMatch(/; HttpOnly/)
      expect(cookie).toMatch(/; SameSite=Lax/)
      expect(cookie).not.toContain('admin@example.com')
      expect(cookie).not.toContain('made-up-refresh-token')
    })

    test('gives routes the signed-in person', async () => {
      const { cookie } = await signIn()
      const response = await get('/test/whoami', cookie)

      expect(response.statusCode).toBe(200)
      // The roles are the person's scope too, which routes check
      expect(response.result.credentials).toEqual({
        ...admin,
        scope: admin.roles
      })
    })

    test('takes the email from preferred_username when there is no email', async () => {
      const { cookie } = await signIn({
        claims: {
          ...admin,
          email: undefined,
          preferred_username: 'admin@example.com'
        }
      })
      const response = await get('/test/whoami', cookie)

      expect(response.result.credentials.email).toBe('admin@example.com')
    })

    test('accepts the admin role on its own', async () => {
      const { cookie } = await signIn({
        claims: { ...admin, roles: [roles.admin] }
      })

      expect((await get('/test/whoami', cookie)).statusCode).toBe(200)
    })

    test.each([
      ['an author', roles.author],
      ['an editor', roles.editor]
    ])('accepts %s, with their roles as the scope', async (_who, role) => {
      const { cookie } = await signIn({ claims: { ...admin, roles: [role] } })
      const response = await get('/test/whoami', cookie)

      expect(response.statusCode).toBe(200)
      expect(response.result.credentials.scope).toEqual([role])
    })

    test('treats a reader with no role of this service as no session', async () => {
      const { cookie } = await signIn({
        claims: { ...admin, roles: [roles.reader] }
      })

      expect((await get('/test/whoami', cookie)).statusCode).toBe(302)
    })

    test('ends a session older than the session lifetime', async () => {
      const { cookie } = await signIn({ ageMs: lifetimeMs + 1000 })
      const response = await get('/test/whoami', cookie)

      expect(response.statusCode).toBe(302)
      expect(response.headers.location).toMatch(/^\/auth\/sign-in/)
    })

    test('keeps a session just inside the session lifetime', async () => {
      const { cookie } = await signIn({ ageMs: lifetimeMs - 60_000 })

      expect((await get('/test/whoami', cookie)).statusCode).toBe(200)
    })

    test('treats a session without a needed role as no session', async () => {
      const { cookie } = await signIn({
        claims: { ...admin, roles: ['Other.Role'] }
      })

      expect((await get('/test/whoami', cookie)).statusCode).toBe(302)
    })

    test('refreshes an access token about to expire, and keeps the new one', async () => {
      const newToken = accessToken(3600)
      refreshToken.mockResolvedValueOnce({
        token: {
          accessToken: newToken,
          refreshToken: 'made-up-new-refresh-token',
          expiresIn: 3600
        },
        refreshed: true
      })
      const { cookie } = await signIn({ expiresInSec: 30 })

      const first = await get('/test/whoami', cookie)
      const second = await get('/test/whoami', cookie)

      expect(first.result.accessToken).toBe(newToken)
      expect(refreshToken).toHaveBeenLastCalledWith(expect.anything(), {
        accessToken: newToken,
        refreshToken: 'made-up-new-refresh-token'
      })
      expect(second.result.accessToken).toBe(newToken)
    })

    test('ends the session when the token cannot be refreshed', async () => {
      refreshToken.mockRejectedValueOnce(new Error('refresh refused'))
      const { cookie } = await signIn({ expiresInSec: 30 })

      const response = await get('/test/whoami', cookie)

      expect(response.statusCode).toBe(302)
      expect((await get('/test/whoami', cookie)).statusCode).toBe(302)
    })

    test('adds the object ID, and nothing else about the person, to request logs', async () => {
      const { cookie } = await signIn()
      let bindings
      server.events.once('response', (request) => {
        bindings = request.logger.bindings()
      })

      await get('/test/whoami', cookie)

      expect(bindings.user).toEqual({ id: admin.oid })
      expect(JSON.stringify(bindings)).not.toContain(admin.email)
      expect(JSON.stringify(bindings)).not.toContain(admin.name)
    })

    test('serves a path the request logs skip, such as /public, to a signed-in person', async () => {
      const { cookie } = await signIn()

      const response = await get('/public/test/protected-asset', cookie)

      expect(response.statusCode).toBe(200)
      expect(response.payload).toBe('asset bytes')
    })

    test('ends the session at sign-out', async () => {
      const { cookie } = await signIn()

      await get('/test/sign-out', cookie)

      expect((await get('/test/whoami', cookie)).statusCode).toBe(302)
    })
  })

  describe('when an admin ends the person’s sessions', () => {
    const revokedAt = (msAgo) => ({
      statusCode: 200,
      payload: { revokedAt: new Date(Date.now() - msAgo).toISOString() }
    })

    test('asks the backend about this person, with the service token only', async () => {
      const { cookie } = await signIn()

      await get('/test/whoami', cookie)

      expect(backend.get).toHaveBeenCalledWith(
        `/sessions/revocations/${admin.oid}`
      )
    })

    test('ends a session that started before the revocation', async () => {
      const { cookie } = await signIn({ ageMs: 60_000 })
      backend.get.mockResolvedValue(revokedAt(30_000))

      const response = await get('/test/whoami', cookie)

      expect(response.statusCode).toBe(302)
      expect(response.headers.location).toBe(
        '/auth/sign-in?redirect=%2Ftest%2Fwhoami'
      )
      // Ended, not just refused: a later answer from the backend does not bring it back
      await server.methods.sessionRevokedAt.cache.drop(admin.oid)
      backend.get.mockResolvedValue({ statusCode: 404, payload: null })
      expect((await get('/test/whoami', cookie)).statusCode).toBe(302)
    })

    test('answers a file request without a session with 401 and no body', async () => {
      const { cookie } = await signIn({ ageMs: 60_000 })
      backend.get.mockResolvedValue(revokedAt(30_000))

      const response = await get('/test/protected-file', cookie)

      expect(response.statusCode).toBe(401)
      expect(response.payload).toBe('')
    })

    test('keeps a session that started after the revocation', async () => {
      const { cookie } = await signIn()
      backend.get.mockResolvedValue(revokedAt(60_000))

      expect((await get('/test/whoami', cookie)).statusCode).toBe(200)
    })

    test('asks the backend at most once while its answer is cached', async () => {
      const { cookie } = await signIn()

      await get('/test/whoami', cookie)
      await get('/test/whoami', cookie)

      expect(backend.get).toHaveBeenCalledTimes(1)
    })

    test('lets no one in when the backend cannot answer, and keeps the session', async () => {
      const { cookie } = await signIn()
      backend.get.mockResolvedValue({ statusCode: 503, payload: null })

      const failed = await get('/test/whoami', cookie)
      backend.get.mockResolvedValue({ statusCode: 404, payload: null })

      expect(failed.statusCode).toBe(502)
      expect((await get('/test/whoami', cookie)).statusCode).toBe(200)
    })
  })
})
