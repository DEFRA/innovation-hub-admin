import { statusCodes } from '#/server/common/constants/status-codes.js'

/**
 * Shown when someone signs in but their account does not have the admin role.
 * Open, so it can be shown without a session, and answered with 403.
 */
export const accessRefusedController = {
  options: {
    auth: false
  },
  handler(_request, h) {
    return h
      .view('access-refused/index', {
        pageTitle: 'You do not have access',
        heading: 'You do not have access'
      })
      .code(statusCodes.forbidden)
  }
}
