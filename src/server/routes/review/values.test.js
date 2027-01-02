import { config } from '#/config/config.js'
import { createServer } from '#/server/server.js'
import { getBackendClient } from '#/server/common/helpers/backend-client.js'
import { roles } from '#/server/plugins/auth.js'
import { signedIn } from '#/test-helpers/auth.js'
import { browse } from '#/test-helpers/browser.js'

vi.mock('#/server/common/helpers/backend-client.js', () => ({
  getBackendClient: vi.fn()
}))

const id = '00000000-0000-4000-8000-0000000000c2'
const url = `/review/${id}/values`

// A made-up published card, in the backend's shape
const card = (changes = {}) => ({
  id,
  title: 'A made-up card',
  status: 'published',
  change: null,
  hidden: false,
  authorName: 'Test Author',
  organisation: 'Made-up Ltd',
  revision: 4,
  fields: { title: 'A made-up card' },
  missing: [],
  kept: [],
  placement: { area: 'made-up-wild' },
  illustration: null,
  number: 7,
  path: '/experiment/made-up',
  sections: [],
  values: {
    group: [],
    theme: ['water', 'old'],
    mission: ['one', 'two'],
    status: ['new']
  },
  ...changes
})

const value = (key, name, retired = false) => ({ key, name, retired, cards: 1 })
const lists = [
  { filter: 'group', values: [] },
  {
    filter: 'theme',
    values: [
      value('water', 'Water'),
      value('land', 'Land'),
      value('old', 'Old', true),
      value('older', 'Older', true)
    ]
  },
  { filter: 'mission', values: [value('one', 'One'), value('two', 'Two')] },
  { filter: 'status', values: [value('new', 'New'), value('done', 'Done')] }
]

describe('what a card is about', () => {
  let server
  let backend
  let answers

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
    const ok = (payload) => ({ statusCode: 200, payload })
    answers = {
      [`GET /playcards/${id}`]: ok(card()),
      'GET /filters': ok(lists),
      'GET /playcards/areas': ok([]),
      'GET /playcards/illustrations': ok([]),
      'GET /playcards/views': ok({ people: [], ideas: [] }),
      'GET /content/authoring': ok({ on: true }),
      'GET /playcards?status=submitted': ok([]),
      'GET /playcards?status=published': ok([card()]),
      'GET /playcards/without/theme': ok([card()]),
      'GET /playcards/without/status': ok([]),
      [`PUT /playcards/${id}/values`]: ok(card())
    }
    const call = (method) =>
      vi.fn(async (path) => answers[`${method} ${path}`] ?? { statusCode: 500 })
    backend = { get: call('GET'), put: call('PUT') }
    getBackendClient.mockReturnValue(backend)
  })

  const editor = () => browse(server, signedIn([roles.editor]))
  const send = async (values) => {
    const browser = editor()
    const page = await browser.open(url)
    return browser.send(page, '[data-testid="values-form"]', values)
  }
  const sent = () => backend.put.mock.calls[0][1]

  test('the card’s review page shows its values and links to change them', async () => {
    const { $ } = await editor().open(`/review/${id}`)
    const rows = Object.fromEntries(
      $('dt')
        .map((_i, el) => [[$(el).text(), $(el).next('dd').text()]])
        .get()
    )

    expect(rows).toMatchObject({
      'Delivery groups': 'None chosen',
      Themes: 'Water; Old (no longer used)',
      Missions: 'One; Two',
      Statuses: 'New'
    })
    expect($(`a[href="${url}"]`)).toHaveLength(4)
  })

  test('the form offers each list, with the card’s values chosen', async () => {
    const { $ } = await editor().open(url)
    const offered = (name) =>
      $(`input[name="${name}"]`)
        .map((_i, el) => [[$(el).val(), $(el).is(':checked')]])
        .get()

    // A retired value only because the card has it
    expect(offered('theme')).toEqual([
      ['water', true],
      ['land', false],
      ['old', true]
    ])
    expect(offered('mission')).toEqual([
      ['one', true],
      ['two', false],
      ['', false]
    ])
    expect(offered('secondMission')[1]).toEqual(['two', true])
    expect(offered('status')[0]).toEqual(['new', true])
    expect(offered('group')).toEqual([])
    expect($('main').text()).toContain('There is nothing to choose from yet')
  })

  test('a card with no values has none chosen', async () => {
    answers[`GET /playcards/${id}`].payload = card({ values: null })
    const { $ } = await editor().open(url)

    expect($('input[type="checkbox"]:checked')).toHaveLength(0)
    expect(
      $('input[type="radio"]:checked')
        .map((_i, el) => $(el).val())
        .get()
    ).toEqual(['', '', ''])
  })

  test('saves the choices, the main mission first, and says so', async () => {
    const page = await send({
      theme: ['water', 'land'],
      mission: 'two',
      secondMission: 'one',
      status: ''
    })

    expect(sent()).toEqual({
      revision: 4,
      group: [],
      theme: ['water', 'land'],
      mission: ['two', 'one'],
      status: []
    })
    expect(page.response.headers.location).toBe(`/review/${id}`)
  })

  test.each([
    [
      'a second mission alone',
      { mission: '', secondMission: 'one' },
      'mission',
      'Choose its main mission'
    ],
    [
      'the same mission twice',
      { mission: 'one', secondMission: 'one' },
      'secondMission',
      'Choose a different second mission, or none'
    ]
  ])('refuses %s', async (_what, values, field, message) => {
    const { $, statusCode } = await send(values)

    expect(statusCode).toBe(400)
    expect($(`a[href="#${field}"]`).text()).toBe(message)
    expect($(`#${field}`)).toHaveLength(1)
    expect(backend.put).not.toHaveBeenCalled()
  })

  test('shows the backend’s refusal by its question', async () => {
    answers[`PUT /playcards/${id}/values`] = {
      statusCode: 400,
      payload: {
        problems: [{ field: 'theme', message: 'Choose from the list' }]
      }
    }
    const { $, statusCode } = await send({ theme: 'land' })

    expect(statusCode).toBe(400)
    expect($('#theme-error').text()).toContain('Choose from the list')
    expect($('input[value="land"]').is(':checked')).toBe(true)
  })

  test('keeps the choices when someone else changed the card', async () => {
    answers[`PUT /playcards/${id}/values`] = {
      statusCode: 409,
      payload: { stale: true }
    }
    const { $, statusCode } = await send({ theme: 'land' })

    expect(statusCode).toBe(409)
    expect($('main').text()).toContain('Someone else changed this card')
    expect($('input[value="land"]').is(':checked')).toBe(true)
  })

  test('a card being written has no form', async () => {
    answers[`GET /playcards/${id}`].payload = card({ status: 'draft' })

    expect((await editor().open(url)).response.headers.location).toBe(
      `/review/${id}`
    )
  })

  test('an author cannot open it (FR-015)', async () => {
    const author = browse(server, signedIn([roles.author]))

    expect((await author.open(url)).statusCode).toBe(403)
  })

  test('the review list links to the cards without each value', async () => {
    const { $ } = await editor().open('/review')

    expect(
      $('[data-testid="without-links"] a')
        .map((_i, el) => $(el).text())
        .get()
    ).toEqual([
      'Cards with no delivery group',
      'Cards with no theme',
      'Cards with no mission',
      'Cards with no status'
    ])
  })

  test('lists the cards without a value, each leading to its form', async () => {
    const some = await editor().open('/review/without/theme')
    expect(some.$('[data-testid="without"] a').attr('href')).toBe(url)
    expect(some.$('h1').text()).toContain('Published cards with no theme')

    const none = await editor().open('/review/without/status')
    expect(none.$('[data-testid="none-without"]').text()).toBe(
      'Every published card has a status.'
    )
    expect((await editor().open('/review/without/other')).statusCode).toBe(404)
  })
})
