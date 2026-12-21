import {
  callbackController,
  signInController,
  signOutController
} from './controller.js'

export const auth = {
  plugin: {
    name: 'auth-routes',
    register(server) {
      server.route([
        { method: 'GET', path: '/auth/sign-in', ...signInController },
        {
          method: ['GET', 'POST'],
          path: '/auth/callback',
          ...callbackController
        },
        { method: 'GET', path: '/auth/sign-out', ...signOutController }
      ])
    }
  }
}
