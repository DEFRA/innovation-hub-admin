import Boom from '@hapi/boom'
import Joi from 'joi'

import { getBackendClient } from '#/server/common/helpers/backend-client.js'

// Shown after the redirect that follows ending someone's sessions
const endedKey = 'sessionsEnded'

// The email searched for, kept in the session across the redirect that follows a search, so it
// is never in a URL: request logs record URLs, and must not hold personal data
const searchKey = 'sessionsSearch'

const emailSchema = Joi.string().trim().email().required()

const page = {
  pageTitle: 'End a person’s sessions',
  heading: 'End a person’s sessions'
}

/**
 * Shows the form to find a person. After a search, or after ending someone's sessions, it also
 * lists the people who signed in with the email searched for, each with a button to end their
 * sessions. The backend audits each search.
 */
export const findPersonController = {
  async handler(request, h) {
    const [ended] = request.yar.flash(endedKey)
    const [email] = request.yar.flash(searchKey)

    if (email === undefined) {
      return h.view('sessions/index', { ...page, ended })
    }

    const { statusCode, payload } = await getBackendClient().post(
      '/people/search',
      { email },
      { userToken: request.auth.artifacts.accessToken }
    )

    if (statusCode !== 200) {
      throw Boom.badGateway(`The backend could not find people: ${statusCode}`)
    }

    return h.view('sessions/index', { ...page, ended, email, people: payload })
  }
}

/**
 * Takes the search as a form post, so the email is never in a URL, then goes back to the page
 * to list the people found, so refreshing it does not send the form again.
 */
export const searchController = {
  handler(request, h) {
    const sent = request.payload?.email
    const { value: email, error } = emailSchema.validate(sent)

    if (error) {
      return h
        .view('sessions/index', {
          ...page,
          pageTitle: `Error: ${page.pageTitle}`,
          email: sent,
          emailError: 'Enter an email address, like name@example.com'
        })
        .code(400)
    }

    request.yar.flash(searchKey, email)

    return h.redirect('/sessions')
  }
}

/**
 * Ends a person's sessions through the backend, which checks the admin role again and records
 * the audit event. Then goes back to the search, so refreshing the page cannot send it twice.
 */
export const endSessionsController = {
  options: {
    validate: {
      payload: Joi.object({
        crumb: Joi.string(),
        oid: Joi.string().guid().required(),
        email: emailSchema
      }),
      failAction: () => {
        throw Boom.badRequest()
      }
    }
  },
  async handler(request, h) {
    const { oid, email } = request.payload
    const { statusCode } = await getBackendClient().post(
      '/sessions/revocations',
      { oid },
      { userToken: request.auth.artifacts.accessToken }
    )

    if (statusCode === 404) {
      throw Boom.notFound('No one with that object ID has signed in')
    }

    if (statusCode !== 204) {
      throw Boom.badGateway(
        `The backend did not end the sessions: ${statusCode}`
      )
    }

    request.yar.flash(endedKey, { email })
    request.yar.flash(searchKey, email)

    return h.redirect('/sessions')
  }
}
