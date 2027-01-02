import { Readable } from 'node:stream'

import { getTraceId } from '@defra/hapi-tracing'
import { MockProvider, WebIdentityTokenProvider } from '@defra/hapi-auth-oidc'

import { config } from '#/config/config.js'
import { createLogger } from './logging/logger.js'

/**
 * Chooses where the service token comes from. In CDP it is an AWS STS web
 * identity token for the backend's audience. Locally, where AWS emulators
 * cannot issue those, it is the shared development token the local backend
 * accepts, which is refused anywhere else.
 */
export function createServiceTokenProvider({
  audience,
  developmentToken,
  cdpEnvironment
}) {
  if (developmentToken) {
    if (cdpEnvironment !== 'local') {
      throw new Error(
        `BACKEND_DEVELOPMENT_TOKEN is for local development only, not ${cdpEnvironment}`
      )
    }

    return new MockProvider({ token: developmentToken })
  }

  // STS takes a list of audiences: a plain string would be silently dropped
  return new WebIdentityTokenProvider({ audience: [audience] })
}

/**
 * Calls the backend API. Every call carries the service token; a call made
 * for a signed-in person also carries their access token, so the backend can
 * check their role.
 */
export function createBackendClient({
  baseUrl,
  tokenProvider,
  timeoutMs,
  tracingHeader,
  logger
}) {
  async function send(
    path,
    { method = 'GET', payload, userToken, signal } = {}
  ) {
    // Only paths on the backend: an absolute URL would send the token elsewhere
    if (!path.startsWith('/') || path.startsWith('//')) {
      throw new Error(`Backend path must start with a single "/": ${path}`)
    }

    const serviceToken = await tokenProvider.getCredentials(logger)

    if (!serviceToken) {
      throw new Error('No service token for the backend')
    }

    const headers = {
      accept: 'application/json',
      authorization: `Bearer ${serviceToken}`
    }

    if (userToken) {
      headers['x-user-token'] = `Bearer ${userToken}`
    }

    const traceId = getTraceId()

    if (traceId) {
      headers[tracingHeader] = traceId
    }

    let body

    if (payload !== undefined) {
      headers['content-type'] = 'application/json'
      body = JSON.stringify(payload)
    }

    return fetch(new URL(path, baseUrl), { method, headers, body, signal })
  }

  async function request(path, options) {
    const response = await send(path, {
      ...options,
      signal: AbortSignal.timeout(timeoutMs)
    })

    const contentType = response.headers.get('content-type')
    const isJson = contentType?.startsWith('application/json')
    const text = await response.text()

    // Anything else, such as a drawing, comes as its text with its type
    return {
      statusCode: response.status,
      payload: isJson && text ? JSON.parse(text) : null,
      ...(!isJson && text && { text, contentType })
    }
  }

  /**
   * Gets a file as a stream, such as an image or the copy of the pack. The time limit is for the
   * answer to start, as a large file takes longer than that to send.
   */
  async function stream(path, options) {
    const starting = new AbortController()
    const timer = setTimeout(() => starting.abort(), timeoutMs)
    try {
      const response = await send(path, { ...options, signal: starting.signal })
      return {
        statusCode: response.status,
        contentType: response.headers.get('content-type'),
        disposition: response.headers.get('content-disposition'),
        body: response.body && Readable.fromWeb(response.body)
      }
    } finally {
      clearTimeout(timer)
    }
  }

  return {
    request,
    stream,
    get: (path, options) => request(path, { ...options, method: 'GET' }),
    post: (path, payload, options) =>
      request(path, { ...options, method: 'POST', payload }),
    put: (path, payload, options) =>
      request(path, { ...options, method: 'PUT', payload }),
    delete: (path, options) => request(path, { ...options, method: 'DELETE' })
  }
}

let backendClient

/**
 * The service's backend client, set up from config on first use.
 */
export function getBackendClient() {
  backendClient ??= createBackendClient({
    baseUrl: config.get('backend.url'),
    tokenProvider: createServiceTokenProvider({
      audience: config.get('backend.audience'),
      developmentToken: config.get('backend.developmentToken'),
      cdpEnvironment: config.get('cdpEnvironment')
    }),
    timeoutMs: config.get('backend.timeoutMs'),
    tracingHeader: config.get('tracing.header'),
    logger: createLogger()
  })

  return backendClient
}
