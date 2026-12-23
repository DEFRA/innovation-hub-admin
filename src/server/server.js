import path from 'path'
import hapi from '@hapi/hapi'
import Scooter from '@hapi/scooter'

import { router } from './plugins/router.js'
import { config } from '#/config/config.js'
import { pulse } from './plugins/pulse.js'
import { catchAll } from './common/helpers/errors.js'
import { nunjucksConfig } from '#/config/nunjucks/nunjucks.js'
import { requestTracing } from './plugins/request-tracing.js'
import { requestLogger } from './plugins/request-logger.js'
import { sessionCache } from './plugins/session-cache.js'
import { getCacheEngine } from './common/helpers/session-cache/cache-engine.js'
import { secureContext } from '@defra/hapi-secure-context'
import { contentSecurityPolicy } from './plugins/content-security-policy.js'
import { metrics } from '@defra/cdp-metrics'
import { csrf } from '#/server/plugins/csrf.js'
import { securityHeaders } from '#/server/plugins/security-headers.js'
import { auth, signInRoles } from '#/server/plugins/auth.js'
import { sessionRevocation } from '#/server/plugins/session-revocation.js'

export async function createServer() {
  const server = hapi.server({
    host: config.get('host'),
    port: config.get('port'),
    routes: {
      validate: {
        options: {
          abortEarly: false
        }
      },
      files: {
        relativeTo: path.resolve(config.get('root'), '.public')
      },
      security: {
        hsts: {
          maxAge: 31536000,
          includeSubDomains: true,
          preload: false
        },
        xss: 'enabled',
        noSniff: true,
        xframe: true
      }
    },
    router: {
      stripTrailingSlash: true
    },
    cache: [
      {
        name: config.get('session.cache.name'),
        engine: getCacheEngine(config.get('session.cache.engine'))
      }
    ],
    state: {
      strictHeader: false
    }
  })
  // hapi runs onPreResponse extensions in the order they are added. The error
  // page replaces the response, so it goes first: the headers added after it
  // then reach error pages too.
  server.ext('onPreResponse', catchAll)

  await server.register([
    requestLogger,
    requestTracing,
    metrics,
    secureContext,
    pulse,
    contentSecurityPolicy,
    securityHeaders,
    sessionCache,
    nunjucksConfig,
    Scooter,
    csrf,
    sessionRevocation,
    // Only admins may use this service
    { plugin: auth, options: { requiredRoles: signInRoles } },
    router // Register all the controllers/routes defined in src/server/router.js
  ])

  return server
}
