import Boom from '@hapi/boom'

import { getBackendClient } from '#/server/common/helpers/backend-client.js'
import { ask, read } from './backend.js'

/**
 * Editing's switch (spec 006): once on, the service is the only place the pack is kept, and no
 * package can be imported over it. It cannot be switched off.
 */
async function showSwitch(request, h, refused) {
  const state = await read(request, '/content/editing')
  return h
    .view('pack/switch', {
      pageTitle: `${refused ? 'Error: ' : ''}Editing the pack`,
      state,
      errorList: refused
        ? [{ text: refused.message, ...(state.on ? {} : { href: '#switch' }) }]
        : []
    })
    .code(refused?.statusCode ?? 200)
}

export const editingController = {
  handler: (request, h) => showSwitch(request, h)
}

export const switchEditingController = {
  async handler(request, h) {
    const answer = await ask(request, 'post', '/content/editing', {})
    return answer.ok
      ? h.redirect('/content/editing')
      : showSwitch(request, h, answer)
  }
}

/** The full copy of the pack, sent on as the backend makes it. */
export const copyController = {
  async handler(request, h) {
    const { statusCode, contentType, disposition, body } =
      await getBackendClient().stream('/content/copy', {
        userToken: request.auth.artifacts.accessToken
      })
    if (statusCode !== 200) {
      body?.destroy()
      throw Boom.badGateway(`The backend did not give a copy: ${statusCode}`)
    }
    return h
      .response(body)
      .type(contentType)
      .header('content-disposition', disposition)
      .header('cache-control', 'no-store')
  }
}
