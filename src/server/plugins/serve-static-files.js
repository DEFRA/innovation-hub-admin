import Boom from '@hapi/boom'

import { config } from '#/config/config.js'
import { isOpenAsset } from '#/server/common/helpers/open-assets.js'
import { statusCodes } from '../common/constants/status-codes.js'

const cache = {
  expiresIn: config.get('staticCacheTimeout'),
  privacy: 'private'
}

/**
 * The built assets, in two routes: the open stylesheet and fonts under /public, and every
 * asset under /assets, which needs sign-in and answers 401 with no body without it.
 */
export const serveStaticFiles = {
  plugin: {
    name: 'staticFiles',
    register(server) {
      server.route([
        {
          options: { auth: false, cache },
          method: 'GET',
          path: '/favicon.ico',
          handler(_request, h) {
            return h.response().code(statusCodes.noContent).type('image/x-icon')
          }
        },
        {
          options: { auth: false, cache },
          method: 'GET',
          path: `${config.get('assetPath')}/{file*}`,
          handler(request, h) {
            const { file } = request.params

            if (!file || !isOpenAsset(file)) {
              return Boom.notFound()
            }

            return h.file(file)
          }
        },
        {
          options: { cache, plugins: { auth: { redirect: false } } },
          method: 'GET',
          path: `${config.get('protectedAssetPath')}/{file*}`,
          handler: {
            directory: { path: 'assets' }
          }
        }
      ])
    }
  }
}
