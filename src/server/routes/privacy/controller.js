/**
 * The privacy notice. Open, so anyone can read it before signing in. Its wording is a
 * placeholder until Defra data protection supplies the notice.
 */
export const privacyController = {
  options: {
    auth: false
  },
  handler(_request, h) {
    return h.view('privacy/index', {
      pageTitle: 'Privacy notice',
      heading: 'Privacy notice'
    })
  }
}
