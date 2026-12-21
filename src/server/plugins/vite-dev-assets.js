import Boom from '@hapi/boom'
import { finished } from 'node:stream/promises'

import { config } from '#/config/config.js'
import { isOpenAsset } from '#/server/common/helpers/open-assets.js'

/**
 * In development, Vite builds every asset on request under /public. The stylesheet and fonts
 * are open, as in production; everything else, including Vite's own client, needs sign-in and
 * answers 401 with no body without it.
 */
export const viteDevAssets = {
  plugin: {
    name: 'vite-dev-assets',
    async register(server) {
      const { createServer } = await import('vite')
      const vite = await createServer({
        server: { middlewareMode: true },
        appType: 'custom'
      })

      server.events.on('stop', () => vite.close())

      server.route({
        method: 'GET',
        path: `${config.get('assetPath')}/{param*}`,
        options: {
          auth: { mode: 'try' },
          plugins: { auth: { redirect: false } }
        },
        async handler(request, h) {
          if (!request.auth.isAuthenticated && !isOpenAsset(request.path)) {
            return h.response().code(401)
          }

          // Vite answers on the raw response, or calls next if it has nothing to serve
          const { req, res } = request.raw
          const passedOn = await new Promise((resolve, reject) => {
            vite.middlewares(req, res, (error) =>
              error ? reject(error) : resolve(true)
            )
            finished(res).then(() => resolve(false), reject)
          })

          return passedOn ? Boom.notFound() : h.abandon
        }
      })
    }
  }
}
