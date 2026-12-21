import Boom from '@hapi/boom'
import { audit } from '@defra/cdp-auditing'

import { getBackendClient } from '#/server/common/helpers/backend-client.js'
import { isSafeRedirect } from '#/server/common/helpers/is-safe-redirect.js'
import { endSession, roles, startSession } from '#/server/plugins/auth.js'

// Where to go after sign-in, kept in the session while the person signs in
const redirectKey = 'signInRedirect'

const service = 'admin'

// Only admins may use this service
const allowedRoles = [roles.admin]

/**
 * Starts sign-in. `redirect` is kept only if it is a path on this service.
 */
export const signInController = {
  options: { auth: false },
  handler(request, h) {
    const { redirect } = request.query

    request.yar.set(redirectKey, isSafeRedirect(redirect) ? redirect : '/')

    return request.login(h)
  }
}

/**
 * The sign-in provider returns here, by redirect or, with form_post, by a form it posts, which
 * carries no CSRF token of ours: the library checks the sign-in state instead. A person without
 * the admin role is refused and gets no session. Otherwise the session starts under a new session
 * ID, the backend records the sign-in, and the person goes back to the page they asked for.
 */
export const callbackController = {
  options: { auth: false, plugins: { crumb: false } },
  async handler(request, h) {
    const tokens = await request.callback(h)
    const tokenRoles = tokens.claims.roles ?? []

    if (!allowedRoles.some((role) => tokenRoles.includes(role))) {
      endSession(request)
      audit({
        event: 'sign-in-refused',
        service,
        oid: tokens.claims.oid,
        reason: 'no-role'
      })
      return h.redirect('/access-refused')
    }

    const redirect = request.yar.get(redirectKey) ?? '/'

    startSession(request, tokens)

    const { statusCode } = await getBackendClient().post(
      '/people/sign-ins',
      { service },
      { userToken: tokens.accessToken }
    )

    // Without the record an admin could not find this person to end their session
    if (statusCode !== 204) {
      endSession(request)
      throw Boom.badGateway(
        `The backend did not record the sign-in: ${statusCode}`
      )
    }

    audit({ event: 'sign-in', service, oid: tokens.claims.oid })

    return h.redirect(redirect)
  }
}

export const signOutController = {
  options: { auth: false },
  handler(request, h) {
    const oid = endSession(request)

    // Only a sign-out that ends a session is an event
    if (oid) {
      audit({ event: 'sign-out', service, oid })
    }

    return h.view('auth/signed-out', {
      pageTitle: 'You have signed out',
      heading: 'You have signed out'
    })
  }
}
