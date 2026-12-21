import { accessRefusedController } from './controller.js'

export const accessRefused = {
  plugin: {
    name: 'access-refused',
    register(server) {
      server.route({
        method: 'GET',
        path: '/access-refused',
        ...accessRefusedController
      })
    }
  }
}
