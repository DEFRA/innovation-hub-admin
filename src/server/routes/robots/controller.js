/**
 * Asks every crawler to stay away. Every response also carries `X-Robots-Tag: noindex`, which
 * covers crawlers that reach a page some other way. Open, so crawlers can read it.
 */
export const robotsController = {
  options: {
    auth: false
  },
  handler(_request, h) {
    return h.response('User-agent: *\nDisallow: /\n').type('text/plain')
  }
}
