import Boom from '@hapi/boom'

import { config } from '#/config/config.js'
import { getBackendClient } from '#/server/common/helpers/backend-client.js'

/**
 * When an admin last ended a person's sessions, in milliseconds since 1970, or 0 if never
 * (research R6). The admin service records revocations in the backend; this service asks the
 * backend, and keeps the answer in its session cache (Redis in CDP) so it asks at most once a
 * minute per person. A failure is not cached, and fails the request rather than letting the
 * person in.
 */
async function fetchRevokedAt(oid) {
  const { statusCode, payload } = await getBackendClient().get(
    `/sessions/revocations/${encodeURIComponent(oid)}`
  )

  if (statusCode === 404) {
    return 0
  }

  if (statusCode !== 200) {
    throw Boom.badGateway(
      `The backend could not say whether sessions were ended: ${statusCode}`
    )
  }

  return Date.parse(payload.revokedAt)
}

export const sessionRevocation = {
  plugin: {
    name: 'session-revocation',
    register(server) {
      server.method('sessionRevokedAt', fetchRevokedAt, {
        cache: {
          cache: config.get('session.cache.name'),
          segment: 'session-revocations',
          expiresIn: config.get('auth.revocationCacheMs'),
          generateTimeout: config.get('backend.timeoutMs')
        }
      })
    }
  }
}
