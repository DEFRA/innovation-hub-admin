import Boom from '@hapi/boom'
import { audit } from '@defra/cdp-auditing'
import { load } from 'cheerio'

import { createServer } from '#/server/server.js'
import { roles } from '#/server/plugins/auth.js'
import { getBackendClient } from '#/server/common/helpers/backend-client.js'

const backend = { get: vi.fn(), post: vi.fn() }

vi.mock('@defra/cdp-auditing', async (importOriginal) => ({
  ...(await importOriginal()),
  audit: vi.fn()
}))

vi.mock('#/server/common/helpers/backend-client.js', () => ({
  getBackendClient: vi.fn()
}))

// A made-up access token: the session only reads its expiry
function accessToken() {
  const part = (value) =>
    Buffer.from(JSON.stringify(value)).toString('base64url')
  const exp = Math.floor(Date.now() / 1000) + 3600

  return `${part({ alg: 'none' })}.${part({ exp })}.`
}

function tokensFor(tokenRoles) {
  return {
    accessToken: accessToken(),
    refreshToken: 'made-up-refresh-token',
    expiresIn: 3600,
    claims: {
      oid: '00000000-0000-4000-8000-000000000002',
      name: 'Test Admin',
      email: 'admin@example.com',
      roles: tokenRoles
    }
  }
}

describe('#auth routes', () => {
  let server
  let oidc

  beforeAll(async () => {
    server = await createServer()
    await server.initialize()
    oidc = server.plugins['hapi-auth-oidc'].oidc
    vi.spyOn(oidc, 'login')
    vi.spyOn(oidc, 'callback')
    vi.spyOn(oidc, 'ensureValidToken')
  })

  afterAll(async () => {
    await server.stop({ timeout: 0 })
  })

  beforeEach(() => {
    audit.mockClear()
    getBackendClient.mockReturnValue(backend)
    backend.post.mockResolvedValue({ statusCode: 204, payload: null })
    backend.get.mockResolvedValue({ statusCode: 404, payload: null })
    oidc.login.mockImplementation(async (_request, h) =>
      h.redirect('http://stub.example/authorize').takeover()
    )
    oidc.callback.mockResolvedValue(tokensFor([roles.reader, roles.admin]))
    oidc.ensureValidToken.mockImplementation(async (_request, token) => ({
      token,
      refreshed: false
    }))
  })

  const sessionCookie = (response) =>
    response.headers['set-cookie']
      ?.find((value) => value.startsWith('session='))
      ?.split(';')[0]

  /**
   * Signs in as the callback's person: sign-in, the provider (stubbed), then the callback.
   */
  async function signIn(redirect, method = 'GET') {
    const query =
      redirect === undefined ? '' : `?redirect=${encodeURIComponent(redirect)}`
    const start = await server.inject(`/auth/sign-in${query}`)
    const cookie = sessionCookie(start)
    const callback = await server.inject({
      method,
      url: '/auth/callback?code=made-up&state=made-up',
      headers: { cookie }
    })

    return { start, callback, cookie: sessionCookie(callback) ?? cookie }
  }

  const home = (cookie) => server.inject({ url: '/', headers: { cookie } })

  test.each(['/auth/sign-in', '/auth/callback', '/auth/sign-out'])(
    '%s is open',
    (path) => {
      expect(server.match('GET', path).settings.auth).toBe(false)
    }
  )

  test('sign-in sends the person to the sign-in provider', async () => {
    const { start } = await signIn('/')

    expect(start.statusCode).toBe(302)
    expect(start.headers.location).toBe('http://stub.example/authorize')
  })

  test('an admin is signed in and returned to the page they asked for', async () => {
    const { callback, cookie } = await signIn('/somewhere?a=1')

    expect(callback.statusCode).toBe(302)
    expect(callback.headers.location).toBe('/somewhere?a=1')
    expect((await home(cookie)).statusCode).toBe(200)
  })

  test('the admin role on its own is enough', async () => {
    oidc.callback.mockResolvedValue(tokensFor([roles.admin]))
    const { cookie } = await signIn('/')

    expect((await home(cookie)).statusCode).toBe(200)
  })

  test.each([
    ['author', roles.author],
    ['editor', roles.editor]
  ])('the %s role on its own is enough', async (_name, role) => {
    oidc.callback.mockResolvedValue(tokensFor([role]))
    const { cookie } = await signIn('/')

    expect((await home(cookie)).statusCode).toBe(200)
  })

  test('a reader with no role of this service is refused, with no session', async () => {
    oidc.callback.mockResolvedValue(tokensFor([roles.reader]))
    const { callback, cookie } = await signIn('/')

    expect(callback.statusCode).toBe(302)
    expect(callback.headers.location).toBe('/access-refused')
    expect(backend.post).not.toHaveBeenCalled()
    expect((await home(cookie)).statusCode).toBe(302)
  })

  test('the callback also accepts a form post, without a CSRF token', async () => {
    const { callback, cookie } = await signIn('/', 'POST')

    expect(callback.statusCode).toBe(302)
    expect((await home(cookie)).statusCode).toBe(200)
  })

  test('signing in starts a new session ID', async () => {
    const { start, callback } = await signIn('/')

    expect(sessionCookie(callback)).toBeDefined()
    expect(sessionCookie(callback)).not.toBe(sessionCookie(start))
  })

  test('the backend records the sign-in with the person’s token', async () => {
    const tokens = tokensFor([roles.reader, roles.admin])
    oidc.callback.mockResolvedValue(tokens)

    await signIn('/')

    expect(backend.post).toHaveBeenCalledWith(
      '/people/sign-ins',
      { service: 'admin' },
      { userToken: tokens.accessToken }
    )
  })

  test.each([
    ['no redirect', undefined],
    ['another site', 'https://evil.example.com'],
    ['a protocol-relative URL', '//evil.example.com'],
    ['a backslash path', '/\\evil.example.com']
  ])('with %s, returns to the home page', async (_name, redirect) => {
    const { callback } = await signIn(redirect)

    expect(callback.headers.location).toBe('/')
  })

  test.each([
    ['no roles', []],
    ['another role', ['Other.Role']]
  ])(
    'a person with %s is sent to access-refused, with no session',
    async (_name, tokenRoles) => {
      oidc.callback.mockResolvedValue(tokensFor(tokenRoles))
      const { callback, cookie } = await signIn('/')

      expect(callback.headers.location).toBe('/access-refused')
      expect((await home(cookie)).statusCode).toBe(302)
      expect(backend.post).not.toHaveBeenCalled()
    }
  )

  describe('when sign-in does not work', () => {
    const page = (response) => {
      const $ = load(response.payload)

      return {
        heading: $('h1').text().trim(),
        tryAgain: $('[data-testid="sign-in-try-again"]').attr('href')
      }
    }

    test('a callback the library cannot complete answers 400, with a way to try again', async () => {
      oidc.callback.mockRejectedValue(Boom.unauthorized('state mismatch'))
      const { callback, cookie } = await signIn('/somewhere?a=1')

      expect(callback.statusCode).toBe(400)
      expect(page(callback)).toEqual({
        heading: 'Sign-in did not work',
        tryAgain: '/auth/sign-in?redirect=%2Fsomewhere%3Fa%3D1'
      })
      expect((await home(cookie)).statusCode).toBe(302)
      expect(backend.post).not.toHaveBeenCalled()
    })

    test('a sign-in provider that cannot be reached at sign-in answers 503, keeping the page asked for', async () => {
      oidc.login.mockRejectedValue(new TypeError('fetch failed'))
      const start = await server.inject('/auth/sign-in?redirect=%2Fsomewhere')

      expect(start.statusCode).toBe(503)
      expect(page(start)).toEqual({
        heading: 'Sign-in did not work',
        tryAgain: '/auth/sign-in?redirect=%2Fsomewhere'
      })
    })

    test('a sign-in provider that cannot be reached at the callback answers 503', async () => {
      oidc.callback.mockRejectedValue(new TypeError('fetch failed'))
      const { callback, cookie } = await signIn('/somewhere')

      expect(callback.statusCode).toBe(503)
      expect(page(callback).tryAgain).toBe(
        '/auth/sign-in?redirect=%2Fsomewhere'
      )
      expect((await home(cookie)).statusCode).toBe(302)
    })

    test('the way to try again never leads to another site', async () => {
      oidc.login.mockRejectedValue(new TypeError('fetch failed'))
      const start = await server.inject(
        `/auth/sign-in?redirect=${encodeURIComponent('https://evil.example.com')}`
      )

      expect(page(start).tryAgain).toBe('/auth/sign-in?redirect=%2F')
    })

    test('the page carries the protective headers', async () => {
      oidc.login.mockRejectedValue(new TypeError('fetch failed'))
      const start = await server.inject('/auth/sign-in')

      expect(start.headers['x-robots-tag']).toBe('noindex, nofollow')
      expect(start.headers['content-security-policy']).toBeDefined()
    })
  })

  test('if the backend cannot record the sign-in, there is no session', async () => {
    backend.post.mockResolvedValue({ statusCode: 503, payload: null })
    const { callback, cookie } = await signIn('/')

    expect(callback.statusCode).toBe(502)
    expect((await home(cookie)).statusCode).toBe(302)
  })

  test('sign-out ends the session and says so', async () => {
    const { cookie } = await signIn('/')

    const response = await server.inject({
      url: '/auth/sign-out',
      headers: { cookie }
    })
    const $ = load(response.result)

    expect(response.statusCode).toBe(200)
    expect($('h1').text().trim()).toBe('You have signed out')
    expect($('a[href="/auth/sign-in"]').text()).toBe('Sign in again')
    expect((await home(cookie)).statusCode).toBe(302)
  })

  describe('audit events', () => {
    const oid = '00000000-0000-4000-8000-000000000002'

    test('a sign-in sends sign-in, with the object ID and service only', async () => {
      await signIn('/')

      expect(audit).toHaveBeenCalledTimes(1)
      expect(audit).toHaveBeenCalledWith({
        event: 'sign-in',
        service: 'admin',
        oid
      })
    })

    test('a refused sign-in sends sign-in-refused, with the reason', async () => {
      oidc.callback.mockResolvedValue(tokensFor([]))

      await signIn('/')

      expect(audit).toHaveBeenCalledTimes(1)
      expect(audit).toHaveBeenCalledWith({
        event: 'sign-in-refused',
        service: 'admin',
        oid,
        reason: 'no-role'
      })
    })

    test('a sign-in the backend did not record sends nothing', async () => {
      backend.post.mockResolvedValue({ statusCode: 503, payload: null })

      await signIn('/')

      expect(audit).not.toHaveBeenCalled()
    })

    test('a sign-out sends sign-out', async () => {
      const { cookie } = await signIn('/')
      audit.mockClear()

      await server.inject({ url: '/auth/sign-out', headers: { cookie } })

      expect(audit).toHaveBeenCalledWith({
        event: 'sign-out',
        service: 'admin',
        oid
      })
    })

    test('a sign-out without a session sends nothing', async () => {
      await server.inject('/auth/sign-out')

      expect(audit).not.toHaveBeenCalled()
    })
  })
})
