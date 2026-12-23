import { load } from 'cheerio'

import { createServer } from '#/server/server.js'
import { getBackendClient } from '#/server/common/helpers/backend-client.js'
import { signedIn } from '#/test-helpers/auth.js'

const backend = { get: vi.fn(), post: vi.fn() }

vi.mock('#/server/common/helpers/backend-client.js', () => ({
  getBackendClient: vi.fn()
}))

const importId = 'b18ceadb-afb1-4955-a70b-256bf94444d5'
const otherId = '7a1d3c5e-2f4b-4c8d-9e6f-0a1b2c3d4e5f'
const uploadUrl = `http://localhost:7337/upload-and-scan/${importId}`
const startedAt = '2026-03-02T11:00:00.000Z'
const userToken = { userToken: 'made-up-access-token' }

describe('#content import pages', () => {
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
      'POST /content/imports': {
        statusCode: 201,
        payload: { importId, uploadUrl, maxFileSize: 100 * 1000 * 1000 }
      },
      'GET /content/imports': { statusCode: 200, payload: [] },
      [`GET /content/imports/${importId}`]: {
        statusCode: 200,
        payload: { id: importId, status: 'waiting-for-scan', startedAt }
      },
      [`POST /content/imports/${importId}/start`]: {
        statusCode: 202,
        payload: null
      }
    }
    getBackendClient.mockReturnValue(backend)
    backend.get.mockReset()
    backend.post.mockReset()
    backend.get.mockImplementation(async (path) => answers[`GET ${path}`])
    backend.post.mockImplementation(async (path) => answers[`POST ${path}`])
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

  async function get(url, jar = {}) {
    const response = await server.inject({
      url,
      auth: signedIn(),
      headers: { cookie: cookieHeader(jar) }
    })
    cookiesFrom(response, jar)
    return response
  }

  const setImport = (fields) => {
    answers[`GET /content/imports/${importId}`].payload = {
      id: importId,
      startedAt,
      ...fields
    }
  }

  describe('GET /content/import', () => {
    test('asks the backend for an upload, and shows a form posting the file to the uploader', async () => {
      const response = await get('/content/import')
      const $ = load(response.result)
      const form = $('[data-testid="upload-form"]')

      expect(response.statusCode).toBe(200)
      expect(backend.post).toHaveBeenCalledWith(
        '/content/imports',
        {},
        userToken
      )
      expect(form.attr('method')).toBe('post')
      expect(form.attr('action')).toBe(uploadUrl)
      expect(form.attr('enctype')).toBe('multipart/form-data')
      expect(form.find('input[type="file"]#file').attr('name')).toBe('file')
      expect($('label[for="file"]').text()).toBe('Content package')
      expect($('#file-hint').text()).toBe('A zip file, up to 100 MB')
      expect($('[data-testid="import-steps"] li')).toHaveLength(4)
    })

    test('sends no CSRF token to the uploader', async () => {
      const $ = load((await get('/content/import')).result)

      expect($('[data-testid="upload-form"] input[name="crumb"]')).toHaveLength(
        0
      )
    })

    test('shows the same upload again on a reload while it waits for its file', async () => {
      const jar = {}
      await get('/content/import', jar)
      backend.post.mockClear()

      const $ = load((await get('/content/import', jar)).result)

      expect(backend.post).not.toHaveBeenCalled()
      expect(backend.get).toHaveBeenCalledWith(
        `/content/imports/${importId}`,
        userToken
      )
      expect($('[data-testid="upload-form"]').attr('action')).toBe(uploadUrl)
    })

    test('asks for a new upload once the kept one has moved on', async () => {
      const jar = {}
      await get('/content/import', jar)
      setImport({ status: 'failed' })
      backend.post.mockClear()

      await get('/content/import', jar)

      expect(backend.post).toHaveBeenCalledWith(
        '/content/imports',
        {},
        userToken
      )
    })

    test('says so, linking to it, when another import is open', async () => {
      answers['POST /content/imports'] = { statusCode: 409, payload: null }
      answers['GET /content/imports'].payload = [
        { id: otherId, status: 'ready', startedAt, fileName: 'package.zip' },
        { id: importId, status: 'complete', startedAt }
      ]

      const response = await get('/content/import')
      const $ = load(response.result)

      expect(response.statusCode).toBe(409)
      expect($('h1').text().trim()).toBe('Another import is open')
      expect($('[data-testid="open-import"] a').attr('href')).toBe(
        `/content/imports/${otherId}`
      )
      expect($('[data-testid="upload-form"]')).toHaveLength(0)
    })

    test('answers 502 when the backend cannot start an upload', async () => {
      answers['POST /content/imports'] = { statusCode: 502, payload: null }

      expect((await get('/content/import')).statusCode).toBe(502)
    })
  })

  describe('GET /content/import/uploaded', () => {
    test('sends the admin on to their import’s page', async () => {
      const jar = {}
      await get('/content/import', jar)

      const response = await get('/content/import/uploaded', jar)

      expect(response.statusCode).toBe(302)
      expect(response.headers.location).toBe(`/content/imports/${importId}`)
    })

    test('sends the admin to the content page without an upload in their session', async () => {
      const response = await get('/content/import/uploaded')

      expect(response.statusCode).toBe(302)
      expect(response.headers.location).toBe('/content')
    })
  })

  describe('GET /content/imports/{importId}', () => {
    const open = async () => {
      const response = await get(`/content/imports/${importId}`)
      return { response, $: load(response.result) }
    }

    test('asks the backend with the admin’s own token', async () => {
      await open()

      expect(backend.get).toHaveBeenCalledWith(
        `/content/imports/${importId}`,
        userToken
      )
    })

    test.each([
      ['waiting-for-scan', 'Waiting for the virus scan'],
      ['checking', 'Checking'],
      ['loading', 'Loading']
    ])('while %s, says so and offers to check again', async (status, words) => {
      setImport({ status })

      const { response, $ } = await open()

      expect(response.statusCode).toBe(200)
      expect($('[data-testid="import-outcome"]').text()).toBe(words)
      expect($('[data-testid="check-again"]').attr('href')).toBe(
        `/content/imports/${importId}`
      )
      expect($('[data-testid="start-form"]')).toHaveLength(0)
    })

    test('when ready, offers a start button with the CSRF token', async () => {
      setImport({ status: 'ready', fileName: 'package.zip' })

      const { $ } = await open()
      const form = $('[data-testid="start-form"]')

      expect(form.attr('method')).toBe('post')
      expect(form.attr('action')).toBe(`/content/imports/${importId}/start`)
      expect(form.find('input[name="crumb"]').val()).toBeTruthy()
      expect(form.find('button').text()).toBe('Start import')
      expect($('[data-testid="check-again"]')).toHaveLength(0)
    })

    test('when done, shows the summary and the media not loaded', async () => {
      setImport({
        status: 'complete',
        versionId: 'v2',
        summary: {
          items: { page: 3, oldAddress: 1 },
          media: 2,
          unusedMedia: ['media/unused.svg']
        }
      })

      const { $ } = await open()

      expect($('[data-testid="import-outcome"]').text()).toBe('Loaded')
      expect(
        $('[data-testid="import-summary"] li')
          .map((_i, li) => $(li).text())
          .get()
      ).toEqual(['page: 3', 'oldAddress: 1', '2 media files'])
      expect($('[data-testid="unused-media"] li').text()).toBe(
        'media/unused.svg'
      )
      expect($('[data-testid="check-again"]')).toHaveLength(0)
    })

    test('after card writing is switched on, lists the package’s cards left out', async () => {
      setImport({
        status: 'complete',
        versionId: 'v2',
        summary: { items: { experiment: 3 }, media: 0, unusedMedia: [] },
        leftOut: ['made-up-new-card']
      })

      const { $ } = await open()

      expect($('[data-testid="left-out"] li').text()).toBe('made-up-new-card')
    })

    test('after the switch, says when no card was left out; before it, says nothing', async () => {
      setImport({
        status: 'complete',
        versionId: 'v2',
        summary: { items: { experiment: 3 }, media: 0, unusedMedia: [] },
        leftOut: []
      })
      expect((await open()).$('[data-testid="none-left-out"]')).toHaveLength(1)

      setImport({
        status: 'complete',
        versionId: 'v2',
        summary: { items: { experiment: 3 }, media: 0, unusedMedia: [] }
      })
      const { $ } = await open()
      expect($('[data-testid="none-left-out"]')).toHaveLength(0)
      expect($('[data-testid="left-out"]')).toHaveLength(0)
    })

    test('when unchanged, says nothing was loaded', async () => {
      setImport({
        status: 'complete',
        unchanged: true,
        summary: { items: { page: 3 }, media: 0, unusedMedia: [] }
      })

      const { $ } = await open()

      expect($('[data-testid="import-outcome"]').text()).toBe(
        'No change: the package matched the active version'
      )
      expect($('[data-testid="unused-media"]')).toHaveLength(0)
    })

    test('when failed, lists every error, and says how many more there are', async () => {
      setImport({
        status: 'failed',
        errors: [
          {
            code: 'MEDIA_MISSING',
            where: 'page home',
            message: 'Made-up problem one'
          },
          { code: 'FILE_VIRUS', message: 'Made-up problem two' }
        ],
        errorCount: 5
      })

      const { $ } = await open()

      expect($('[data-testid="import-outcome"]').text()).toBe(
        'Failed: 5 problems'
      )
      expect(
        $('[data-testid="import-errors"] li')
          .map((_i, li) => $(li).text())
          .get()
      ).toEqual([
        'page home: Made-up problem one (MEDIA_MISSING)',
        'Made-up problem two (FILE_VIRUS)'
      ])
      expect($('[data-testid="more-errors"]').text()).toContain(
        'And 3 more problems'
      )
    })

    test('answers 404 for an unknown import, and for an address that is not an import ID', async () => {
      answers[`GET /content/imports/${importId}`] = {
        statusCode: 404,
        payload: null
      }

      expect((await open()).response.statusCode).toBe(404)
      expect((await get('/content/imports/not-an-id')).statusCode).toBe(404)
    })

    test('answers 502 when the backend fails', async () => {
      answers[`GET /content/imports/${importId}`] = {
        statusCode: 500,
        payload: null
      }

      expect((await open()).response.statusCode).toBe(502)
    })
  })

  describe('POST /content/imports/{importId}/start', () => {
    /**
     * Opens the ready import's page and presses its button, as a browser would.
     */
    async function start(changes = {}) {
      setImport({ status: 'ready', fileName: 'package.zip' })
      const jar = {}
      const $ = load((await get(`/content/imports/${importId}`, jar)).result)
      const crumb = $('[data-testid="start-form"] input[name="crumb"]').val()
      const response = await server.inject({
        method: 'POST',
        url: `/content/imports/${importId}/start`,
        auth: signedIn(),
        headers: { cookie: cookieHeader(jar) },
        payload: { crumb, ...changes }
      })
      cookiesFrom(response, jar)
      return { response, jar }
    }

    test('starts the import through the backend, then goes back to its page', async () => {
      const { response } = await start()

      expect(backend.post).toHaveBeenCalledWith(
        `/content/imports/${importId}/start`,
        {},
        userToken
      )
      expect(response.statusCode).toBe(302)
      expect(response.headers.location).toBe(`/content/imports/${importId}`)
    })

    test('says so on the import’s page when the backend refuses to start it', async () => {
      answers[`POST /content/imports/${importId}/start`] = {
        statusCode: 409,
        payload: null
      }
      const { response, jar } = await start()
      setImport({ status: 'checking' })

      const $ = load((await get(response.headers.location, jar)).result)

      expect($('[data-testid="not-started"]')).toHaveLength(1)
    })

    test('refuses a post without the CSRF token', async () => {
      const { response } = await start({ crumb: 'not-the-token' })

      expect(response.statusCode).toBe(403)
      expect(backend.post).not.toHaveBeenCalled()
    })

    test('answers 502 when the backend fails', async () => {
      answers[`POST /content/imports/${importId}/start`] = {
        statusCode: 500,
        payload: null
      }

      expect((await start()).response.statusCode).toBe(502)
    })
  })
})
