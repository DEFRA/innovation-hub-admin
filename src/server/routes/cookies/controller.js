import { config } from '#/config/config.js'
import { signInStateCookie } from '#/server/plugins/auth.js'

const oneHourMs = 3_600_000

function describeDuration(ms) {
  const hours = ms / oneHourMs
  return hours >= 1 && Number.isInteger(hours)
    ? `${hours} hour${hours === 1 ? '' : 's'}`
    : `${Math.round(ms / 60_000)} minutes`
}

/**
 * Lists the cookies the service sets. All are essential, so there is no consent banner. Open, so
 * anyone can read it before signing in. Names and lifetimes come from the same settings the
 * service uses, so the page stays true if they change.
 */
export const cookiesController = {
  options: {
    auth: false
  },
  handler(_request, h) {
    return h.view('cookies/index', {
      pageTitle: 'Cookies',
      heading: 'Cookies',
      cookies: [
        {
          name: config.get('session.cache.name'),
          purpose:
            'Keeps you signed in. It holds only a random ID; what it refers to is kept on our servers.',
          expires: describeDuration(config.get('session.cookie.ttl'))
        },
        {
          name: 'crumb',
          purpose:
            'Protects forms you send from being forged by another website.',
          expires: 'When you close your browser'
        },
        {
          name: signInStateCookie,
          purpose:
            'Checks that the reply from Defra sign-in belongs to the sign-in you started.',
          expires: 'When you finish signing in, or close your browser'
        }
      ]
    })
  }
}
