import { load } from 'cheerio'

/**
 * Uses the service through `server.inject` as a browser would: it keeps the cookies the service
 * sets, and sends a page's own form, with its CSRF token and the values it holds, changed as asked.
 *
 *   const browser = browse(server, signedIn([roles.author]))
 *   const page = await browser.open('/organisation')
 *   const sent = await browser.send(page, 'form', { organisationId: '…' })
 */
export function browse(server, auth) {
  const jar = {}

  const keep = (response) => {
    for (const header of response.headers['set-cookie'] ?? []) {
      const [pair] = header.split(';')
      const [name, ...value] = pair.split('=')
      jar[name] = value.join('=')
    }
  }
  const cookie = () =>
    Object.entries(jar)
      .map(([name, value]) => `${name}=${value}`)
      .join('; ')

  const page = (url, response) => ({
    url,
    response,
    statusCode: response.statusCode,
    $: load(response.result ?? '')
  })

  async function open(url) {
    const response = await server.inject({
      url,
      auth,
      headers: { cookie: cookie() }
    })
    keep(response)
    return page(url, response)
  }

  /** Sends the page's form, pressing `button` (its text) if the form has more than one. */
  async function send(from, selector, values = {}, { button } = {}) {
    const { $ } = from
    const form = $(selector)
    if (form.length !== 1) {
      throw new Error(`Expected one form for ${selector}, found ${form.length}`)
    }

    const fields = {}
    form.find('input, textarea, select').each((_i, element) => {
      const field = $(element)
      const name = field.attr('name')
      const type = field.attr('type')
      if (
        !name ||
        ((type === 'radio' || type === 'checkbox') && !field.is(':checked'))
      ) {
        return
      }
      fields[name] = element.tagName === 'textarea' ? field.text() : field.val()
    })
    if (button) {
      const pressed = form
        .find('button')
        .filter((_i, element) => $(element).text().trim() === button)
      if (pressed.length !== 1) {
        throw new Error(`Expected one button "${button}" in ${selector}`)
      }
      if (pressed.attr('name')) {
        fields[pressed.attr('name')] = pressed.attr('value')
      }
    }

    const url = form.attr('action') ?? from.url
    const response = await server.inject({
      method: 'POST',
      url,
      auth,
      headers: { cookie: cookie() },
      payload: { ...fields, ...values }
    })
    keep(response)
    return page(url, response)
  }

  return { open, send }
}
