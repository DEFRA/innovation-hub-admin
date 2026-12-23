import { createServer } from '#/server/server.js'
import { getBackendClient } from '#/server/common/helpers/backend-client.js'
import { roles } from '#/server/plugins/auth.js'
import { signedIn } from '#/test-helpers/auth.js'
import { browse } from '#/test-helpers/browser.js'
import { drawingContentSecurityPolicy } from './controller.js'

vi.mock('#/server/common/helpers/backend-client.js', () => ({
  getBackendClient: vi.fn()
}))

const id = '00000000-0000-4000-8000-0000000000c2'
const drawingName = `${'a'.repeat(64)}.svg`
const otherDrawing = `${'b'.repeat(64)}.svg`

// A made-up card sent for review, in the backend's shape
function sentCard(changes = {}) {
  return {
    id,
    title: 'A made-up card to review',
    status: 'submitted',
    change: null,
    hidden: false,
    authorName: 'Test Author',
    organisation: 'Made-up Ltd',
    submittedAt: '2026-01-03T09:00:00.000Z',
    revision: 4,
    fields: { title: 'A made-up card to review' },
    missing: [],
    kept: [],
    placement: null,
    illustration: null,
    number: null,
    path: null,
    sections: [
      {
        key: 'about',
        title: 'About the card',
        fields: [{ path: 'title', label: 'Title', type: 'text', needed: true }]
      }
    ],
    ...changes
  }
}

// The made-up areas: one themes area with two groups, a full hub and a sequence
const places = [
  {
    area: 'made-up-area',
    name: 'A made-up area',
    role: 'basic',
    groups: [
      {
        name: 'First group',
        entries: [
          { number: 1, title: 'A made-up idea' },
          { title: 'An idea with no page' }
        ]
      },
      { name: 'Second group', entries: [] }
    ]
  },
  { area: 'made-up-hub', name: 'A made-up hub', refused: 'The hub is full' },
  { area: 'made-up-wild', name: 'A made-up wild area', role: 'wildcard' }
]

const drawings = [
  {
    path: 'media/images/made-up.svg',
    address: `/media/${drawingName}`,
    usedBy: [{ number: 1, title: 'A made-up idea' }]
  },
  {
    path: 'media/images/other.svg',
    address: `/media/${otherDrawing}`,
    usedBy: [
      { number: 2, title: 'Another made-up idea' },
      { number: 3, title: 'A third made-up idea' }
    ]
  },
  {
    path: 'media/images/unused.svg',
    address: `/media/${'c'.repeat(64)}.svg`,
    usedBy: []
  }
]

const views = {
  people: [
    { key: 'made-up-area', name: 'A made-up area', people: ['Made-up person'] },
    { key: 'made-up-wild', name: 'A made-up wild area', people: [] }
  ],
  ideas: [
    { number: 1, title: 'A made-up idea' },
    { number: 2, title: 'Another made-up idea' }
  ]
}

describe('#review routes', () => {
  let server
  let backend
  let answers

  beforeAll(async () => {
    server = await createServer()
    await server.initialize()
  })

  afterAll(async () => {
    await server.stop({ timeout: 0 })
  })

  beforeEach(() => {
    answers = {
      'GET /playcards?status=submitted': {
        statusCode: 200,
        payload: [sentCard()]
      },
      'GET /playcards?status=published': { statusCode: 200, payload: [] },
      'GET /content/authoring': { statusCode: 200, payload: { on: true } },
      [`GET /playcards/${id}`]: { statusCode: 200, payload: sentCard() },
      'GET /playcards/areas': { statusCode: 200, payload: places },
      'GET /playcards/illustrations': { statusCode: 200, payload: drawings },
      'GET /playcards/views': { statusCode: 200, payload: views }
    }
    const call = (method) =>
      vi.fn(async (path) => answers[`${method} ${path}`] ?? { statusCode: 500 })
    backend = {
      get: call('GET'),
      post: call('POST'),
      put: call('PUT'),
      delete: call('DELETE')
    }
    getBackendClient.mockReturnValue(backend)
  })

  const editor = () => browse(server, signedIn([roles.editor]))
  const texts = (page, selector) =>
    page
      .$(selector)
      .map((_i, element) => page.$(element).text().replace(/\s+/g, ' ').trim())
      .get()

  describe('who may review', () => {
    test.each([
      ['an author', roles.author],
      ['an admin', roles.admin]
    ])('refuses %s', async (_who, role) => {
      const page = await browse(server, signedIn([role])).open('/review')

      expect(page.statusCode).toBe(403)
      expect(backend.get).not.toHaveBeenCalled()
    })
  })

  describe('the list', () => {
    test('lists the cards sent, oldest first, and the published ones', async () => {
      answers['GET /playcards?status=published'].payload = [
        sentCard({
          id: 'p2',
          title: 'Second',
          status: 'published',
          number: 17
        }),
        sentCard({ id: 'p1', title: 'First', status: 'published', number: 3 })
      ]

      const page = await editor().open('/review')

      expect(page.statusCode).toBe(200)
      expect(texts(page, '[data-testid="waiting"] tbody tr')).toEqual([
        'A made-up card to review Test Author, Made-up Ltd 3 January 2026 at 09:00'
      ])
      expect(texts(page, '[data-testid="published"] tbody tr')).toEqual([
        '3 First Published',
        '17 Second Published'
      ])
      expect(page.$('[data-testid="authoring-off"]')).toHaveLength(0)
    })

    test('says when nothing waits, and that cards cannot be published before the switch', async () => {
      answers['GET /playcards?status=submitted'].payload = []
      answers['GET /content/authoring'].payload = { on: false }

      const page = await editor().open('/review')

      expect(page.$('[data-testid="none-waiting"]')).toHaveLength(1)
      expect(page.$('[data-testid="authoring-off"]')).toHaveLength(1)
    })

    test('answers 502 when the backend cannot list them', async () => {
      answers['GET /playcards?status=submitted'] = { statusCode: 500 }

      expect((await editor().open('/review')).statusCode).toBe(502)
    })
  })

  describe('a card', () => {
    test('links to its preview and history, and asks for its place before approving', async () => {
      const page = await editor().open(`/review/${id}`)

      expect(page.statusCode).toBe(200)
      expect(page.$('h1').text()).toContain('A made-up card to review')
      expect(
        page.$('a[href="http://localhost:3000/preview/cards/' + id + '"]')
      ).toHaveLength(1)
      expect(page.$(`a[href="/cards/${id}/history"]`)).toHaveLength(1)
      expect(page.$(`a[href="/cards/${id}"]`).text()).toBe(
        'Correct its wording'
      )
      expect(page.$('[data-testid="approve-form"]')).toHaveLength(0)
      expect(page.$('[data-testid="cannot-approve"]').text()).toContain(
        'Choose where it goes'
      )
      expect(page.$(`a[href="/review/${id}/return"]`)).toHaveLength(1)
    })

    test('shows a placed card’s place and drawing, with the approve button', async () => {
      answers[`GET /playcards/${id}`].payload = sentCard({
        placement: { area: 'made-up-area', group: 0, position: 1 },
        illustration: 'media/images/made-up.svg'
      })

      const page = await editor().open(`/review/${id}`)

      expect(texts(page, '[data-testid="summary-list"]')[0]).toContain(
        'A made-up area, in First group, after A made-up idea'
      )
      expect(page.$('[data-testid="drawing"]').attr('src')).toBe(
        `/review/drawings/${drawingName}`
      )
      expect(page.$('[data-testid="approve-form"]')).toHaveLength(1)
    })

    test('offers no approval before card writing is switched on', async () => {
      answers['GET /content/authoring'].payload = { on: false }
      answers[`GET /playcards/${id}`].payload = sentCard({
        placement: { area: 'made-up-wild' },
        illustration: 'media/images/made-up.svg'
      })

      const page = await editor().open(`/review/${id}`)

      expect(page.$('[data-testid="approve-form"]')).toHaveLength(0)
      expect(page.$('[data-testid="cannot-approve"]').text()).toContain(
        'switches card writing on'
      )
    })

    test('answers 404 for an id that is not a card’s', async () => {
      expect((await editor().open('/review/not-a-card')).statusCode).toBe(404)
    })
  })

  describe('return', () => {
    test('returns the card with the comments, then lists the cards', async () => {
      answers[`POST /playcards/${id}/return`] = {
        statusCode: 200,
        payload: sentCard({ status: 'returned' })
      }
      const browser = editor()

      const sent = await browser.send(
        await browser.open(`/review/${id}/return`),
        '[data-testid="return-form"]',
        { comments: 'Made-up comments.\r\nSay more.' }
      )

      expect(sent.response.headers.location).toBe('/review')
      expect(backend.post).toHaveBeenCalledWith(
        `/playcards/${id}/return`,
        { revision: 4, comments: 'Made-up comments.\nSay more.' },
        { userToken: 'made-up-access-token' }
      )
      const list = await browser.open('/review')
      expect(list.$('[data-testid="notification-banner"]').text()).toContain(
        'is returned to its author'
      )
    })

    test('asks for comments when none are given, and sends nothing', async () => {
      const browser = editor()

      const sent = await browser.send(
        await browser.open(`/review/${id}/return`),
        '[data-testid="return-form"]',
        { comments: '  ' }
      )

      expect(sent.statusCode).toBe(400)
      expect(sent.$('title').text()).toMatch(/^Error: /)
      expect(sent.$('[data-testid="error-summary"] a').attr('href')).toBe(
        '#comments'
      )
      expect(backend.post).not.toHaveBeenCalled()
    })

    test('refuses comments over 2,000 characters', async () => {
      const browser = editor()

      const sent = await browser.send(
        await browser.open(`/review/${id}/return`),
        '[data-testid="return-form"]',
        { comments: 'x'.repeat(2001) }
      )

      expect(sent.statusCode).toBe(400)
      expect(backend.post).not.toHaveBeenCalled()
    })

    test('says so when someone else changed the card first', async () => {
      answers[`POST /playcards/${id}/return`] = {
        statusCode: 409,
        payload: { message: 'Stale', stale: true }
      }
      const browser = editor()

      const sent = await browser.send(
        await browser.open(`/review/${id}/return`),
        '[data-testid="return-form"]',
        { comments: 'Made-up comments.' }
      )

      expect(sent.statusCode).toBe(409)
      expect(sent.$('textarea').text()).toBe('Made-up comments.')
    })

    test('sends a card that is not sent back to the card', async () => {
      answers[`GET /playcards/${id}`].payload = sentCard({ status: 'draft' })

      const page = await editor().open(`/review/${id}/return`)

      expect(page.response.headers.location).toBe(`/review/${id}`)
    })
  })

  describe('place', () => {
    test('offers each place in the areas that take a card, and the drawings with their cards', async () => {
      const page = await editor().open(`/review/${id}/place`)

      expect(page.statusCode).toBe(200)
      expect(texts(page, 'legend')).toEqual(
        expect.arrayContaining(['A made-up area', 'A made-up wild area'])
      )
      expect(
        page
          .$('input[name="place"]')
          .map((_i, element) => page.$(element).val())
          .get()
      ).toEqual([
        'made-up-area:0:0',
        'made-up-area:0:1',
        'made-up-area:0:2',
        'made-up-area:1:0',
        'made-up-wild'
      ])
      expect(page.$('input[name="place"]').first().attr('id')).toBe('place')
      expect(texts(page, 'label[for="place-2"]')).toEqual([
        'In First group, after A made-up idea'
      ])
      expect(page.$('[data-testid="fixed"]').text()).toContain('A made-up hub')
      expect(texts(page, '.app-drawings__item label')).toEqual([
        '1 A made-up idea',
        '2 Another made-up idea; 3 A third made-up idea',
        'unused, not used by a card yet'
      ])
      expect(page.$('.app-drawings__item img').first().attr('src')).toBe(
        `/review/drawings/${drawingName}`
      )
    })

    test('places the card, then shows it', async () => {
      answers[`PUT /playcards/${id}/placement`] = {
        statusCode: 200,
        payload: sentCard()
      }
      const browser = editor()

      const sent = await browser.send(
        await browser.open(`/review/${id}/place`),
        '[data-testid="place-form"]',
        {
          place: 'made-up-area:0:1',
          illustration: 'media/images/other.svg'
        }
      )

      expect(sent.response.headers.location).toBe(`/review/${id}`)
      expect(backend.put).toHaveBeenCalledWith(
        `/playcards/${id}/placement`,
        {
          revision: 4,
          area: 'made-up-area',
          group: 0,
          position: 1,
          illustration: 'media/images/other.svg',
          people: [],
          connected: []
        },
        { userToken: 'made-up-access-token' }
      )
    })

    test('sends an area outside a themes area without a group or position', async () => {
      answers[`PUT /playcards/${id}/placement`] = {
        statusCode: 200,
        payload: sentCard()
      }
      const browser = editor()

      await browser.send(
        await browser.open(`/review/${id}/place`),
        '[data-testid="place-form"]',
        { place: 'made-up-wild', illustration: 'media/images/made-up.svg' }
      )

      expect(backend.put.mock.calls[0][1]).toEqual({
        revision: 4,
        area: 'made-up-wild',
        illustration: 'media/images/made-up.svg',
        people: [],
        connected: []
      })
    })

    test('offers the people and connected ideas, checks those chosen, and sends each as a list', async () => {
      answers[`GET /playcards/${id}`].payload = sentCard({
        placement: { area: 'made-up-wild', people: ['made-up-wild'] }
      })
      answers[`PUT /playcards/${id}/placement`] = {
        statusCode: 200,
        payload: sentCard()
      }
      const browser = editor()
      const page = await browser.open(`/review/${id}/place`)

      expect(texts(page, 'label[for^="people"]')).toEqual([
        'A made-up area',
        'A made-up wild area'
      ])
      expect(page.$('#people-item-hint').text()).toBe(
        'Inspired by Made-up person'
      )
      expect(page.$('#people-2').is(':checked')).toBe(true)
      expect(texts(page, 'label[for^="connected"]')).toEqual([
        '1 A made-up idea',
        '2 Another made-up idea'
      ])

      await browser.send(page, '[data-testid="place-form"]', {
        place: 'made-up-wild',
        illustration: 'media/images/made-up.svg',
        people: ['made-up-area', 'made-up-wild'],
        connected: '2'
      })

      expect(backend.put.mock.calls[0][1]).toMatchObject({
        people: ['made-up-area', 'made-up-wild'],
        connected: [2]
      })
    })

    test('asks for both choices, and sends nothing without them', async () => {
      const browser = editor()

      const sent = await browser.send(
        await browser.open(`/review/${id}/place`),
        '[data-testid="place-form"]'
      )

      expect(sent.statusCode).toBe(400)
      expect(
        sent
          .$('[data-testid="error-summary"] a')
          .map((_i, element) => sent.$(element).attr('href'))
          .get()
      ).toEqual(['#place', '#illustration'])
      expect(backend.put).not.toHaveBeenCalled()
    })

    test('shows the backend’s problem with the place, keeping the choices', async () => {
      answers[`PUT /playcards/${id}/placement`] = {
        statusCode: 400,
        payload: {
          message: 'The card cannot be placed there',
          problems: [{ field: 'area', message: 'The hub is full' }]
        }
      }
      const browser = editor()

      const sent = await browser.send(
        await browser.open(`/review/${id}/place`),
        '[data-testid="place-form"]',
        { place: 'made-up-wild', illustration: 'media/images/made-up.svg' }
      )

      expect(sent.statusCode).toBe(400)
      expect(sent.$('[data-testid="error-summary"]').text()).toContain(
        'The hub is full'
      )
      expect(sent.$('input[value="made-up-wild"]').is(':checked')).toBe(true)
      expect(
        sent.$('input[value="media/images/made-up.svg"]').is(':checked')
      ).toBe(true)
    })

    test('lets a published card in a fixed area keep its place', async () => {
      answers[`GET /playcards/${id}`].payload = sentCard({
        status: 'published',
        number: 5,
        placement: { area: 'made-up-hub' },
        illustration: 'media/images/made-up.svg'
      })

      const page = await editor().open(`/review/${id}/place`)

      expect(page.$('#place').val()).toBe('made-up-hub')
      expect(page.$('#place').is(':checked')).toBe(true)
      expect(page.$('[data-testid="place-form"] button').text()).toBe(
        'Save and publish'
      )
    })
  })

  describe('approve', () => {
    test('publishes the card, then links to its page and its area', async () => {
      answers[`GET /playcards/${id}`].payload = sentCard({
        placement: { area: 'made-up-wild' },
        illustration: 'media/images/made-up.svg'
      })
      answers[`POST /playcards/${id}/approve`] = {
        statusCode: 200,
        payload: sentCard({
          status: 'published',
          number: 16,
          path: '/experiment/16-a-made-up-card-to-review',
          placement: { area: 'made-up-wild' }
        })
      }
      const browser = editor()

      const sent = await browser.send(
        await browser.open(`/review/${id}`),
        '[data-testid="approve-form"]'
      )

      expect(sent.statusCode).toBe(200)
      expect(backend.post).toHaveBeenCalledWith(
        `/playcards/${id}/approve`,
        { revision: 4 },
        { userToken: 'made-up-access-token' }
      )
      expect(
        sent
          .$('[data-testid="published-links"] a')
          .map((_i, element) => sent.$(element).attr('href'))
          .get()
      ).toEqual([
        'http://localhost:3000/experiment/16-a-made-up-card-to-review',
        'http://localhost:3000/area/made-up-wild'
      ])
    })

    test('shows the backend’s problems on the card page', async () => {
      answers[`GET /playcards/${id}`].payload = sentCard({
        placement: { area: 'made-up-wild' },
        illustration: 'media/images/made-up.svg'
      })
      answers[`POST /playcards/${id}/approve`] = {
        statusCode: 400,
        payload: {
          problems: [{ field: 'title', message: 'Title is needed' }]
        }
      }
      const browser = editor()

      const sent = await browser.send(
        await browser.open(`/review/${id}`),
        '[data-testid="approve-form"]'
      )

      expect(sent.statusCode).toBe(400)
      expect(sent.$('[data-testid="error-summary"] a').attr('href')).toBe(
        `/cards/${id}`
      )
    })
  })

  describe('hide and show', () => {
    const published = (changes = {}) =>
      sentCard({
        status: 'published',
        number: 16,
        path: '/experiment/16-a-made-up-card-to-review',
        placement: { area: 'made-up-wild' },
        illustration: 'media/images/made-up.svg',
        ...changes
      })

    test('a published card offers to hide it; hiding it, after confirming, says so on the card', async () => {
      answers[`GET /playcards/${id}`].payload = published()
      answers[`POST /playcards/${id}/hide`] = {
        statusCode: 200,
        payload: published({ hidden: true })
      }
      const browser = editor()

      const card = await browser.open(`/review/${id}`)
      expect(card.$(`a[href="/review/${id}/hide"]`).text().trim()).toBe(
        'Hide the card'
      )
      const confirm = await browser.open(`/review/${id}/hide`)
      expect(confirm.$('h1').text()).toContain(
        'Hide A made-up card to review from readers?'
      )
      const sent = await browser.send(
        confirm,
        '[data-testid="visibility-form"]'
      )

      expect(sent.response.headers.location).toBe(`/review/${id}`)
      expect(backend.post).toHaveBeenCalledWith(
        `/playcards/${id}/hide`,
        { revision: 4 },
        { userToken: 'made-up-access-token' }
      )
      answers[`GET /playcards/${id}`].payload = published({ hidden: true })
      const after = await browser.open(`/review/${id}`)
      expect(after.$('[data-testid="notification-banner"]').text()).toContain(
        'is hidden: readers no longer see it'
      )
      expect(after.$('[data-testid="card-hidden"]').length).toBe(1)
      expect(after.$(`a[href="/review/${id}/show"]`).length).toBe(1)
    })

    test('shows a hidden card again, after confirming', async () => {
      answers[`GET /playcards/${id}`].payload = published({ hidden: true })
      answers[`POST /playcards/${id}/show`] = {
        statusCode: 200,
        payload: published()
      }
      const browser = editor()

      const sent = await browser.send(
        await browser.open(`/review/${id}/show`),
        '[data-testid="visibility-form"]'
      )

      expect(sent.response.headers.location).toBe(`/review/${id}`)
      expect(backend.post).toHaveBeenCalledWith(
        `/playcards/${id}/show`,
        { revision: 4 },
        { userToken: 'made-up-access-token' }
      )
    })

    test('offers neither for a card not yet published', async () => {
      const page = await editor().open(`/review/${id}`)

      expect(page.$(`a[href="/review/${id}/hide"]`).length).toBe(0)
      expect(page.$(`a[href="/review/${id}/show"]`).length).toBe(0)
    })

    test('says so when someone else changed the card first, and the backend’s refusal on the card', async () => {
      answers[`GET /playcards/${id}`].payload = published()
      answers[`POST /playcards/${id}/hide`] = {
        statusCode: 409,
        payload: { message: 'Stale', stale: true }
      }
      const browser = editor()
      const confirm = await browser.open(`/review/${id}/hide`)

      const stale = await browser.send(
        confirm,
        '[data-testid="visibility-form"]'
      )
      expect(stale.statusCode).toBe(409)
      expect(stale.$('[data-testid="error-summary"]').text()).toContain(
        'Someone else changed this card'
      )

      answers[`POST /playcards/${id}/hide`] = {
        statusCode: 409,
        payload: { message: 'This card is already hidden' }
      }
      const refused = await browser.send(
        confirm,
        '[data-testid="visibility-form"]'
      )
      expect(refused.statusCode).toBe(400)
      expect(refused.$('[data-testid="error-summary"]').text()).toContain(
        'This card is already hidden'
      )
    })
  })

  describe('drawings', () => {
    test('sends a drawing from the backend, under a policy that runs nothing', async () => {
      answers[`GET /playcards/illustrations/${drawingName}`] = {
        statusCode: 200,
        payload: null,
        text: '<svg xmlns="http://www.w3.org/2000/svg"/>',
        contentType: 'image/svg+xml'
      }

      const page = await editor().open(`/review/drawings/${drawingName}`)

      expect(page.statusCode).toBe(200)
      expect(page.response.headers['content-type']).toMatch(/^image\/svg\+xml/)
      expect(page.response.headers['content-security-policy']).toBe(
        drawingContentSecurityPolicy
      )
      expect(page.response.payload).toBe(
        '<svg xmlns="http://www.w3.org/2000/svg"/>'
      )
    })

    test('answers 404, under the same policy, for a name that is not a drawing’s', async () => {
      const page = await editor().open('/review/drawings/not-a-drawing.svg')

      expect(page.statusCode).toBe(404)
      expect(page.response.headers['content-security-policy']).toBe(
        drawingContentSecurityPolicy
      )
      expect(backend.get).not.toHaveBeenCalled()
    })
  })
})
