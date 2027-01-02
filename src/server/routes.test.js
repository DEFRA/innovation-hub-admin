import { load } from 'cheerio'

import { config } from '#/config/config.js'
import { createServer } from '#/server/server.js'
import { statusCodes } from '#/server/common/constants/status-codes.js'
import { roles } from '#/server/plugins/auth.js'
import { signedIn } from '#/test-helpers/auth.js'

// The open routes, as contracts/routes.md lists them. Every other route needs sign-in.
const openRoutes = [
  'get /health',
  'get /robots.txt',
  'get /auth/sign-in',
  'get /auth/callback',
  'post /auth/callback',
  'get /auth/sign-out',
  'get /privacy',
  'get /cookies',
  'get /access-refused',
  // Only the stylesheet and fonts; see serve-static-files.test.js
  'get /public/{file*}',
  // The template's empty favicon: browsers ask for it on every page, the open ones included
  'get /favicon.ico'
]

// A made-up value for each path parameter, so each route can be requested
const sampleUrl = (path) =>
  path.replace('{file*}', 'made-up.js').replace(/\{\w+\*?\}/g, 'made-up')

describe('every route', () => {
  let server
  let routes

  beforeAll(async () => {
    // With every part of the service on, so every route is checked
    config.set('findAnIdeaEnabled', true)
    config.set('editThePackEnabled', true)
    server = await createServer()
    await server.initialize()
    routes = server.table().map((route) => ({
      route,
      name: `${route.method} ${route.path}`,
      auth: server.auth.lookup(route)
    }))
  })

  afterAll(async () => {
    config.set('findAnIdeaEnabled', false)
    config.set('editThePackEnabled', false)
    await server.stop({ timeout: 0 })
  })

  test('only the agreed routes are open', () => {
    const open = routes.filter(({ auth }) => !auth).map(({ name }) => name)

    expect(open.sort()).toEqual([...openRoutes].sort())
  })

  test('every protected route says which roles it allows', () => {
    // The roles each part of the service allows, as contracts/routes.md lists them
    const allowed = (name) => {
      if (/ \/(content|sessions|organisations|filters)(\/|$)/.test(name)) {
        return [roles.admin]
      }
      if (/ \/(review|pack)(\/|$)/.test(name)) {
        return [roles.editor]
      }
      if (/ \/cards\/\{id\}\/history$/.test(name)) {
        return [roles.author, roles.editor, roles.admin]
      }
      if (/ \/(organisation|cards)(\/|$)/.test(name)) {
        return [roles.author, roles.editor]
      }
      return [roles.admin, roles.editor, roles.author]
    }

    for (const { name, route } of routes.filter(
      ({ name }) => !openRoutes.includes(name)
    )) {
      const scope = server.auth.lookup(route)?.access?.[0]?.scope?.selection
      expect({ name, scope }).toEqual({
        name,
        scope: allowed(name)
      })
    }
  })

  test.each([
    ['an author', roles.author],
    ['an editor', roles.editor]
  ])('refuses %s the admins’ pages', async (_who, role) => {
    for (const url of [
      '/content',
      '/content/import',
      '/sessions',
      '/organisations',
      '/filters'
    ]) {
      const { statusCode } = await server.inject({
        url,
        auth: signedIn([role])
      })
      expect({ url, statusCode }).toEqual({ url, statusCode: 403 })
    }
  })

  test('refuses an author and an admin the editors’ pages', async () => {
    for (const role of [roles.author, roles.admin]) {
      const { statusCode } = await server.inject({
        url: '/pack',
        auth: signedIn([role])
      })
      expect({ role, statusCode }).toEqual({ role, statusCode: 403 })
    }
  })

  test('every other route requires a session', () => {
    const protectedRoutes = routes.filter(
      ({ name }) => !openRoutes.includes(name)
    )

    expect(protectedRoutes.length).toBeGreaterThan(0)
    for (const { name, auth } of protectedRoutes) {
      expect({ name, mode: auth?.mode }).toEqual({ name, mode: 'required' })
    }
  })

  test('every protected route gives an anonymous request nothing', async () => {
    const protectedRoutes = routes.filter(
      ({ name }) => !openRoutes.includes(name)
    )

    for (const { route, name } of protectedRoutes) {
      const response = await server.inject({
        method: route.method,
        url: sampleUrl(route.path)
      })
      const answer = { name, statusCode: response.statusCode }

      if (route.method === 'get' && response.statusCode === statusCodes.found) {
        expect(response.headers.location).toMatch(/^\/auth\/sign-in\?redirect=/)
      } else if (route.method === 'get') {
        // Files: 401 with no body
        expect(answer).toEqual({ name, statusCode: statusCodes.unauthorized })
        expect(response.payload).toBe('')
      } else {
        // A form post cannot be replayed after sign-in, so it gets the 401 error page
        expect(answer).toEqual({ name, statusCode: statusCodes.unauthorized })
        expect(load(response.payload)('title').text()).toBe(
          'Unauthorized / Innovation Hub admin'
        )
      }
    }
  })

  // Paths that try to reach protected files through the open ones, or by spelling them
  // differently. None may answer with content.
  test.each([
    '/public/../assets/made-up.js',
    '/public/%2e%2e/assets/made-up.js',
    '/public/..%2fassets/made-up.js',
    '/public/assets/..%2f..%2fpackage.json',
    '/public/%2e%2e%2f%2e%2e%2fpackage.json',
    '/public/assets/%2e%2e/.vite/manifest.json',
    '/privacy/../',
    '/privacy/..%2f',
    '/auth/sign-out/../../',
    '//',
    '/%2e%2e/',
    '/%61ssets/made-up.js',
    '/assets/%2e%2e/assets/made-up.js'
  ])('an anonymous request for %s gets no content', async (url) => {
    const response = await server.inject({ method: 'GET', url })

    expect([
      statusCodes.found,
      statusCodes.badRequest,
      statusCodes.unauthorized,
      statusCodes.notFound
    ]).toContain(response.statusCode)

    if (response.statusCode === statusCodes.found) {
      expect(response.headers.location).toMatch(/^\/auth\/sign-in\?redirect=/)
    }
  })
})
