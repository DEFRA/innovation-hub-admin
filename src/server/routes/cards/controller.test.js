import { createServer } from '#/server/server.js'
import { getBackendClient } from '#/server/common/helpers/backend-client.js'
import { roles } from '#/server/plugins/auth.js'
import { signedIn } from '#/test-helpers/auth.js'
import { browse } from '#/test-helpers/browser.js'

vi.mock('#/server/common/helpers/backend-client.js', () => ({
  getBackendClient: vi.fn()
}))

const id = '00000000-0000-4000-8000-0000000000c1'

// A made-up card in the backend's shape, with three of its sections
function madeUpCard(changes = {}) {
  return {
    id,
    title: 'A made-up card',
    status: 'draft',
    change: null,
    hidden: false,
    authorName: 'Test Author',
    organisation: 'Made-up Ltd',
    revision: 3,
    fields: { title: 'A made-up card' },
    missing: ['roleNote', 'problem'],
    kept: [],
    updatedAt: '2026-01-02T09:30:00.000Z',
    sections: [
      {
        key: 'about',
        title: 'About the card',
        fields: [
          {
            path: 'title',
            label: 'Title',
            type: 'text',
            needed: true,
            limit: 80
          },
          {
            path: 'roleNote',
            label: 'A line about the card',
            type: 'text',
            needed: true,
            limit: 450
          }
        ]
      },
      {
        key: 'problem',
        title: 'The problem',
        fields: [
          {
            path: 'problem',
            label: 'The problem',
            type: 'prose',
            needed: true,
            limit: 2000,
            paragraphsOnly: true
          }
        ]
      },
      {
        key: 'value',
        title: 'The value',
        fields: [
          {
            path: 'value.stats',
            label: 'Figures',
            type: 'stats',
            needed: false,
            maxItems: 6,
            limits: { figure: 20, label: 250 }
          }
        ]
      }
    ],
    ...changes
  }
}

describe('#cards routes', () => {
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
      'GET /playcards': { statusCode: 200, payload: [madeUpCard()] },
      [`GET /playcards/${id}`]: { statusCode: 200, payload: madeUpCard() },
      [`GET /playcards/${id}/events`]: { statusCode: 200, payload: [] }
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

  const author = () => browse(server, signedIn([roles.author]))
  const texts = (page, selector) =>
    page
      .$(selector)
      .map((_i, element) => page.$(element).text().replace(/\s+/g, ' ').trim())
      .get()

  describe('your cards', () => {
    test('lists the author’s cards with their statuses', async () => {
      const page = await author().open('/cards')

      expect(page.statusCode).toBe(200)
      expect(texts(page, '[data-testid="cards"] tbody tr')).toEqual([
        'A made-up card Draft 2 January 2026 at 09:30'
      ])
      expect(backend.get).toHaveBeenCalledWith('/playcards', {
        userToken: 'made-up-access-token'
      })
    })

    test('lists only an editor’s own cards', async () => {
      answers['GET /playcards?author=me'] = { statusCode: 200, payload: [] }

      const page = await browse(server, signedIn([roles.editor])).open('/cards')

      expect(page.$('[data-testid="no-cards"]')).toHaveLength(1)
    })

    test('starts a card, then opens it', async () => {
      answers['POST /playcards'] = { statusCode: 201, payload: madeUpCard() }
      const browser = author()

      const sent = await browser.send(
        await browser.open('/cards'),
        '[data-testid="start-form"]'
      )

      expect(sent.response.headers.location).toBe(`/cards/${id}`)
    })

    test('asks someone with no organisation to choose one first', async () => {
      answers['POST /playcards'] = {
        statusCode: 409,
        payload: { message: 'Choose' }
      }
      const browser = author()

      const sent = await browser.send(
        await browser.open('/cards'),
        '[data-testid="start-form"]'
      )

      expect(sent.response.headers.location).toBe('/organisation')
    })
  })

  describe('the task list', () => {
    test('shows each section, to do, done or optional', async () => {
      const page = await author().open(`/cards/${id}`)

      expect(page.$('h1').text()).toBe('A made-up card')
      expect(texts(page, '[data-testid="task-list"] li')).toEqual([
        'About the card To do',
        'The problem To do',
        'The value Optional'
      ])
      expect(page.$('a[href="/cards/' + id + '/about"]').text()).toBe(
        'About the card'
      )
      expect(page.$(`a[href="/cards/${id}/delete"]`)).toHaveLength(1)
    })

    test('shows the editor’s comments on a returned card', async () => {
      answers[`GET /playcards/${id}`].payload = madeUpCard({
        status: 'returned'
      })
      answers[`GET /playcards/${id}/events`].payload = [
        {
          action: 'returned',
          comments: 'Made-up comments.\nTwo lines.',
          at: '2026-01-02T10:00:00.000Z'
        }
      ]

      const page = await author().open(`/cards/${id}`)

      expect(page.$('[data-testid="notification-banner"]').text()).toContain(
        'Made-up comments.\nTwo lines.'
      )
    })

    test('links no section of a card sent for review', async () => {
      answers[`GET /playcards/${id}`].payload = madeUpCard({
        status: 'submitted'
      })

      const page = await author().open(`/cards/${id}`)

      expect(page.$('[data-testid="task-list"] a')).toHaveLength(0)
      expect(page.$('[data-testid="not-editable"]')).toHaveLength(1)
      expect(page.$(`a[href="/cards/${id}/delete"]`)).toHaveLength(0)
    })

    test('lets an editor correct a card sent for review, and go back to reviewing it', async () => {
      answers[`GET /playcards/${id}`].payload = madeUpCard({
        status: 'submitted'
      })

      const page = await browse(server, signedIn([roles.editor])).open(
        `/cards/${id}`
      )

      expect(page.$('[data-testid="correcting"]')).toHaveLength(1)
      expect(page.$(`a[href="/cards/${id}/about"]`)).toHaveLength(1)
      expect(page.$(`a[href="/review/${id}"]`).text()).toBe(
        'Back to the review'
      )
      expect(page.$(`a[href="/cards/${id}/delete"]`)).toHaveLength(0)
    })

    test('offers a change of a published card, with a link to its page, and names the parts kept', async () => {
      answers[`GET /playcards/${id}`].payload = madeUpCard({
        status: 'published',
        path: '/experiment/16-a-made-up-card',
        kept: ['Its steps', 'Its video']
      })

      const page = await author().open(`/cards/${id}`)

      expect(page.$('[data-testid="published"] a').attr('href')).toBe(
        'http://localhost:3000/experiment/16-a-made-up-card'
      )
      expect(page.$('[data-testid="task-list"] a')).toHaveLength(0)
      expect(page.$('[data-testid="change-form"] button').text()).toBe(
        'Change this card'
      )
      expect(texts(page, '[data-testid="kept-parts"] li')).toEqual([
        'Its steps',
        'Its video'
      ])
      expect(page.$(`a[href="/cards/${id}/delete"]`)).toHaveLength(0)
    })

    test('starts a change, then opens the card to write it', async () => {
      answers[`GET /playcards/${id}`].payload = madeUpCard({
        status: 'published'
      })
      answers[`POST /playcards/${id}/changes`] = {
        statusCode: 201,
        payload: madeUpCard({
          status: 'published',
          change: { status: 'draft' }
        })
      }
      const browser = author()

      const sent = await browser.send(
        await browser.open(`/cards/${id}`),
        '[data-testid="change-form"]'
      )

      expect(sent.response.headers.location).toBe(`/cards/${id}`)
      expect(backend.post).toHaveBeenCalledWith(
        `/playcards/${id}/changes`,
        { revision: 3 },
        { userToken: 'made-up-access-token' }
      )
      answers[`GET /playcards/${id}`].payload = madeUpCard({
        status: 'published',
        change: { status: 'draft' }
      })
      const page = await browser.open(`/cards/${id}`)
      expect(page.$('[data-testid="changing"]')).toHaveLength(1)
      expect(page.$(`a[href="/cards/${id}/about"]`)).toHaveLength(1)
      expect(page.$('[data-testid="notification-banner"]').text()).toContain(
        'You are changing the published card'
      )
    })

    test('shows why a change could not be started', async () => {
      answers[`GET /playcards/${id}`].payload = madeUpCard({
        status: 'published'
      })
      answers[`POST /playcards/${id}/changes`] = {
        statusCode: 409,
        payload: {
          message:
            'A change of this card is already being written. Carry on with that one'
        }
      }
      const browser = author()

      const sent = await browser.send(
        await browser.open(`/cards/${id}`),
        '[data-testid="change-form"]'
      )

      expect(sent.statusCode).toBe(409)
      expect(sent.$('title').text()).toMatch(/^Error: /)
      expect(sent.$('[data-testid="error-summary"]').text()).toContain(
        'already being written'
      )
    })

    test('links its preview on the reader’s site, sent or not', async () => {
      for (const status of ['draft', 'submitted']) {
        answers[`GET /playcards/${id}`].payload = madeUpCard({ status })

        const page = await author().open(`/cards/${id}`)

        expect(page.$('[data-testid="preview-link"]').attr('href')).toBe(
          `http://localhost:3000/preview/cards/${id}`
        )
      }
    })

    test('answers 404 for a card the backend does not give', async () => {
      answers[`GET /playcards/${id}`] = { statusCode: 404 }

      expect((await author().open(`/cards/${id}`)).statusCode).toBe(404)
    })
  })

  describe('a section', () => {
    test('says what it is for, gives a made-up example, and asks for its fields', async () => {
      const page = await author().open(`/cards/${id}/about`)

      expect(page.$('h1').text()).toBe('About the card')
      expect(page.$('[data-testid="position"]').text()).toBe('Section 1 of 3')
      expect(page.$('[data-testid="purpose"]').text()).toMatch(
        /^Readers meet the title/
      )
      expect(page.$('[data-testid="example"] dt').first().text()).toBe('Title')
      expect(page.$('#title').val()).toBe('A made-up card')
      expect(page.$('label[for="title"]').text()).toBe('Title')
      expect(page.$('#title-hint').text()).toBe('Up to 80 characters.')
      expect(page.$('input[name="revision"]').val()).toBe('3')
    })

    test('marks the fields it does not need as optional, with a slot for a new item', async () => {
      const page = await author().open(`/cards/${id}/value`)

      expect(page.$('#value-stats legend').first().text()).toBe(
        'Figures (optional)'
      )
      expect(page.$('#value-stats-0-figure')).toHaveLength(1)
    })

    test('gives prose a character count and formatting buttons, and says how to format it', async () => {
      const page = await author().open(`/cards/${id}/problem`)

      expect(
        page.$('[data-module="character-count"]').attr('data-maxlength')
      ).toBe('2000')
      expect(page.$('#problem-hint').text()).toMatch(/^Write in paragraphs/)
      expect(
        page.$('[data-module="markdown-toolbar"]').attr('data-lists')
      ).toBe('false')
    })

    test.each([
      ['Save and continue', 'continue', `/cards/${id}/problem`],
      ['Save and come back later', 'later', `/cards/${id}`],
      [
        'Save and preview',
        'preview',
        `http://localhost:3000/preview/cards/${id}`
      ]
    ])('“%s” saves, then goes on', async (button, _value, location) => {
      answers[`PUT /playcards/${id}/fields`] = {
        statusCode: 200,
        payload: madeUpCard()
      }
      const browser = author()

      const sent = await browser.send(
        await browser.open(`/cards/${id}/about`),
        '[data-testid="section-form"]',
        { roleNote: 'A made-up line' },
        { button }
      )

      expect(sent.response.headers.location).toBe(location)
      expect(backend.put).toHaveBeenCalledWith(
        `/playcards/${id}/fields`,
        {
          revision: 3,
          fields: { title: 'A made-up card', roleNote: 'A made-up line' }
        },
        { userToken: 'made-up-access-token' }
      )
    })

    test('goes to checking the card after the last section', async () => {
      answers[`PUT /playcards/${id}/fields`] = {
        statusCode: 200,
        payload: madeUpCard()
      }
      const browser = author()

      const sent = await browser.send(
        await browser.open(`/cards/${id}/value`),
        '[data-testid="section-form"]',
        {},
        { button: 'Save and continue' }
      )

      expect(sent.response.headers.location).toBe(`/cards/${id}/send`)
    })

    test('takes an editor correcting a sent card back to its review after the last section', async () => {
      answers[`GET /playcards/${id}`].payload = madeUpCard({
        status: 'submitted'
      })
      answers[`PUT /playcards/${id}/fields`] = {
        statusCode: 200,
        payload: madeUpCard({ status: 'submitted' })
      }
      const browser = browse(server, signedIn([roles.editor]))

      const sent = await browser.send(
        await browser.open(`/cards/${id}/value`),
        '[data-testid="section-form"]',
        {},
        { button: 'Save and continue' }
      )

      expect(sent.response.headers.location).toBe(`/review/${id}`)
    })

    test('shows the backend’s problems by their fields, keeping what was sent', async () => {
      answers[`PUT /playcards/${id}/fields`] = {
        statusCode: 400,
        payload: {
          message: 'There is a problem with the card',
          problems: [
            {
              field: 'value.stats[0].label',
              message: 'Figure 1 needs its label'
            }
          ]
        }
      }
      const browser = author()

      const sent = await browser.send(
        await browser.open(`/cards/${id}/value`),
        '[data-testid="section-form"]',
        { 'value.stats[0].figure': '3 days' },
        { button: 'Save and continue' }
      )

      expect(sent.statusCode).toBe(400)
      expect(sent.$('title').text()).toMatch(/^Error: The value/)
      expect(sent.$('[data-testid="error-summary"] a').attr('href')).toBe(
        '#value-stats-0-label'
      )
      expect(sent.$('#value-stats-0-label-error').text()).toContain(
        'Figure 1 needs its label'
      )
      expect(sent.$('#value-stats-0-figure').val()).toBe('3 days')
    })

    test('says when someone else changed the card first, saving nothing', async () => {
      answers[`PUT /playcards/${id}/fields`] = {
        statusCode: 409,
        payload: { message: 'Someone else', stale: true }
      }
      const browser = author()

      const sent = await browser.send(
        await browser.open(`/cards/${id}/about`),
        '[data-testid="section-form"]',
        { title: 'My change' },
        { button: 'Save and continue' }
      )

      expect(sent.statusCode).toBe(409)
      expect(sent.$('[data-testid="error-summary"]').text()).toContain(
        'Someone else changed this card after you opened it'
      )
      expect(sent.$('#title').val()).toBe('My change')
    })

    test('sends someone to the task list when the card cannot be changed', async () => {
      answers[`GET /playcards/${id}`].payload = madeUpCard({
        status: 'submitted'
      })

      const page = await author().open(`/cards/${id}/about`)

      expect(page.response.headers.location).toBe(`/cards/${id}`)
    })

    test('answers 404 for a section the card does not have', async () => {
      expect((await author().open(`/cards/${id}/nowhere`)).statusCode).toBe(404)
    })
  })

  describe('checking and sending', () => {
    test('lists what is still needed, linked, and offers no send', async () => {
      const page = await author().open(`/cards/${id}/send`)

      expect(
        page
          .$('[data-testid="missing"] a')
          .map((_i, link) => [[page.$(link).text(), page.$(link).attr('href')]])
          .get()
      ).toEqual([
        ['A line about the card is needed', `/cards/${id}/about#roleNote`],
        ['The problem is needed', `/cards/${id}/problem#problem`]
      ])
      expect(page.$('[data-testid="send-form"]')).toHaveLength(0)
      expect(page.$('[data-testid="preview-link"]').attr('href')).toBe(
        `http://localhost:3000/preview/cards/${id}`
      )
      expect(texts(page, '[data-testid="summary-list"]').join(' ')).toContain(
        'Title A made-up card Change title'
      )
    })

    test('sends a whole card, then says so on its task list', async () => {
      answers[`GET /playcards/${id}`].payload = madeUpCard({ missing: [] })
      answers[`POST /playcards/${id}/send`] = {
        statusCode: 200,
        payload: madeUpCard()
      }
      const browser = author()

      const sent = await browser.send(
        await browser.open(`/cards/${id}/send`),
        '[data-testid="send-form"]'
      )
      const after = await browser.open(`/cards/${id}`)

      expect(backend.post).toHaveBeenCalledWith(
        `/playcards/${id}/send`,
        { revision: 3 },
        { userToken: 'made-up-access-token' }
      )
      expect(sent.response.headers.location).toBe(`/cards/${id}`)
      expect(after.$('[data-testid="notification-banner"]').text()).toContain(
        'sent for review'
      )
    })

    test('shows the backend’s problems, linked to their sections', async () => {
      answers[`GET /playcards/${id}`].payload = madeUpCard({ missing: [] })
      answers[`POST /playcards/${id}/send`] = {
        statusCode: 400,
        payload: {
          problems: [{ field: 'problem', message: 'Enter the problem' }]
        }
      }
      const browser = author()

      const sent = await browser.send(
        await browser.open(`/cards/${id}/send`),
        '[data-testid="send-form"]'
      )

      expect(sent.statusCode).toBe(400)
      expect(sent.$('[data-testid="error-summary"] a').attr('href')).toBe(
        `/cards/${id}/problem#problem`
      )
    })
  })

  describe('deleting', () => {
    test('asks first, then deletes and goes back to the list', async () => {
      answers[`DELETE /playcards/${id}?revision=3`] = {
        statusCode: 204,
        payload: null
      }
      const browser = author()

      const page = await browser.open(`/cards/${id}/delete`)
      const sent = await browser.send(page, '[data-testid="delete-form"]')
      const after = await browser.open('/cards')

      expect(page.$('h1').text()).toBe('Delete A made-up card?')
      expect(sent.response.headers.location).toBe('/cards')
      expect(after.$('[data-testid="notification-banner"]').text()).toContain(
        'A made-up card is deleted'
      )
    })

    test('does not offer to delete a published card', async () => {
      answers[`GET /playcards/${id}`].payload = madeUpCard({
        status: 'published',
        change: { status: 'draft' }
      })

      const page = await author().open(`/cards/${id}/delete`)

      expect(page.response.headers.location).toBe(`/cards/${id}`)
    })
  })

  describe('discarding a change', () => {
    test('asks first, then discards it and goes back to the card', async () => {
      answers[`GET /playcards/${id}`].payload = madeUpCard({
        status: 'published',
        change: { status: 'draft' }
      })
      answers[`DELETE /playcards/${id}/change?revision=3`] = {
        statusCode: 200,
        payload: madeUpCard({ status: 'published', change: null })
      }
      const browser = author()

      const card = await browser.open(`/cards/${id}`)
      const page = await browser.open(`/cards/${id}/discard`)
      const sent = await browser.send(page, '[data-testid="discard-form"]')
      answers[`GET /playcards/${id}`].payload = madeUpCard({
        status: 'published',
        change: null
      })
      const after = await browser.open(`/cards/${id}`)

      expect(card.$('[data-testid="discard-link"]').attr('href')).toBe(
        `/cards/${id}/discard`
      )
      expect(page.$('h1').text()).toBe('Discard the change to A made-up card?')
      expect(sent.response.headers.location).toBe(`/cards/${id}`)
      expect(after.$('[data-testid="notification-banner"]').text()).toContain(
        'The change is discarded'
      )
      expect(after.$('[data-testid="discard-link"]')).toHaveLength(0)
    })

    test('is not offered for a change with an editor, nor for a card with no change', async () => {
      for (const card of [
        madeUpCard({ status: 'published', change: { status: 'submitted' } }),
        madeUpCard({ status: 'published' }),
        madeUpCard()
      ]) {
        answers[`GET /playcards/${id}`].payload = card
        const browser = author()

        const page = await browser.open(`/cards/${id}`)
        const confirm = await browser.open(`/cards/${id}/discard`)

        expect(page.$('[data-testid="discard-link"]')).toHaveLength(0)
        expect(confirm.response.headers.location).toBe(`/cards/${id}`)
      }
    })

    test('says so when someone else changed the card first', async () => {
      answers[`GET /playcards/${id}`].payload = madeUpCard({
        status: 'published',
        change: { status: 'draft' }
      })
      answers[`DELETE /playcards/${id}/change?revision=3`] = {
        statusCode: 409,
        payload: { message: 'Made-up stale', stale: true }
      }
      const browser = author()

      const sent = await browser.send(
        await browser.open(`/cards/${id}/discard`),
        '[data-testid="discard-form"]'
      )

      expect(sent.response.statusCode).toBe(409)
      expect(sent.$('[data-testid="error-summary"]').text()).toContain(
        'Someone else changed this card'
      )
    })
  })

  describe('history', () => {
    const events = [
      {
        action: 'sent',
        who: 'Test Author',
        at: '2026-01-02T10:00:00.000Z',
        revision: 4
      },
      {
        action: 'returned',
        who: null,
        at: '2026-01-02T09:00:00.000Z',
        revision: 3,
        comments: 'Made-up comments'
      }
    ]

    test('shows each step in plain words, newest first', async () => {
      answers[`GET /playcards/${id}/events`].payload = events

      const page = await author().open(`/cards/${id}/history`)

      expect(page.$('[data-testid="app-heading-caption"]').text()).toBe(
        'A made-up card'
      )
      expect(texts(page, '[data-testid="history"] tbody tr')).toEqual([
        '2 January 2026 at 10:00 Test Author Sent it for review',
        '2 January 2026 at 09:00 Someone no longer here Returned it with comments Made-up comments'
      ])
    })

    test('an admin reads it without opening the card', async () => {
      answers[`GET /playcards/${id}/events`].payload = events

      const page = await browse(server, signedIn()).open(`/cards/${id}/history`)

      expect(page.statusCode).toBe(200)
      expect(backend.get).not.toHaveBeenCalledWith(
        `/playcards/${id}`,
        expect.anything()
      )
    })
  })
})
