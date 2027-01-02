import { config } from '#/config/config.js'
import { createServer } from '#/server/server.js'
import { getBackendClient } from '#/server/common/helpers/backend-client.js'
import { roles } from '#/server/plugins/auth.js'
import { signedIn } from '#/test-helpers/auth.js'
import { browse } from '#/test-helpers/browser.js'

vi.mock('#/server/common/helpers/backend-client.js', () => ({
  getBackendClient: vi.fn()
}))

// Made-up lists, in the backend's shape
const lists = [
  { filter: 'group', values: [] },
  {
    filter: 'theme',
    values: [
      { key: 'water', name: 'Made-up water', retired: false, cards: 2 },
      { key: 'land', name: 'Made-up land', retired: true, cards: 1 },
      { key: 'air', name: 'Made-up air', retired: false, cards: 0 }
    ]
  },
  { filter: 'mission', values: [] },
  {
    filter: 'status',
    values: [{ key: 'new', name: 'New', retired: false, cards: 0 }]
  }
]

const tidy = (element) => element.text().replace(/\s+/g, ' ').trim()

describe('the filter lists', () => {
  let server
  let backend

  beforeAll(async () => {
    config.set('findAnIdeaEnabled', true)
    server = await createServer()
    await server.initialize()
  })

  afterAll(async () => {
    config.set('findAnIdeaEnabled', false)
    await server.stop({ timeout: 0 })
  })

  beforeEach(() => {
    backend = {
      get: vi.fn(async () => ({ statusCode: 200, payload: lists })),
      post: vi.fn(async () => ({
        statusCode: 201,
        payload: { key: 'made-up', name: 'Made-up', retired: false }
      })),
      put: vi.fn(async () => ({
        statusCode: 200,
        payload: { key: 'water', name: 'Made-up water', retired: false }
      }))
    }
    getBackendClient.mockReturnValue(backend)
  })

  const admin = () => browse(server, signedIn([roles.admin]))
  const asAdmin = { userToken: expect.any(String) }

  test('the admin home links to them', async () => {
    const { $ } = await admin().open('/')

    expect($('a[href="/filters"]').text()).toBe('Filter lists')
  })

  test('shows each list in order, with how many cards have each value', async () => {
    const { $ } = await admin().open('/filters')

    expect(tidy($('h1'))).toBe('Filter lists')
    expect(
      $('h2')
        .map((_i, el) => tidy($(el)))
        .get()
    ).toEqual(['Delivery groups', 'Themes', 'Missions', 'Statuses'])
    expect(
      $('[data-testid="list-theme"] tbody tr')
        .map((_i, el) => tidy($(el)))
        .get()
    ).toEqual([
      'Made-up water 2 Offered Change Made-up water',
      'Made-up land 1 Retired Change Made-up land',
      'Made-up air 0 Offered Change Made-up air'
    ])
    expect(tidy($('[data-testid="list-group"] p'))).toContain(
      'nothing in this list yet'
    )
  })

  test('adds a value to a list', async () => {
    const browser = admin()
    const page = await browser.open('/filters')
    const sent = await browser.send(page, 'form[action="/filters/group"]', {
      name: 'Made-up'
    })

    expect(backend.post).toHaveBeenCalledWith(
      '/filters/group/values',
      { name: 'Made-up' },
      asAdmin
    )
    expect(sent.response.headers.location).toBe('/filters')
    const after = await browser.open('/filters')
    expect(after.$.text()).toContain('Made-up added')
  })

  test.each([
    ['no name', ' ', undefined, 'Enter a name'],
    [
      'a name taken',
      'New',
      { statusCode: 409, payload: { message: 'The list already has New' } },
      'The list already has New'
    ]
  ])('refuses %s, by its own list', async (_what, name, answer, message) => {
    if (answer) backend.post.mockResolvedValue(answer)
    const browser = admin()
    const page = await browser.open('/filters')
    const { $, statusCode } = await browser.send(
      page,
      'form[action="/filters/status"]',
      { name }
    )

    expect(statusCode).toBe(400)
    expect($('title').text()).toMatch(/^Error: /)
    expect($('a[href="#name-status"]').text()).toBe(message)
    expect($('#name-status').val()).toBe(name)
    expect($('#name-status-error').text()).toContain(message)
    expect($('.app-field--error')).toHaveLength(1)
  })

  test('a value’s page says how many cards have it before it is retired', async () => {
    const { $ } = await admin().open('/filters/theme/water')

    expect($('[data-testid="in-use"]').text()).toBe(
      '2 published cards have it.'
    )
    expect($('main').text()).toContain(
      'readers will not find those cards by it'
    )
    expect($('#name').val()).toBe('Made-up water')
  })

  test.each([
    ['rename-form', 'Save name', { name: 'Changed' }, { name: 'Changed' }],
    ['move-form', 'Move down', {}, { move: 'down' }],
    ['retire-form', 'Retire', {}, { retired: true }]
  ])('%s sends the change', async (form, button, values, change) => {
    const browser = admin()
    const page = await browser.open('/filters/theme/water')
    const sent = await browser.send(page, `[data-testid="${form}"]`, values, {
      button
    })

    expect(backend.put).toHaveBeenCalledWith(
      '/filters/theme/values/water',
      change,
      asAdmin
    )
    expect(sent.response.headers.location).toBe('/filters')
  })

  test('offers only the moves there are, and to bring back a retired value', async () => {
    const moves = async (key) =>
      (await admin().open(`/filters/theme/${key}`))
        .$('[data-testid="move-form"] button')
        .map((_i, el) => el.attribs.value)
        .get()

    expect(await moves('water')).toEqual(['down'])
    expect(await moves('land')).toEqual(['up', 'down'])
    expect(await moves('air')).toEqual(['up'])
    const browser = admin()
    await browser.send(
      await browser.open('/filters/theme/land'),
      '[data-testid="retire-form"]'
    )
    expect(backend.put.mock.calls[0][1]).toEqual({ retired: false })
  })

  test('a rename refused says why', async () => {
    backend.put.mockResolvedValue({
      statusCode: 409,
      payload: { message: 'The list already has Made-up air' }
    })
    const browser = admin()
    const page = await browser.open('/filters/theme/water')
    const { $, statusCode } = await browser.send(
      page,
      '[data-testid="rename-form"]',
      { name: 'Made-up air' }
    )

    expect(statusCode).toBe(400)
    expect($('a[href="#name"]').text()).toBe('The list already has Made-up air')
    expect($('#name').val()).toBe('Made-up air')
  })

  test.each([
    '/filters/theme/missing',
    '/filters/other/water',
    '/filters/theme/NOT'
  ])('%s is not found', async (url) => {
    expect((await admin().open(url)).statusCode).toBe(404)
  })

  test('refuses an action it does not know', async () => {
    const browser = admin()
    const page = await browser.open('/filters/theme/water')
    const sent = await browser.send(page, '[data-testid="retire-form"]', {
      action: 'constructor'
    })

    expect(sent.statusCode).toBe(400)
    expect(backend.put).not.toHaveBeenCalled()
  })

  test('a failing backend is a bad gateway', async () => {
    backend.get.mockResolvedValue({ statusCode: 500 })

    expect((await admin().open('/filters')).statusCode).toBe(502)
  })
})

describe('with "Find an idea" off', () => {
  test('there are no lists, and the home page does not link to them', async () => {
    const server = await createServer()
    await server.initialize()
    const browser = browse(server, signedIn([roles.admin, roles.editor]))

    expect((await browser.open('/filters')).statusCode).toBe(404)
    expect((await browser.open('/review/without/theme')).statusCode).toBe(404)
    expect((await browser.open('/')).$('a[href="/filters"]')).toHaveLength(0)
    await server.stop({ timeout: 0 })
  })
})
