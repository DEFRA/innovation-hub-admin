import { createServer } from '#/server/server.js'
import { statusCodes } from '#/server/common/constants/status-codes.js'

describe('#robotsController', () => {
  let server

  beforeAll(async () => {
    server = await createServer()
    await server.initialize()
  })

  afterAll(async () => {
    await server.stop({ timeout: 0 })
  })

  test('disallows everything, as plain text, without a session', async () => {
    const response = await server.inject({ url: '/robots.txt' })

    expect(response.statusCode).toBe(statusCodes.ok)
    expect(response.headers['content-type']).toMatch(/^text\/plain/)
    expect(response.payload).toBe('User-agent: *\nDisallow: /\n')
    expect(response.headers['x-robots-tag']).toBe('noindex, nofollow')
  })

  test('is open: it needs no session', () => {
    expect(server.match('GET', '/robots.txt').settings.auth).toBe(false)
  })
})
