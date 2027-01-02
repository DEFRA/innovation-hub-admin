import Boom from '@hapi/boom'

import { getBackendClient } from '#/server/common/helpers/backend-client.js'

const refusals = [400, 409]

/**
 * Asks the backend as the signed-in editor. A missing entry is not found; a refusal the page can
 * explain is given back, with its message and problems; anything else is a bad gateway.
 */
export async function ask(request, method, path, payload) {
  const options = { userToken: request.auth.artifacts.accessToken }
  const backend = getBackendClient()
  const answer = ['get', 'delete'].includes(method)
    ? await backend[method](path, options)
    : await backend[method](path, payload, options)

  if (answer.statusCode === 404) {
    throw Boom.notFound()
  }
  if (answer.statusCode >= 200 && answer.statusCode < 300) {
    return { ok: true, payload: answer.payload }
  }
  if (refusals.includes(answer.statusCode) && answer.payload?.message) {
    return {
      ok: false,
      statusCode: answer.statusCode,
      ...answer.payload
    }
  }
  throw Boom.badGateway(
    `The backend answered ${method} ${path.split('?')[0]} with ${answer.statusCode}`
  )
}

/** As `ask`, where no refusal is expected. */
export async function read(request, path) {
  const answer = await ask(request, 'get', path)
  if (!answer.ok) {
    throw Boom.badGateway(
      `The backend refused ${path.split('?')[0]}: ${answer.statusCode}`
    )
  }
  return answer.payload
}
