import { onlyFor, roles } from '#/server/plugins/auth.js'
import {
  addController,
  changeController,
  chooseController,
  chosenController,
  listController,
  showController
} from './controller.js'

export const organisations = {
  plugin: {
    name: 'organisations',
    register(server) {
      // Authors and editors choose their own, once; admins keep the list
      server.route(
        [
          { method: 'GET', path: '/organisation', ...chooseController },
          { method: 'POST', path: '/organisation', ...chosenController }
        ].map((route) => ({
          ...route,
          options: onlyFor([roles.author, roles.editor], route.options)
        }))
      )
      server.route(
        [
          { method: 'GET', path: '/organisations', ...listController },
          { method: 'POST', path: '/organisations', ...addController },
          { method: 'GET', path: '/organisations/{id}', ...showController },
          { method: 'POST', path: '/organisations/{id}', ...changeController }
        ].map((route) => ({
          ...route,
          options: onlyFor([roles.admin], route.options)
        }))
      )
    }
  }
}
