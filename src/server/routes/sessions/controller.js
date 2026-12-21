import Boom from '@hapi/boom'
import Joi from 'joi'

import { getBackendClient } from '#/server/common/helpers/backend-client.js'

// Shown after the redirect that follows ending someone's sessions
const endedKey = 'sessionsEnded'

const emailSchema = Joi.string().trim().email().required()

/**
 * Finds people who have signed in, by email. With no email it shows the form; with one it also
 * lists the matches, each with a button to end their sessions.
 */
export const findPersonController = {
  async handler(request, h) {
    const [ended] = request.yar.flash(endedKey)
    const view = {
      pageTitle: 'End a person’s sessions',
      heading: 'End a person’s sessions',
      ended
    }

    if (request.query.email === undefined) {
      return h.view('sessions/index', view)
    }

    const { value: email, error } = emailSchema.validate(request.query.email)

    if (error) {
      return h
        .view('sessions/index', {
          ...view,
          pageTitle: `Error: ${view.pageTitle}`,
          email: request.query.email,
          emailError: 'Enter an email address, like name@example.com'
        })
        .code(400)
    }

    const { statusCode, payload } = await getBackendClient().get(
      `/people?email=${encodeURIComponent(email)}`,
      { userToken: request.auth.artifacts.accessToken }
    )

    if (statusCode !== 200) {
      throw Boom.badGateway(`The backend could not find people: ${statusCode}`)
    }

    return h.view('sessions/index', { ...view, email, people: payload })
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

    return h.redirect(`/sessions?email=${encodeURIComponent(email)}`)
  }
}
