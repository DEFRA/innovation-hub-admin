import { onlyFor, roles } from '#/server/plugins/auth.js'
import {
  cardController,
  changeController,
  checkController,
  confirmDeleteController,
  confirmDiscardController,
  deleteController,
  discardController,
  historyController,
  listController,
  saveSectionController,
  sectionController,
  sendController,
  startController
} from './controller.js'

export const cards = {
  plugin: {
    name: 'cards',
    register(server) {
      // Authors and editors write cards; the backend checks each card is theirs, or that they edit
      server.route(
        [
          { method: 'GET', path: '/cards', ...listController },
          { method: 'POST', path: '/cards', ...startController },
          { method: 'GET', path: '/cards/{id}', ...cardController },
          { method: 'GET', path: '/cards/{id}/send', ...checkController },
          { method: 'POST', path: '/cards/{id}/send', ...sendController },
          { method: 'POST', path: '/cards/{id}/change', ...changeController },
          {
            method: 'GET',
            path: '/cards/{id}/delete',
            ...confirmDeleteController
          },
          { method: 'POST', path: '/cards/{id}/delete', ...deleteController },
          {
            method: 'GET',
            path: '/cards/{id}/discard',
            ...confirmDiscardController
          },
          { method: 'POST', path: '/cards/{id}/discard', ...discardController },
          {
            method: 'GET',
            path: '/cards/{id}/{section}',
            ...sectionController
          },
          {
            method: 'POST',
            path: '/cards/{id}/{section}',
            ...saveSectionController
          }
        ].map((route) => ({
          ...route,
          options: onlyFor([roles.author, roles.editor], route.options)
        }))
      )
      // Admins read a card's history too
      server.route({
        method: 'GET',
        path: '/cards/{id}/history',
        ...historyController,
        options: onlyFor(
          [roles.author, roles.editor, roles.admin],
          historyController.options
        )
      })
    }
  }
}
