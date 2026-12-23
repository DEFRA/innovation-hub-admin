import Hapi from '@hapi/hapi'
import { MockProvider, WebIdentityTokenProvider } from '@defra/hapi-auth-oidc'
import { getTraceId } from '@defra/hapi-tracing'

import {
  createBackendClient,
  createServiceTokenProvider,
  getBackendClient
} from './backend-client.js'

vi.mock('@defra/hapi-tracing', () => ({ getTraceId: vi.fn() }))

const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() }

describe('#createServiceTokenProvider', () => {
  test('uses web identity tokens for the backend audience', () => {
    const provider = createServiceTokenProvider({
      audience: 'innovation-hub-backend',
      developmentToken: null,
      cdpEnvironment: 'dev'
    })

    expect(provider).toBeInstanceOf(WebIdentityTokenProvider)
    expect(provider.audience).toEqual(['innovation-hub-backend'])
  })

  test('uses the development token locally', async () => {
    const provider = createServiceTokenProvider({
      audience: 'innovation-hub-backend',
      developmentToken: 'made-up-development-token',
      cdpEnvironment: 'local'
    })

    expect(provider).toBeInstanceOf(MockProvider)
    expect(await provider.getCredentials(logger)).toBe(
      'made-up-development-token'
    )
  })

  test.each(['dev', 'test', 'prod'])(
    'refuses the development token in %s',
    (cdpEnvironment) => {
      expect(() =>
        createServiceTokenProvider({
          audience: 'innovation-hub-backend',
          developmentToken: 'made-up-development-token',
          cdpEnvironment
        })
      ).toThrow('BACKEND_DEVELOPMENT_TOKEN is for local development only')
    }
  )
})

describe('#createBackendClient', () => {
  let backend
  let received
  let client
  const tokenProvider = { getCredentials: vi.fn() }

  beforeAll(async () => {
    backend = Hapi.server({ host: 'localhost', port: 0 })
    backend.route([
      {
        method: 'GET',
        path: '/content/active',
        handler(request) {
          received = request
          return { id: 'made-up-version' }
        }
      },
      {
        method: 'GET',
        path: '/playcards/illustrations/made-up.svg',
        handler: (_request, h) =>
          h
            .response('<svg xmlns="http://www.w3.org/2000/svg"/>')
            .type('image/svg+xml')
      },
      {
        method: 'GET',
        path: '/content/missing',
        handler: (_request, h) => h.response({ message: 'Not found' }).code(404)
      },
      {
        method: 'POST',
        path: '/people/sign-ins',
        handler(request, h) {
          received = request
          return h.response().code(204)
        }
      },
      {
        method: 'DELETE',
        path: '/playcards/made-up-card',
        handler(request, h) {
          received = request
          return h.response().code(204)
        }
      },
      {
        method: 'PUT',
        path: '/content/state',
        handler(request, h) {
          received = request
          return h.response().code(204)
        }
      }
    ])
    await backend.start()
  })

  afterAll(async () => {
    await backend.stop({ timeout: 0 })
  })

  beforeEach(() => {
    received = null
    tokenProvider.getCredentials.mockResolvedValue('made-up-service-token')
    getTraceId.mockReturnValue(null)
    client = createBackendClient({
      baseUrl: backend.info.uri,
      tokenProvider,
      timeoutMs: 5000,
      tracingHeader: 'x-cdp-request-id',
      logger
    })
  })

  test('sends the service token and returns the response', async () => {
    const response = await client.get('/content/active')

    expect(response).toEqual({
      statusCode: 200,
      payload: { id: 'made-up-version' }
    })
    expect(received.headers.authorization).toBe('Bearer made-up-service-token')
    expect(tokenProvider.getCredentials).toHaveBeenCalledWith(logger)
  })

  test('sends no user token when there is no signed-in person', async () => {
    await client.get('/content/active')

    expect(received.headers).not.toHaveProperty('x-user-token')
  })

  test("sends the person's access token as X-User-Token", async () => {
    await client.get('/content/active', { userToken: 'made-up-access-token' })

    expect(received.headers['x-user-token']).toBe('Bearer made-up-access-token')
  })

  test('sends a JSON payload', async () => {
    const response = await client.post(
      '/people/sign-ins',
      { service: 'admin' },
      { userToken: 'made-up-access-token' }
    )

    expect(response).toEqual({ statusCode: 204, payload: null })
    expect(received.payload).toEqual({ service: 'admin' })
    expect(received.headers['x-user-token']).toBe('Bearer made-up-access-token')
  })

  test('sends a PUT with its JSON payload', async () => {
    const response = await client.put(
      '/content/state',
      { versionId: 'made-up-version' },
      { userToken: 'made-up-access-token' }
    )

    expect(response).toEqual({ statusCode: 204, payload: null })
    expect(received.method).toBe('put')
    expect(received.payload).toEqual({ versionId: 'made-up-version' })
  })

  test('sends a DELETE', async () => {
    const response = await client.delete('/playcards/made-up-card?revision=2', {
      userToken: 'made-up-access-token'
    })

    expect(response).toEqual({ statusCode: 204, payload: null })
    expect(received.method).toBe('delete')
    expect(received.query).toEqual({ revision: '2' })
  })

  test('gives an answer that is not JSON, such as a drawing, as its text and type', async () => {
    expect(await client.get('/playcards/illustrations/made-up.svg')).toEqual({
      statusCode: 200,
      payload: null,
      text: '<svg xmlns="http://www.w3.org/2000/svg"/>',
      contentType: 'image/svg+xml'
    })
  })

  test('returns error responses to the caller', async () => {
    expect(await client.get('/content/missing')).toEqual({
      statusCode: 404,
      payload: { message: 'Not found' }
    })
  })

  test('passes on the request trace ID', async () => {
    getTraceId.mockReturnValue('made-up-trace-id')

    await client.get('/content/active')

    expect(received.headers['x-cdp-request-id']).toBe('made-up-trace-id')
  })

  test.each(['content/active', '//example.com/content', 'https://example.com'])(
    'refuses %s, which is not a path on the backend',
    async (path) => {
      await expect(client.get(path)).rejects.toThrow(
        'Backend path must start with a single "/"'
      )
      expect(tokenProvider.getCredentials).not.toHaveBeenCalled()
    }
  )

  test('does not call the backend without a service token', async () => {
    tokenProvider.getCredentials.mockResolvedValue(null)

    await expect(client.get('/content/active')).rejects.toThrow(
      'No service token for the backend'
    )
    expect(received).toBeNull()
  })
})

describe('#getBackendClient', () => {
  test('sets up one client from config', () => {
    expect(getBackendClient()).toBe(getBackendClient())
  })
})
