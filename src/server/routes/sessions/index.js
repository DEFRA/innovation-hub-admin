import { endSessionsController, findPersonController } from './controller.js'

export const sessions = {
  plugin: {
    name: 'sessions',
    register(server) {
      server.route([
        { method: 'GET', path: '/sessions', ...findPersonController },
        { method: 'POST', path: '/sessions', ...endSessionsController }
      ])
    }
  }
}
