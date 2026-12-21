import Blankie from 'blankie'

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
    formAction: ['self'],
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
