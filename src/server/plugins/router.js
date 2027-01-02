import inert from '@hapi/inert'

import { home } from '../routes/home/index.js'
import { accessRefused } from '../routes/access-refused/index.js'
import { auth } from '../routes/auth/index.js'
import { robots } from '../routes/robots/index.js'
import { privacy } from '../routes/privacy/index.js'
import { cookies } from '../routes/cookies/index.js'
import { sessions } from '../routes/sessions/index.js'
import { content } from '../routes/content/index.js'
import { organisations } from '../routes/organisations/index.js'
import { cards } from '../routes/cards/index.js'
import { review } from '../routes/review/index.js'
import { authoring } from '../routes/authoring/index.js'
import { filters } from '../routes/filters/index.js'
import { pack } from '../routes/pack/index.js'
import { health } from '../routes/health/index.js'
import { serveStaticFiles } from './serve-static-files.js'
import { config } from '#/config/config.js'

export const router = {
  plugin: {
    name: 'router',
    async register(server) {
      await server.register([inert])
      // Health-check route. Used by platform to check if service is running, do not remove!
      await server.register([health])
      // Application specific routes, add your own routes here
      await server.register([
        auth,
        home,
        accessRefused,
        robots,
        privacy,
        cookies,
        sessions,
        content,
        organisations,
        cards,
        review,
        filters,
        authoring,
        pack
      ])

      // Static assets
      if (!config.get('isProduction') && !config.get('isTest')) {
        await server.register(
          (await import('./vite-dev-assets.js')).viteDevAssets
        )
      } else {
        await server.register(serveStaticFiles)
      }
    }
  }
}
