import { createServer } from '#/server/server.js'
import { config } from '#/config/config.js'
import { getBackendClient } from '#/server/common/helpers/backend-client.js'

const backend = { get: vi.fn() }

vi.mock('#/server/common/helpers/backend-client.js', () => ({
  getBackendClient: vi.fn()
}))

describe('#sessionRevocation', () => {
  let server
  const oid = '00000000-0000-4000-8000-000000000001'

  beforeAll(async () => {
    server = await createServer()
    await server.initialize()
  })

  afterAll(async () => {
    await server.stop({ timeout: 0 })
  })

  beforeEach(async () => {
    getBackendClient.mockReturnValue(backend)
    await server.methods.sessionRevokedAt.cache.drop(oid)
  })

  const revokedAt = () => server.methods.sessionRevokedAt(oid)

  test('answers when the person’s sessions were last ended', async () => {
    backend.get.mockResolvedValue({
      statusCode: 200,
      payload: { revokedAt: '2026-01-02T09:00:00.000Z' }
    })

    expect(await revokedAt()).toBe(Date.parse('2026-01-02T09:00:00.000Z'))
    expect(backend.get).toHaveBeenCalledWith(`/sessions/revocations/${oid}`)
  })

  test('answers 0 when they never were', async () => {
    backend.get.mockResolvedValue({ statusCode: 404, payload: null })

    expect(await revokedAt()).toBe(0)
  })

  test('keeps the answer, so the backend is asked at most once in that time', async () => {
    backend.get.mockResolvedValue({ statusCode: 404, payload: null })

    await revokedAt()
    await revokedAt()

    expect(backend.get).toHaveBeenCalledTimes(1)
  })

  test('keeps the answer for the revocation cache time, in the session cache', () => {
    expect(config.get('auth.revocationCacheMs')).toBe(60_000)
    expect(server.methods.sessionRevokedAt.cache).toBeDefined()
  })

  test('fails, and keeps nothing, when the backend cannot answer', async () => {
    backend.get.mockResolvedValueOnce({ statusCode: 503, payload: null })
    backend.get.mockResolvedValueOnce({ statusCode: 404, payload: null })

    await expect(revokedAt()).rejects.toThrow(
      'The backend could not say whether sessions were ended: 503'
    )
    expect(await revokedAt()).toBe(0)
  })

  test('escapes the object ID in the path', async () => {
    backend.get.mockResolvedValue({ statusCode: 404, payload: null })

    await server.methods.sessionRevokedAt('a/../b')

    expect(backend.get).toHaveBeenCalledWith('/sessions/revocations/a%2F..%2Fb')
  })
})
