import { load } from 'cheerio'

import { createServer } from '#/server/server.js'
import { statusCodes } from '#/server/common/constants/status-codes.js'
import { roles } from '#/server/plugins/auth.js'
import { signedIn } from '#/test-helpers/auth.js'

describe('#homeController', () => {
  let server

  beforeAll(async () => {
    server = await createServer()
    await server.initialize()
  })

  afterAll(async () => {
    await server.stop({ timeout: 0 })
  })

  test('shows an admin who they are signed in as, and what they can do', async () => {
    const { result, statusCode } = await server.inject({
      url: '/',
      auth: signedIn()
    })
    const $ = load(result)

    expect(statusCode).toBe(statusCodes.ok)
    expect($('title').text()).toBe('Innovation Hub admin')
    expect($('h1').text().trim()).toBe('Innovation Hub admin')
    expect($('[data-testid="signed-in-as"]').text()).toBe(
      'You are signed in as Test Admin.'
    )
    expect($('a[href="/sessions"]').text()).toBe('End a person’s sessions')
    expect($('a[href="/auth/sign-out"]').text()).toBe('Sign out')
  })

  test.each([
    ['an author', roles.author],
    ['an editor', roles.editor]
  ])('shows %s no admin tasks', async (_who, role) => {
    const { result, statusCode } = await server.inject({
      url: '/',
      auth: signedIn([role])
    })
    const $ = load(result)

    expect(statusCode).toBe(statusCodes.ok)
    expect($('[data-testid="admin-tasks"]')).toHaveLength(0)
    expect($('[data-testid="card-tasks"] a[href="/organisation"]').text()).toBe(
      'Your organisation'
    )
    expect($('a[href="/auth/sign-out"]').text()).toBe('Sign out')
  })

  test.each([
    ['an editor', roles.editor, 1],
    ['an author', roles.author, 0],
    ['an admin', roles.admin, 0]
  ])('offers %s review only if they edit', async (_who, role, links) => {
    const { result } = await server.inject({
      url: '/',
      auth: signedIn([role])
    })
    const $ = load(result)

    expect($('[data-testid="review-tasks"] a[href="/review"]')).toHaveLength(
      links
    )
  })

  test('has the site’s header, with sign-out for a signed-in person', async () => {
    const { result } = await server.inject({ url: '/', auth: signedIn() })
    const $ = load(result)

    expect($('body > a.skip-link').attr('href')).toBe('#main-content')
    expect($('header.site-header a.wordmark').text()).toBe(
      'Innovation Hub admin'
    )
    expect($('header nav[aria-label="Account"] a').attr('href')).toBe(
      '/auth/sign-out'
    )
  })

  test('offers no sign-out on an open page', async () => {
    const { result } = await server.inject('/privacy')
    const $ = load(result)

    expect($('header.site-header a.wordmark')).toHaveLength(1)
    expect($('a[href="/auth/sign-out"]')).toHaveLength(0)
  })

  test('sends someone without a session to sign in', async () => {
    const { statusCode, headers } = await server.inject('/')

    expect(statusCode).toBe(302)
    expect(headers.location).toBe('/auth/sign-in?redirect=%2F')
  })
})
