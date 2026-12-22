import Blankie from 'blankie'

import { config } from '#/config/config.js'

/**
 * Where forms may post: this service, and locally the CDP uploader, which runs on its own port.
 * In CDP the uploader is reached on this service's own domain, so no other address is allowed.
 */
export function formActionSources({ cdpEnvironment, uploaderFormAction }) {
  if (!uploaderFormAction) {
    return ['self']
  }

  if (cdpEnvironment !== 'local') {
    throw new Error(
      `UPLOADER_FORM_ACTION is for local development only, not ${cdpEnvironment}`
    )
  }

  return ['self', new URL(uploaderFormAction).origin]
}

/**
 * The service's own origin only: no third parties, and no inline scripts or
 * styles, so no nonces or hashes either.
 * @satisfies {import('@hapi/hapi').Plugin}
 */
const contentSecurityPolicy = {
  plugin: Blankie,
  options: {
    defaultSrc: ['self'],
    baseUri: ['self'],
    connectSrc: ['self'],
    fontSrc: ['self'],
    formAction: formActionSources({
      cdpEnvironment: config.get('cdpEnvironment'),
      uploaderFormAction: config.get('uploaderFormAction')
    }),
    frameAncestors: ['none'],
    imgSrc: ['self'],
    objectSrc: ['none'],
    scriptSrc: ['self'],
    styleSrc: ['self'],
    workerSrc: ['self'],
    generateNonces: false
  }
}

export { contentSecurityPolicy }
