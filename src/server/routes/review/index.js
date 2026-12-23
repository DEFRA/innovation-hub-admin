import { onlyFor, roles } from '#/server/plugins/auth.js'
import {
  approveController,
  cardController,
  drawingController,
  listController,
  placeController,
  placeFormController,
  returnController,
  returnFormController
} from './controller.js'

/** Review: editors read sent cards, return them or place and approve them (FR-016 to FR-021). */
export const review = {
  plugin: {
    name: 'review',
    register(server) {
      server.route(
        [
          { method: 'GET', path: '/review', ...listController },
          {
            method: 'GET',
            path: '/review/drawings/{name}',
            ...drawingController
          },
          { method: 'GET', path: '/review/{id}', ...cardController },
          {
            method: 'GET',
            path: '/review/{id}/return',
            ...returnFormController
          },
          { method: 'POST', path: '/review/{id}/return', ...returnController },
          { method: 'GET', path: '/review/{id}/place', ...placeFormController },
          { method: 'POST', path: '/review/{id}/place', ...placeController },
          { method: 'POST', path: '/review/{id}/approve', ...approveController }
        ].map((route) => ({
          ...route,
          options: onlyFor([roles.editor], route.options)
        }))
      )
    }
  }
}
