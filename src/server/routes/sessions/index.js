import { onlyFor, roles } from '#/server/plugins/auth.js'
import {
  endSessionsController,
  findPersonController,
  searchController
} from './controller.js'

export const sessions = {
  plugin: {
    name: 'sessions',
    register(server) {
      // Only admins import content and end sessions
      server.route(
        [
          { method: 'GET', path: '/sessions', ...findPersonController },
          { method: 'POST', path: '/sessions/search', ...searchController },
          { method: 'POST', path: '/sessions', ...endSessionsController }
        ].map((route) => ({
          ...route,
          options: onlyFor([roles.admin], route.options)
        }))
      )
    }
  }
}
