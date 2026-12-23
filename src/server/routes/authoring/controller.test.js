import { createServer } from '#/server/server.js'
import { getBackendClient } from '#/server/common/helpers/backend-client.js'
import { roles } from '#/server/plugins/auth.js'
import { signedIn } from '#/test-helpers/auth.js'
import { browse } from '#/test-helpers/browser.js'

vi.mock('#/server/common/helpers/backend-client.js', () => ({
  getBackendClient: vi.fn()
}))

describe('#card writing switch', () => {
  let server
  let backend
  let state

  beforeAll(async () => {
    server = await createServer()
    await server.initialize()
  })

  afterAll(async () => {
    await server.stop({ timeout: 0 })
  })

  beforeEach(() => {
    state = { statusCode: 200, payload: { on: false } }
    backend = {
      get: vi.fn(async () => state),
      post: vi.fn(async () => {
        state = {
          statusCode: 200,
          payload: {
            on: true,
            since: '2026-01-04T10:00:00.000Z',
            by: { oid: 'admin-oid', name: 'Test Admin' }
          }
        }
        return state
      })
    }
    getBackendClient.mockReturnValue(backend)
  })

  const admin = () => browse(server, signedIn([roles.admin]))

  test.each([
    ['an editor', roles.editor],
    ['an author', roles.author]
  ])('refuses %s', async (_who, role) => {
    const page = await browse(server, signedIn([role])).open(
      '/content/authoring'
    )

    expect(page.statusCode).toBe(403)
  })

  test('says what switching on does, and that it cannot be undone', async () => {
    const page = await admin().open('/content/authoring')

    expect(page.statusCode).toBe(200)
    expect(page.$('[data-testid="authoring-off"]')).toHaveLength(1)
    expect(page.$('main').text()).toContain('This cannot be undone.')
    expect(page.$('[data-testid="switch-form"] button').text()).toBe(
      'Switch card writing on'
    )
  })

  test('switches it on, then says since when and by whom', async () => {
    const browser = admin()

    const sent = await browser.send(
      await browser.open('/content/authoring'),
      '[data-testid="switch-form"]'
    )

    expect(sent.response.headers.location).toBe('/content/authoring')
    expect(backend.post).toHaveBeenCalledWith('/content/authoring', undefined, {
      userToken: 'made-up-access-token'
    })
    const page = await browser.open('/content/authoring')
    expect(page.$('[data-testid="authoring-on"]').text()).toBe(
      'Card writing is on. It was switched on 4 January 2026 at 10:00 by Test Admin.'
    )
    expect(page.$('[data-testid="switch-form"]')).toHaveLength(0)
  })

  test('shows the backend’s refusal', async () => {
    backend.post.mockResolvedValue({
      statusCode: 409,
      payload: { message: 'Another change to the content is running' }
    })
    const browser = admin()

    const sent = await browser.send(
      await browser.open('/content/authoring'),
      '[data-testid="switch-form"]'
    )

    expect(sent.statusCode).toBe(409)
    expect(sent.$('title').text()).toMatch(/^Error: /)
    expect(sent.$('[data-testid="error-summary"]').text()).toContain(
      'Another change to the content is running'
    )
  })

  test('answers 502 when the backend cannot say', async () => {
    state = { statusCode: 500 }

    expect((await admin().open('/content/authoring')).statusCode).toBe(502)
  })
})
