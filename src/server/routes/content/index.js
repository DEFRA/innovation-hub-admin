import {
  contentController,
  importController,
  importStateController,
  startImportController,
  uploadedController
} from './controller.js'

export const content = {
  plugin: {
    name: 'content',
    register(server) {
      server.route([
        { method: 'GET', path: '/content', ...contentController },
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
      ])
    }
  }
}
