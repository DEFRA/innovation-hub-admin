import Hapi from '@hapi/hapi'

import { securityHeaders } from './security-headers.js'
import { createServer } from '#/server/server.js'
import { signedIn } from '#/test-helpers/auth.js'

describe('#securityHeaders', () => {
  let server

  beforeAll(async () => {
    server = Hapi.server()
    await server.register(securityHeaders)
    server.route([
      { method: 'GET', path: '/ok', handler: () => ({ message: 'success' }) },
      {
        method: 'GET',
        path: '/empty',
        handler: (_request, h) => h.response().code(204)
      },
      {
        method: 'GET',
        path: '/broken',
        handler: () => {
          throw new Error('Something went wrong')
        }
      }
    ])
    await server.initialize()
  })

  afterAll(async () => {
    await server.stop({ timeout: 0 })
  })

  test.each([
    ['a successful response', '/ok', 200],
    ['an empty response', '/empty', 204],
    ['an unhandled error', '/broken', 500],
    ['an unknown path', '/not-a-route', 404]
  ])('adds noindex to %s', async (_name, url, statusCode) => {
    const response = await server.inject({ method: 'GET', url })

    expect(response.statusCode).toBe(statusCode)
    expect(response.headers['x-robots-tag']).toBe('noindex, nofollow')
  })
})

describe('#securityHeaders in the service', () => {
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
    ['the error page', '/not-a-page', 404],
    ['the health check', '/health', 200]
  ])('adds noindex to %s', async (_name, url, statusCode) => {
    const response = await server.inject({
      method: 'GET',
      url,
      auth: signedIn()
    })

    expect(response.statusCode).toBe(statusCode)
    expect(response.headers['x-robots-tag']).toBe('noindex, nofollow')
  })
})
