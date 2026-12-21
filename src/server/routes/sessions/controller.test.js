import { load } from 'cheerio'

import { createServer } from '#/server/server.js'
import { getBackendClient } from '#/server/common/helpers/backend-client.js'
import { signedIn } from '#/test-helpers/auth.js'

const backend = { get: vi.fn(), post: vi.fn() }

vi.mock('#/server/common/helpers/backend-client.js', () => ({
  getBackendClient: vi.fn()
}))

const reader = {
  oid: '00000000-0000-4000-8000-000000000001',
  name: 'Test Reader',
  email: 'reader@example.com',
  lastSignInAt: '2026-01-02T09:30:00.000Z'
}

describe('#sessions routes', () => {
  let server

  beforeAll(async () => {
    server = await createServer()
    await server.initialize()
  })

  afterAll(async () => {
    await server.stop({ timeout: 0 })
  })

  beforeEach(() => {
    getBackendClient.mockReturnValue(backend)
    backend.get.mockResolvedValue({ statusCode: 200, payload: [reader] })
    backend.post.mockResolvedValue({ statusCode: 204, payload: null })
  })

  const cookiesFrom = (response, jar = {}) => {
    for (const header of response.headers['set-cookie'] ?? []) {
      const [pair] = header.split(';')
      const [name, value] = pair.split('=')
      jar[name] = value
    }
    return jar
  }
  const cookieHeader = (jar) =>
    Object.entries(jar)
      .map(([name, value]) => `${name}=${value}`)
      .join('; ')

  const find = (email, jar = {}) =>
    server.inject({
      url: `/sessions${email === undefined ? '' : `?email=${encodeURIComponent(email)}`}`,
      auth: signedIn(),
      headers: { cookie: cookieHeader(jar) }
    })

  /**
   * Finds the reader and presses their button, as a browser would: the form's own fields,
   * including its CSRF token, with the cookies the page set.
   */
  async function endReadersSessions(changes = {}) {
    const page = await find('reader@example.com')
    const jar = cookiesFrom(page)
    const $ = load(page.result)
    const fields = Object.fromEntries(
      $('[data-testid="people"] form input')
        .map((_i, input) => [[$(input).attr('name'), $(input).val()]])
        .get()
    )
    const response = await server.inject({
      method: 'POST',
      url: '/sessions',
      auth: signedIn(),
      headers: { cookie: cookieHeader(jar) },
      payload: { ...fields, ...changes }
    })

    return { response, jar: cookiesFrom(response, jar) }
  }

  test('shows the form to find a person', async () => {
    const response = await find()
    const $ = load(response.result)

    expect(response.statusCode).toBe(200)
    expect($('h1').text().trim()).toBe('End a person’s sessions')
    expect($('form[method="get"] input#email[name="email"]')).toHaveLength(1)
    expect($('label[for="email"]').text()).toBe('Email address')
    expect(backend.get).not.toHaveBeenCalled()
  })

  test('finds people by email, with the admin’s own token', async () => {
    const response = await find('Reader@Example.com')
    const $ = load(response.result)

    expect(backend.get).toHaveBeenCalledWith(
      '/people?email=Reader%40Example.com',
      { userToken: 'made-up-access-token' }
    )
    expect(response.statusCode).toBe(200)
    expect($('[data-testid="people"] li p').text()).toBe(
      'Test Reader, last signed in 2 January 2026 at 09:30'
    )
    expect($('[data-testid="people"] button').text()).toBe(
      'End Test Reader’s sessions'
    )
    expect($('[data-testid="people"] form input[name="oid"]').val()).toBe(
      reader.oid
    )
    expect(
      $('[data-testid="people"] form input[name="crumb"]').val()
    ).toBeTruthy()
  })

  test('says when no one has signed in with that email', async () => {
    backend.get.mockResolvedValue({ statusCode: 200, payload: [] })
    const $ = load((await find('someone@example.com')).result)

    expect($('[data-testid="no-people"]').text()).toBe(
      'No one has signed in with someone@example.com.'
    )
    expect($('[data-testid="people"]')).toHaveLength(0)
  })

  test('asks again, with 400, for something that is not an email', async () => {
    const response = await find('reader')
    const $ = load(response.result)

    expect(response.statusCode).toBe(400)
    expect($('title').text()).toMatch(/^Error: /)
    expect($('#email').attr('aria-invalid')).toBe('true')
    expect($('#email').attr('aria-describedby')).toBe('email-error')
    expect($('#email-error').text()).toBe(
      'Enter an email address, like name@example.com'
    )
    expect(backend.get).not.toHaveBeenCalled()
  })

  test('shows the error page if the backend cannot search', async () => {
    backend.get.mockResolvedValue({ statusCode: 503, payload: null })

    expect((await find('reader@example.com')).statusCode).toBe(502)
  })

  test('ends the person’s sessions through the backend, with the admin’s token', async () => {
    const { response } = await endReadersSessions()

    expect(backend.post).toHaveBeenCalledWith(
      '/sessions/revocations',
      { oid: reader.oid },
      { userToken: 'made-up-access-token' }
    )
    expect(response.statusCode).toBe(302)
    expect(response.headers.location).toBe(
      '/sessions?email=reader%40example.com'
    )
  })

  test('says, once, that the sessions were ended', async () => {
    const { response, jar } = await endReadersSessions()

    const after = load((await find('reader@example.com', jar)).result)(
      '[data-testid="sessions-ended"]'
    )
    const again = load((await find('reader@example.com', jar)).result)(
      '[data-testid="sessions-ended"]'
    )

    expect(response.statusCode).toBe(302)
    expect(after.attr('role')).toBe('status')
    expect(after.text().trim()).toBe(
      'Sessions ended for reader@example.com. They will be asked to sign in again within a minute.'
    )
    expect(again).toHaveLength(0)
  })

  test('refuses a form without its CSRF token, and ends nothing', async () => {
    const { response } = await endReadersSessions({ crumb: 'made-up' })

    expect(response.statusCode).toBe(403)
    expect(backend.post).not.toHaveBeenCalled()
  })

  test.each([
    ['no object ID', { oid: '' }],
    ['an object ID that is not a GUID', { oid: 'reader' }],
    ['no email', { email: '' }]
  ])('refuses %s with 400, and ends nothing', async (_name, changes) => {
    const { response } = await endReadersSessions(changes)

    expect(response.statusCode).toBe(400)
    expect(backend.post).not.toHaveBeenCalled()
  })

  test.each([
    ['answers 404 if the person has never signed in', 404, 404],
    ['shows the error page if the backend fails', 503, 502],
    ['shows the error page if the backend refuses the admin', 403, 502]
  ])('%s', async (_name, backendStatus, statusCode) => {
    backend.post.mockResolvedValue({ statusCode: backendStatus, payload: null })

    const { response } = await endReadersSessions()

    expect(response.statusCode).toBe(statusCode)
  })

  test.each([
    ['GET', '/sessions'],
    ['POST', '/sessions']
  ])(
    '%s %s sends someone without a session to sign in',
    async (method, url) => {
      const response = await server.inject({ method, url })

      expect([302, 401, 403]).toContain(response.statusCode)
      expect(backend.get).not.toHaveBeenCalled()
      expect(backend.post).not.toHaveBeenCalled()
    }
  )

  test('works without JavaScript and has no inline code', async () => {
    const $ = load((await find('reader@example.com')).result)

    expect($('script:not([src])')).toHaveLength(0)
    expect($('[style]')).toHaveLength(0)
    expect($('form[method="get"][action="/sessions"]')).toHaveLength(1)
    expect($('form[method="post"][action="/sessions"]')).toHaveLength(1)
  })
})
