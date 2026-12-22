import {
  endSessionsController,
  findPersonController,
  searchController
} from './controller.js'

export const sessions = {
  plugin: {
    name: 'sessions',
    register(server) {
      server.route([
        { method: 'GET', path: '/sessions', ...findPersonController },
        { method: 'POST', path: '/sessions/search', ...searchController },
        { method: 'POST', path: '/sessions', ...endSessionsController }
      ])
    }
  }
}
