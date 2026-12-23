import { load } from 'cheerio'

import { createServer } from '#/server/server.js'
import { statusCodes } from '#/server/common/constants/status-codes.js'

describe('#privacyController', () => {
  let server

  beforeAll(async () => {
    server = await createServer()
    await server.initialize()
  })

  afterAll(async () => {
    await server.stop({ timeout: 0 })
  })

  test('shows the privacy notice without a session', async () => {
    const response = await server.inject({ url: '/privacy' })
    const $ = load(response.result)

    expect(response.statusCode).toBe(statusCodes.ok)
    expect($('title').text()).toBe('Privacy notice / Innovation Hub admin')
    expect($('h1').text().trim()).toBe('Privacy notice')
  })

  test('says its wording is a placeholder', async () => {
    const $ = load((await server.inject({ url: '/privacy' })).result)

    expect($('[data-testid="privacy-placeholder"]').text()).toContain(
      'placeholder wording'
    )
  })

  test('lists the personal data the service holds', async () => {
    const $ = load((await server.inject({ url: '/privacy' })).result)
    const items = $('[data-testid="privacy-data"] li')
      .map((_i, el) => $(el).text())
      .get()
      .join(' ')

    for (const data of ['name', 'email address', 'object ID', 'IP address']) {
      expect(items).toContain(data)
    }
  })

  test('is open: it needs no session', () => {
    expect(server.match('GET', '/privacy').settings.auth).toBe(false)
  })

  test('works without JavaScript and has no inline code', async () => {
    const $ = load((await server.inject({ url: '/privacy' })).result)

    expect($('script:not([src])')).toHaveLength(0)
    expect($('style')).toHaveLength(0)
    expect($('[style]')).toHaveLength(0)
  })
})
