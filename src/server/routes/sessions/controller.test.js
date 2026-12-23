import { load } from 'cheerio'

import { createServer } from '#/server/server.js'
import { getBackendClient } from '#/server/common/helpers/backend-client.js'
import { signedIn } from '#/test-helpers/auth.js'

const backend = { post: vi.fn() }

vi.mock('#/server/common/helpers/backend-client.js', () => ({
  getBackendClient: vi.fn()
}))

const reader = {
  oid: '00000000-0000-4000-8000-000000000001',
  name: 'Test Reader',
  email: 'reader@example.com',
  lastSignInAt: '2026-01-02T09:30:00.000Z'
}

const searched = () =>
  backend.post.mock.calls.filter(([path]) => path === '/people/search')
const revoked = () =>
  backend.post.mock.calls.filter(([path]) => path === '/sessions/revocations')

describe('#sessions routes', () => {
  let server
  let answers

  beforeAll(async () => {
    server = await createServer()
    await server.initialize()
  })

  afterAll(async () => {
    await server.stop({ timeout: 0 })
  })

  beforeEach(() => {
    answers = {
      '/people/search': { statusCode: 200, payload: [reader] },
      '/sessions/revocations': { statusCode: 204, payload: null }
    }
    getBackendClient.mockReturnValue(backend)
    backend.post.mockReset()
    backend.post.mockImplementation(async (path) => answers[path])
  })

  const cookiesFrom = (response, jar) => {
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

  const open = async (jar = {}) => {
    const response = await server.inject({
      url: '/sessions',
      auth: signedIn(),
      headers: { cookie: cookieHeader(jar) }
    })
    cookiesFrom(response, jar)
    return response
  }

  /**
   * Opens the page and sends the search form, as a browser would: the form's own CSRF token,
   * with the cookies the page set.
   */
  async function search(email, jar = {}, changes = {}) {
    const form = load((await open(jar)).result)(
      'form[action="/sessions/search"]'
    )
    const crumb = form.find('input[name="crumb"]').val()
    const response = await server.inject({
      method: 'POST',
      url: '/sessions/search',
      auth: signedIn(),
      headers: { cookie: cookieHeader(jar) },
      payload: { crumb, email, ...changes }
    })
    cookiesFrom(response, jar)
    return response
  }

  // Searches, then follows the redirect to the list
  async function find(email, jar = {}) {
    await search(email, jar)
    return open(jar)
  }

  /**
   * Finds the reader and presses their button, as a browser would.
   */
  async function endReadersSessions(changes = {}) {
    const jar = {}
    const $ = load((await find('reader@example.com', jar)).result)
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
    const response = await open()
    const $ = load(response.result)
    const form = $('form[method="post"][action="/sessions/search"]')

    expect(response.statusCode).toBe(200)
    expect($('h1').text().trim()).toBe('End a person’s sessions')
    expect(form.find('input#email[name="email"]')).toHaveLength(1)
    expect(form.find('input[name="crumb"]').val()).toBeTruthy()
    expect($('label[for="email"]').text()).toBe('Email address')
    expect(backend.post).not.toHaveBeenCalled()
  })

  test('takes the search as a post, and goes back to the page with no email in its address', async () => {
    const response = await search('reader@example.com')

    expect(response.statusCode).toBe(302)
    expect(response.headers.location).toBe('/sessions')
  })

  test('finds people by email, with the admin’s own token', async () => {
    const response = await find(' Reader@Example.com ')
    const $ = load(response.result)

    expect(searched()).toEqual([
      [
        '/people/search',
        { email: 'Reader@Example.com' },
        { userToken: 'made-up-access-token' }
      ]
    ])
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

  test('shows the results once: opening the page again shows only the form', async () => {
    const jar = {}
    await find('reader@example.com', jar)
    const $ = load((await open(jar)).result)

    expect($('[data-testid="people"]')).toHaveLength(0)
    expect(searched()).toHaveLength(1)
  })

  test('says when no one has signed in with that email', async () => {
    answers['/people/search'] = { statusCode: 200, payload: [] }
    const $ = load((await find('someone@example.com')).result)

    expect($('[data-testid="no-people"]').text()).toBe(
      'No one has signed in with someone@example.com.'
    )
    expect($('[data-testid="people"]')).toHaveLength(0)
  })

  test.each([
    ['something that is not an email', 'reader'],
    ['no email', undefined]
  ])('asks again, with 400, for %s', async (_name, email) => {
    const response = await search(email)
    const $ = load(response.result)

    expect(response.statusCode).toBe(400)
    expect($('title').text()).toMatch(/^Error: /)
    expect($('#email').attr('aria-invalid')).toBe('true')
    expect($('#email').attr('aria-describedby')).toBe('email-error')
    expect($('#email-error').text().trim()).toBe(
      'Error: Enter an email address, like name@example.com'
    )
    expect($('[data-testid="error-summary"] a').attr('href')).toBe('#email')
    expect(backend.post).not.toHaveBeenCalled()
  })

  test('refuses a search without its CSRF token, and searches nothing', async () => {
    const response = await search('reader@example.com', {}, { crumb: 'x' })

    expect(response.statusCode).toBe(403)
    expect(backend.post).not.toHaveBeenCalled()
  })

  test('shows the error page if the backend cannot search', async () => {
    answers['/people/search'] = { statusCode: 503, payload: null }

    expect((await find('reader@example.com')).statusCode).toBe(502)
  })

  test('ends the person’s sessions through the backend, with the admin’s token', async () => {
    const { response } = await endReadersSessions()

    expect(revoked()).toEqual([
      [
        '/sessions/revocations',
        { oid: reader.oid },
        { userToken: 'made-up-access-token' }
      ]
    ])
    expect(response.statusCode).toBe(302)
    expect(response.headers.location).toBe('/sessions')
  })

  test('says, once, that the sessions were ended, and lists the people found again', async () => {
    const { response, jar } = await endReadersSessions()

    const after = load((await open(jar)).result)
    const again = load((await open(jar)).result)

    expect(response.statusCode).toBe(302)
    expect(after('[data-testid="sessions-ended"]').attr('role')).toBe('status')
    expect(after('[data-testid="sessions-ended"]').text().trim()).toBe(
      'Sessions ended for reader@example.com. They will be asked to sign in again within a minute.'
    )
    expect(after('[data-testid="people"]')).toHaveLength(1)
    expect(again('[data-testid="sessions-ended"]')).toHaveLength(0)
  })

  test('refuses a form without its CSRF token, and ends nothing', async () => {
    const { response } = await endReadersSessions({ crumb: 'made-up' })

    expect(response.statusCode).toBe(403)
    expect(revoked()).toHaveLength(0)
  })

  test.each([
    ['no object ID', { oid: '' }],
    ['an object ID that is not a GUID', { oid: 'reader' }],
    ['no email', { email: '' }]
  ])('refuses %s with 400, and ends nothing', async (_name, changes) => {
    const { response } = await endReadersSessions(changes)

    expect(response.statusCode).toBe(400)
    expect(revoked()).toHaveLength(0)
  })

  test.each([
    ['answers 404 if the person has never signed in', 404, 404],
    ['shows the error page if the backend fails', 503, 502],
    ['shows the error page if the backend refuses the admin', 403, 502]
  ])('%s', async (_name, backendStatus, statusCode) => {
    answers['/sessions/revocations'] = {
      statusCode: backendStatus,
      payload: null
    }

    const { response } = await endReadersSessions()

    expect(response.statusCode).toBe(statusCode)
  })

  test.each([
    ['GET', '/sessions'],
    ['POST', '/sessions/search'],
    ['POST', '/sessions']
  ])(
    '%s %s sends someone without a session to sign in',
    async (method, url) => {
      const response = await server.inject({ method, url })

      expect([302, 401, 403]).toContain(response.statusCode)
      expect(backend.post).not.toHaveBeenCalled()
    }
  )

  test('works without JavaScript and has no inline code', async () => {
    const $ = load((await find('reader@example.com')).result)

    expect($('script:not([src])')).toHaveLength(0)
    expect($('[style]')).toHaveLength(0)
    expect($('form[method="post"][action="/sessions/search"]')).toHaveLength(1)
    expect($('form[method="post"][action="/sessions"]')).toHaveLength(1)
    expect($('form[method="get"]')).toHaveLength(0)
  })
})
