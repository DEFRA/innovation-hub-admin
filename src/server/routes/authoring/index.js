import { onlyFor, roles } from '#/server/plugins/auth.js'
import { authoringController, switchController } from './controller.js'

export const authoring = {
  plugin: {
    name: 'authoring',
    register(server) {
      server.route(
        [
          { method: 'GET', path: '/content/authoring', ...authoringController },
          { method: 'POST', path: '/content/authoring', ...switchController }
        ].map((route) => ({
          ...route,
          options: onlyFor([roles.admin], route.options)
        }))
      )
    }
  }
}
