import { config } from '#/config/config.js'
import { onlyFor, roles } from '#/server/plugins/auth.js'
import {
  approveController,
  cardController,
  drawingController,
  hideController,
  hideFormController,
  listController,
  placeController,
  placeFormController,
  returnController,
  returnFormController,
  showController,
  showFormController
} from './controller.js'
import {
  valuesController,
  valuesFormController,
  withoutController
} from './values.js'

// What a card is about, for the filters of "Find an idea" (spec 005)
const valuesRoutes = [
  { method: 'GET', path: '/review/{id}/values', ...valuesFormController },
  { method: 'POST', path: '/review/{id}/values', ...valuesController },
  { method: 'GET', path: '/review/without/{filter}', ...withoutController }
]

/**
 * Review: editors read sent cards, return them or place and approve them (FR-016 to FR-021), and
 * hide published cards or show them again (FR-032).
 */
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
          {
            method: 'POST',
            path: '/review/{id}/approve',
            ...approveController
          },
          { method: 'GET', path: '/review/{id}/hide', ...hideFormController },
          { method: 'POST', path: '/review/{id}/hide', ...hideController },
          { method: 'GET', path: '/review/{id}/show', ...showFormController },
          { method: 'POST', path: '/review/{id}/show', ...showController },
          ...(config.get('findAnIdeaEnabled') ? valuesRoutes : [])
        ].map((route) => ({
          ...route,
          options: onlyFor([roles.editor], route.options)
        }))
      )
    }
  }
}
