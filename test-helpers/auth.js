import { roles, sessionStrategy } from '#/server/plugins/auth.js'

/**
 * `server.inject` auth for a made-up signed-in person, skipping the sign-in itself.
 *
 *   server.inject({ url: '/', auth: signedIn() })
 */
export function signedIn(personRoles = [roles.admin]) {
  return {
    strategy: sessionStrategy,
    credentials: {
      oid: '00000000-0000-4000-8000-000000000002',
      name: 'Test Admin',
      email: 'admin@example.com',
      roles: personRoles,
      scope: personRoles
    },
    artifacts: { accessToken: 'made-up-access-token' }
  }
}
