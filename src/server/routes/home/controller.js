import { roles } from '#/server/plugins/auth.js'

/**
 * The admin home: who is signed in, and the tasks their roles allow.
 */
export const homeController = {
  handler(request, h) {
    const { name, roles: personRoles } = request.auth.credentials

    return h.view('home/index', {
      name,
      isAdmin: personRoles.includes(roles.admin),
      reviews: personRoles.includes(roles.editor),
      writesCards: [roles.author, roles.editor].some((role) =>
        personRoles.includes(role)
      )
    })
  }
}
