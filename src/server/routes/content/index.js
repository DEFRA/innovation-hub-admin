import { onlyFor, roles } from '#/server/plugins/auth.js'
import {
  contentController,
  importController,
  importStateController,
  makeActiveController,
  startImportController,
  uploadedController
} from './controller.js'

export const content = {
  plugin: {
    name: 'content',
    register(server) {
      // Only admins import content and end sessions
      server.route(
        [
          { method: 'GET', path: '/content', ...contentController },
          { method: 'POST', path: '/content/active', ...makeActiveController },
          { method: 'GET', path: '/content/import', ...importController },
          {
            method: 'GET',
            path: '/content/import/uploaded',
            ...uploadedController
          },
          {
            method: 'GET',
            path: '/content/imports/{importId}',
            ...importStateController
          },
          {
            method: 'POST',
            path: '/content/imports/{importId}/start',
            ...startImportController
          }
        ].map((route) => ({
          ...route,
          options: onlyFor([roles.admin], route.options)
        }))
      )
    }
  }
}
