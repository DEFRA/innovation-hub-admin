import { contentController } from './controller.js'

export const content = {
  plugin: {
    name: 'content',
    register(server) {
      server.route({ method: 'GET', path: '/content', ...contentController })
    }
  }
}
