import Boom from '@hapi/boom'
import {
  hapiAuthOidcPlugin,
  MockProvider,
  WebIdentityTokenProvider
} from '@defra/hapi-auth-oidc'

import { config } from '#/config/config.js'

export const sessionStrategy = 'session'

// Holds the sign-in library's state while the person is at the sign-in provider
export const signInStateCookie = 'sign-in-state'

export const roles = {
  reader: 'Innovation.Reader',
  admin: 'Innovation.Admin',
  // Writes playcards, and changes their own
  author: 'Innovation.Author',
  // Reviews, places and publishes playcards
  editor: 'Innovation.Editor'
}

// The roles that may sign in to this service. Each route states which of them it allows, as a
// hapi scope: the person's roles are their credentials' scope.
export const signInRoles = [roles.admin, roles.editor, roles.author]

/** A route's options, allowing only people holding one of `allowed` roles. */
export function onlyFor(allowed, options = {}) {
  return { ...options, auth: { access: { scope: allowed } } }
}

// The yar key holding the signed-in person: data-model.md "Session"
const sessionKey = 'signedIn'

/**
 * Proves this service to the sign-in provider. In CDP it is an AWS web identity token, which
 * Entra accepts through a federated credential, so there is no client secret. Locally the stub
 * parses the assertion as a signed JWT but does not check the signature, so a made-up one
 * naming the client is enough (research R3).
 */
export function createClientAssertionProvider({
  cdpEnvironment,
  clientId,
  issuer,
  federatedTokenAudience
}) {
  if (cdpEnvironment === 'local') {
    return new MockProvider({ token: localClientAssertion(clientId, issuer) })
  }

  return new WebIdentityTokenProvider({ audience: [federatedTokenAudience] })
}

function localClientAssertion(clientId, issuer) {
  const part = (value) =>
    Buffer.from(JSON.stringify(value)).toString('base64url')
  const farFuture = Math.floor(Date.UTC(2100, 0, 1) / 1000)

  return [
    part({ alg: 'RS256', typ: 'JWT' }),
    part({
      iss: clientId,
      sub: clientId,
      aud: issuer,
      exp: farFuture,
      jti: 'local'
    }),
    Buffer.from('not-signed').toString('base64url')
  ].join('.')
}

/**
 * Starts the person's session after a successful sign-in. Only the session ID goes in the
 * cookie; the rest stays in the server-side session store.
 */
export function startSession(
  request,
  { claims, accessToken, refreshToken, expiresIn },
  now = Date.now()
) {
  request.yar.reset()
  request.yar.set(sessionKey, {
    oid: claims.oid,
    name: claims.name,
    email: claims.email ?? claims.preferred_username,
    roles: claims.roles ?? [],
    accessToken,
    refreshToken,
    expiresAt: now + expiresIn * 1000,
    startedAt: now
  })
}

/**
 * Ends the person's session, returning their object ID if there was one.
 */
export function endSession(request) {
  const oid = request.yar.get(sessionKey)?.oid

  request.yar.reset()

  return oid
}

/**
 * A session strategy over the template's server-side sessions. A request has a session when
 * the person signed in less than the session lifetime ago, holds one of the required roles, and
 * an admin has not ended their sessions since (the session-revocation plugin's lookup).
 * The access token is refreshed when it is about to expire, so calls to the backend carry a
 * valid one. Without a session, a page request is sent to sign-in and comes back afterwards; a
 * route that sets `plugins.auth.redirect: false` gets 401 with no body instead.
 */
function sessionScheme(_server, { lifetimeMs, requiredRoles }) {
  return {
    async authenticate(request, h) {
      const session = request.yar.get(sessionKey)
      const isCurrent =
        session &&
        Date.now() - session.startedAt < lifetimeMs &&
        requiredRoles.some((role) => session.roles.includes(role))

      if (!isCurrent) {
        if (session) {
          endSession(request)
        }

        return withoutSession(request, h)
      }

      const revokedAt = await request.server.methods.sessionRevokedAt(
        session.oid
      )

      if (session.startedAt < revokedAt) {
        request.logger.info(
          'Session ended: an admin ended this person’s sessions'
        )
        endSession(request)
        return withoutSession(request, h)
      }

      try {
        const { token, refreshed } = await request.ensureValidToken({
          accessToken: session.accessToken,
          refreshToken: session.refreshToken
        })

        if (refreshed) {
          session.accessToken = token.accessToken
          session.refreshToken = token.refreshToken ?? session.refreshToken
          session.expiresAt = Date.now() + token.expiresIn * 1000
          request.yar.set(sessionKey, session)
        }
      } catch (error) {
        request.logger.info(
          { err: error },
          'Session ended: token refresh failed'
        )
        endSession(request)
        return withoutSession(request, h)
      }

      const { oid, name, email, roles: sessionRoles, accessToken } = session

      return h.authenticated({
        credentials: {
          oid,
          name,
          email,
          roles: sessionRoles,
          scope: sessionRoles
        },
        artifacts: { accessToken }
      })
    }
  }
}

function withoutSession(request, h) {
  // A route that only tries sign-in decides for itself, as with @hapi/cookie
  if (request.auth.mode === 'try') {
    return h.unauthenticated(Boom.unauthorized(null, 'signed-in-session'))
  }

  if (request.route.settings.plugins.auth?.redirect === false) {
    return h.response().code(401).takeover()
  }

  if (request.method !== 'get') {
    return h.unauthenticated(Boom.unauthorized())
  }

  const redirect = `${request.url.pathname}${request.url.search}`

  return h
    .redirect(`/auth/sign-in?redirect=${encodeURIComponent(redirect)}`)
    .takeover()
}

export const auth = {
  plugin: {
    name: 'auth',
    dependencies: ['@hapi/yar', 'hapi-pino', 'session-revocation'],
    async register(server, { requiredRoles }) {
      const cdpEnvironment = config.get('cdpEnvironment')
      const discoveryUri = config.get('auth.discoveryUri')
      const clientId = config.get('auth.clientId')

      await server.register({
        plugin: hapiAuthOidcPlugin,
        options: {
          oidc: {
            discoveryUri,
            clientId,
            authProvider: createClientAssertionProvider({
              cdpEnvironment,
              clientId,
              issuer: discoveryUri.replace(
                '/.well-known/openid-configuration',
                ''
              ),
              federatedTokenAudience: config.get('auth.federatedTokenAudience')
            }),
            // Only the local stub is reached over plain HTTP
            useHttp: cdpEnvironment === 'local',
            scope: config.get('auth.scope'),
            prompt: config.get('auth.prompt'),
            responseMode: config.get('auth.responseMode'),
            loginCallbackUri: '/auth/callback',
            externalBaseUrl: config.get('auth.externalBaseUrl')
          },
          cookie: signInStateCookie,
          cookieOptions: {
            password: config.get('auth.stateCookie.password'),
            isSecure: config.get('session.cookie.secure'),
            isSameSite: config.get('auth.stateCookie.sameSite')
          }
        }
      })

      server.auth.scheme('signed-in-session', sessionScheme)
      server.auth.strategy(sessionStrategy, 'signed-in-session', {
        lifetimeMs: config.get('auth.sessionLifetimeMs'),
        requiredRoles
      })
      // Signed in, holding a role this service admits; routes narrow it further
      server.auth.default({
        strategy: sessionStrategy,
        access: { scope: requiredRoles }
      })

      // hapi-pino makes the request logger before sign-in is checked, so the object ID is added
      // here, for every log line after it, including the request's own (research R8). Paths
      // hapi-pino does not log, such as /public, get a stand-in logger with no child to make.
      server.ext('onPostAuth', (request, h) => {
        if (
          request.auth.isAuthenticated &&
          typeof request.logger.child === 'function'
        ) {
          request.logger = request.logger.child({
            user: { id: request.auth.credentials.oid }
          })
        }

        return h.continue
      })
    }
  }
}
