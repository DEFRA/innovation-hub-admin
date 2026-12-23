import Boom from '@hapi/boom'

import { getBackendClient } from '#/server/common/helpers/backend-client.js'

/**
 * Card writing's switch (FR-030): once on, the pack's cards are kept as cards, published by
 * editors, and an import no longer replaces them. It cannot be switched off.
 */

const token = (request) => ({ userToken: request.auth.artifacts.accessToken })

async function readState(request) {
  const { statusCode, payload } = await getBackendClient().get(
    '/content/authoring',
    token(request)
  )
  if (statusCode !== 200) {
    throw Boom.badGateway(
      `The backend could not say whether card writing is on: ${statusCode}`
    )
  }
  return payload
}

function showSwitch(h, state, { refused } = {}) {
  return h
    .view('authoring/index', {
      pageTitle: `${refused ? 'Error: ' : ''}Card writing`,
      state,
      refused,
      errorList: refused ? [{ text: refused, href: '#switch' }] : []
    })
    .code(refused ? 409 : 200)
}

/** Whether card writing is on, and if not, what switching it on does, with the switch. */
export const authoringController = {
  async handler(request, h) {
    return showSwitch(h, await readState(request))
  }
}

export const switchController = {
  async handler(request, h) {
    const { statusCode, payload } = await getBackendClient().post(
      '/content/authoring',
      undefined,
      token(request)
    )
    if (statusCode === 200) {
      return h.redirect('/content/authoring')
    }
    if (statusCode === 409) {
      return showSwitch(h, await readState(request), {
        refused: payload?.message ?? 'Card writing could not be switched on'
      })
    }
    throw Boom.badGateway(
      `The backend did not switch card writing on: ${statusCode}`
    )
  }
}
