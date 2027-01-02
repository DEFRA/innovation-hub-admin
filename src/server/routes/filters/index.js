import { config } from '#/config/config.js'
import { onlyFor, roles } from '#/server/plugins/auth.js'
import {
  addController,
  changeController,
  listController,
  showController
} from './controller.js'

/**
 * The lists behind the filters of "Find an idea", which admins keep (spec 005). They exist only
 * when FIND_AN_IDEA_ENABLED is on.
 */
export const filters = {
  plugin: {
    name: 'filters',
    register(server) {
      if (!config.get('findAnIdeaEnabled')) {
        return
      }
      server.route(
        [
          { method: 'GET', path: '/filters', ...listController },
          { method: 'POST', path: '/filters/{filter}', ...addController },
          {
            method: 'GET',
            path: '/filters/{filter}/{key}',
            ...showController
          },
          {
            method: 'POST',
            path: '/filters/{filter}/{key}',
            ...changeController
          }
        ].map((route) => ({
          ...route,
          options: onlyFor([roles.admin], route.options)
        }))
      )
    }
  }
}
