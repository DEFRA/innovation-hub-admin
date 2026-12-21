/**
 * The admin home: who is signed in, and what they can do here.
 */
export const homeController = {
  handler(request, h) {
    return h.view('home/index', {
      pageTitle: 'Admin',
      heading: 'Innovation Hub admin',
      name: request.auth.credentials.name
    })
  }
}
