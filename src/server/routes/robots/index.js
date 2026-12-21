import { robotsController } from './controller.js'

export const robots = {
  plugin: {
    name: 'robots',
    register(server) {
      server.route({
        method: 'GET',
        path: '/robots.txt',
        ...robotsController
      })
    }
  }
}
