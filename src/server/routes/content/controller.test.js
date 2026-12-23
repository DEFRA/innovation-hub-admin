import { load } from 'cheerio'

import { createServer } from '#/server/server.js'
import { getBackendClient } from '#/server/common/helpers/backend-client.js'
import { signedIn } from '#/test-helpers/auth.js'

const backend = { get: vi.fn(), put: vi.fn() }

vi.mock('#/server/common/helpers/backend-client.js', () => ({
  getBackendClient: vi.fn()
}))

// Made-up versions and imports, as the backend gives them
const imported = {
  id: 'v2',
  source: 'import',
  createdAt: '2026-03-01T10:00:00.000Z',
  status: 'complete',
  active: true,
  snapshotCommit: '0182c27',
  counts: { page: 3, oldAddress: 1, media: 2 },
  importId: 'upload-2',
  importedBy: { oid: 'admin-oid', name: 'Made-up Admin' }
}
const fixture = {
  id: 'v1',
  source: 'fixture',
  createdAt: '2026-01-01T09:00:00.000Z',
  status: 'complete',
  active: false,
  counts: { page: 1, media: 1 }
}
const imports = [
  {
    id: 'b18ceadb-afb1-4955-a70b-256bf94444d5',
    status: 'failed',
    startedAt: '2026-03-02T11:00:00.000Z',
    fileName: 'content-package.zip',
    errors: [{ code: 'MEDIA_MISSING', where: 'page home', message: 'x' }],
    errorCount: 3
  },
  {
    id: '7a1d3c5e-2f4b-4c8d-9e6f-0a1b2c3d4e5f',
    status: 'complete',
    startedAt: '2026-03-01T09:55:00.000Z',
    fileName: 'content-package.zip',
    versionId: 'v2'
  },
  {
    id: '1e2d3c4b-5a69-4788-9a1b-2c3d4e5f6a7b',
    status: 'complete',
    unchanged: true,
    startedAt: '2026-02-01T09:00:00.000Z',
    fileName: 'same-again.zip'
  }
]

describe('#content page', () => {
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
      '/content/versions': { statusCode: 200, payload: [imported, fixture] },
      '/content/imports': { statusCode: 200, payload: imports }
    }
    getBackendClient.mockReturnValue(backend)
    backend.get.mockReset()
    backend.get.mockImplementation(async (path) => answers[path])
  })

  const open = (auth = signedIn()) => server.inject({ url: '/content', auth })
  const texts = ($, selector) =>
    $(selector)
      .map((_i, element) => $(element).text().replace(/\s+/g, ' ').trim())
      .get()

  test('lists the versions newest first, the active one marked', async () => {
    const response = await open()
    const $ = load(response.result)

    expect(response.statusCode).toBe(200)
    expect($('h1').text().trim()).toBe('Content')
    expect(texts($, '[data-testid="version"]')).toEqual([
      '1 March 2026 at 10:00 Active Imported by Made-up Admin. 4 items and 2 media files. From today’s site at 0182c27.',
      '1 January 2026 at 09:00 Made-up content, loaded when the service started. 1 item and 1 media file. Make active'
    ])
    expect($('[data-testid="version"][aria-current="true"]')).toHaveLength(1)
    expect($('[data-testid="version"][aria-current="true"]').text()).toContain(
      'Made-up Admin'
    )
  })

  test('lists recent imports with their outcome, each linked to its page', async () => {
    const $ = load((await open()).result)

    expect(texts($, '[data-testid="import"]')).toEqual([
      'content-package.zip, started 2 March 2026 at 11:00: Failed: 3 problems',
      'content-package.zip, started 1 March 2026 at 09:55: Loaded',
      'same-again.zip, started 1 February 2026 at 09:00: No change: the package matched the active version'
    ])
    expect($('[data-testid="import"] a').first().attr('href')).toBe(
      `/content/imports/${imports[0].id}`
    )
  })

  test('asks the backend with the admin’s own token', async () => {
    await open()

    expect(backend.get.mock.calls).toEqual([
      ['/content/versions', { userToken: 'made-up-access-token' }],
      ['/content/imports', { userToken: 'made-up-access-token' }]
    ])
  })

  test('links to import a package', async () => {
    const $ = load((await open()).result)

    expect($('[data-testid="import-link"]').attr('href')).toBe(
      '/content/import'
    )
  })

  test('says so when there is no content and nothing imported yet', async () => {
    answers['/content/versions'].payload = []
    answers['/content/imports'].payload = []

    const $ = load((await open()).result)

    expect($('[data-testid="no-versions"]')).toHaveLength(1)
    expect($('[data-testid="no-imports"]')).toHaveLength(1)
  })

  test('names an importer with no record plainly, and an import not yet uploaded', async () => {
    answers['/content/versions'].payload = [
      { ...imported, importedBy: { oid: 'gone', name: null } }
    ]
    answers['/content/imports'].payload = [
      {
        id: imports[0].id,
        status: 'waiting-for-scan',
        startedAt: imports[0].startedAt
      }
    ]

    const $ = load((await open()).result)

    expect($('[data-testid="version"]').text()).toContain(
      'Imported by someone who has not signed in since'
    )
    expect(texts($, '[data-testid="import"]')).toEqual([
      'A package not yet uploaded, started 2 March 2026 at 11:00: Waiting for the virus scan'
    ])
  })

  test('names a version made by publishing a card', async () => {
    answers['/content/versions'].payload = [
      {
        ...fixture,
        source: 'publish',
        publishedBy: { oid: 'editor-oid', name: 'Made-up Editor' }
      }
    ]

    const $ = load((await open()).result)

    expect($('[data-testid="version"]').text()).toContain(
      'Made by publishing a card, by Made-up Editor'
    )
  })

  test('answers 502 when the backend cannot list them', async () => {
    answers['/content/imports'] = { statusCode: 500, payload: null }

    expect((await open()).statusCode).toBe(502)
  })

  test('offers to make each other version active, with the CSRF token', async () => {
    const $ = load((await open()).result)
    const forms = $('[data-testid="make-active-form"]')

    expect(forms).toHaveLength(1)
    expect(forms.closest('[data-testid="version"]').attr('aria-current')).toBe(
      undefined
    )
    expect(forms.attr('method')).toBe('post')
    expect(forms.attr('action')).toBe('/content/active')
    expect(forms.find('input[name="versionId"]').val()).toBe('v1')
    expect(forms.find('input[name="crumb"]').val()).toBeTruthy()
    const button = forms.find('button')
    expect(button.text()).toBe('Make active')
    expect(
      $(`#${button.attr('aria-describedby')}`)
        .text()
        .trim()
    ).toBe('1 January 2026 at 09:00')
  })

  test('is linked from the admin home', async () => {
    const response = await server.inject({ url: '/', auth: signedIn() })

    expect(load(response.result)('a[href="/content"]').text()).toBe('Content')
  })
})

describe('POST /content/active', () => {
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
    backend.get.mockReset()
    backend.put.mockReset()
    backend.get.mockImplementation(async (path) =>
      path === '/content/versions'
        ? { statusCode: 200, payload: [imported, fixture] }
        : { statusCode: 200, payload: [] }
    )
    backend.put.mockResolvedValue({ statusCode: 204, payload: null })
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

  async function get(url, jar) {
    const response = await server.inject({
      url,
      auth: signedIn(),
      headers: { cookie: cookieHeader(jar) }
    })
    cookiesFrom(response, jar)
    return response
  }

  /** Opens the content page and presses the version's "Make active" button, as a browser would. */
  async function makeActive(changes = {}) {
    const jar = {}
    const $ = load((await get('/content', jar)).result)
    const form = $('[data-testid="make-active-form"]')
    const response = await server.inject({
      method: 'POST',
      url: '/content/active',
      auth: signedIn(),
      headers: { cookie: cookieHeader(jar) },
      payload: {
        crumb: form.find('input[name="crumb"]').val(),
        versionId: form.find('input[name="versionId"]').val(),
        ...changes
      }
    })
    cookiesFrom(response, jar)
    return { response, jar }
  }

  test('makes the version active through the backend, then confirms it on the content page', async () => {
    const { response, jar } = await makeActive()

    expect(backend.put).toHaveBeenCalledExactlyOnceWith(
      '/content/state',
      { versionId: 'v1' },
      { userToken: 'made-up-access-token' }
    )
    expect(response.statusCode).toBe(302)
    expect(response.headers.location).toBe('/content')

    const $ = load((await get('/content', jar)).result)
    expect($('[data-testid="made-active"]').attr('role')).toBe('status')
    expect($('[data-testid="not-made-active"]')).toHaveLength(0)

    // Said once only
    const again = load((await get('/content', jar)).result)
    expect(again('[data-testid="made-active"]')).toHaveLength(0)
  })

  test.each([404, 409])(
    'says so on the content page when the backend answers %i',
    async (statusCode) => {
      backend.put.mockResolvedValue({ statusCode, payload: null })
      const { response, jar } = await makeActive()

      expect(response.headers.location).toBe('/content')
      const $ = load((await get('/content', jar)).result)
      expect($('[data-testid="not-made-active"]').attr('role')).toBe('alert')
      expect($('[data-testid="made-active"]')).toHaveLength(0)
    }
  )

  test('refuses a post without the CSRF token', async () => {
    const { response } = await makeActive({ crumb: 'not-the-token' })

    expect(response.statusCode).toBe(403)
    expect(backend.put).not.toHaveBeenCalled()
  })

  test('refuses a post with no version', async () => {
    const { response } = await makeActive({ versionId: '' })

    expect(response.statusCode).toBe(400)
    expect(backend.put).not.toHaveBeenCalled()
  })

  test('answers 502 when the backend fails', async () => {
    backend.put.mockResolvedValue({ statusCode: 500, payload: null })

    expect((await makeActive()).response.statusCode).toBe(502)
  })
})
