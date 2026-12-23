import { createServer } from '#/server/server.js'
import { getBackendClient } from '#/server/common/helpers/backend-client.js'
import { roles } from '#/server/plugins/auth.js'
import { signedIn } from '#/test-helpers/auth.js'
import { browse } from '#/test-helpers/browser.js'

vi.mock('#/server/common/helpers/backend-client.js', () => ({
  getBackendClient: vi.fn()
}))

const madeUp = {
  id: '00000000-0000-4000-8000-0000000000a1',
  name: 'Made-up Ltd',
  retired: false
}
const old = {
  id: '00000000-0000-4000-8000-0000000000a2',
  name: 'Old Ltd',
  retired: true
}

describe('#organisations routes', () => {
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
      'GET /people/me/organisation': {
        statusCode: 200,
        payload: { organisation: null }
      },
      'GET /organisations': { statusCode: 200, payload: [madeUp] },
      'GET /organisations?retired=true': {
        statusCode: 200,
        payload: [madeUp, old]
      }
    }
    const call = (method) =>
      vi.fn(async (path) => answers[`${method} ${path}`] ?? { statusCode: 500 })
    backend = { get: call('GET'), post: call('POST'), put: call('PUT') }
    getBackendClient.mockReturnValue(backend)
  })

  const errorSummary = (page) =>
    page
      .$('[data-testid="error-summary"] a')
      .map((_i, link) => page.$(link).text())
      .get()

  describe('choosing your organisation', () => {
    const author = () => browse(server, signedIn([roles.author]))

    test('offers those not retired, as radios', async () => {
      const page = await author().open('/organisation')

      expect(page.statusCode).toBe(200)
      expect(page.$('legend h1').text()).toBe('Choose your organisation')
      expect(page.$('label[for="organisation"]').text()).toBe('Made-up Ltd')
      expect(page.$('input[type="radio"]')).toHaveLength(1)
    })

    test('sets it, then goes to their cards', async () => {
      answers['PUT /people/me/organisation'] = {
        statusCode: 200,
        payload: { organisation: madeUp }
      }
      const browser = author()

      const sent = await browser.send(
        await browser.open('/organisation'),
        'form',
        {
          organisationId: madeUp.id
        }
      )

      expect(sent.statusCode).toBe(302)
      expect(sent.response.headers.location).toBe('/cards')
      expect(backend.put).toHaveBeenCalledWith(
        '/people/me/organisation',
        { organisationId: madeUp.id },
        { userToken: 'made-up-access-token' }
      )
    })

    test('asks again when none is chosen', async () => {
      const browser = author()

      const sent = await browser.send(
        await browser.open('/organisation'),
        'form'
      )

      expect(sent.statusCode).toBe(400)
      expect(sent.$('title').text()).toMatch(/^Error: Choose your organisation/)
      expect(errorSummary(sent)).toEqual(['Choose your organisation'])
      expect(sent.$('a[href="#organisation"]')).toHaveLength(1)
      expect(backend.put).not.toHaveBeenCalled()
    })

    test('says which it is once chosen', async () => {
      answers['GET /people/me/organisation'] = {
        statusCode: 200,
        payload: { organisation: madeUp }
      }

      const page = await author().open('/organisation')

      expect(page.$('[data-testid="your-organisation"]').text()).toBe(
        'You write cards for Made-up Ltd.'
      )
      expect(page.$('form')).toHaveLength(0)
    })

    test('says when there are none to choose', async () => {
      answers['GET /organisations'] = { statusCode: 200, payload: [] }

      const page = await author().open('/organisation')

      expect(page.$('[data-testid="no-organisations"]')).toHaveLength(1)
    })

    test('an admin with no other role cannot choose one', async () => {
      const page = await browse(server, signedIn()).open('/organisation')

      expect(page.statusCode).toBe(403)
    })
  })

  describe('the admins’ list', () => {
    const admin = () => browse(server, signedIn())

    test('lists every organisation, retired ones marked', async () => {
      const page = await admin().open('/organisations')

      expect(
        page
          .$('[data-testid="organisations"] tbody tr')
          .map((_i, row) => page.$(row).text().replace(/\s+/g, ' ').trim())
          .get()
      ).toEqual([
        'Made-up Ltd Offered Change Made-up Ltd',
        'Old Ltd Retired Change Old Ltd'
      ])
    })

    test('adds one, then says so', async () => {
      answers['POST /organisations'] = {
        statusCode: 201,
        payload: { ...madeUp, name: 'New Ltd' }
      }
      const browser = admin()

      const sent = await browser.send(
        await browser.open('/organisations'),
        '[data-testid="add-form"]',
        { name: 'New Ltd' }
      )
      const after = await browser.open('/organisations')

      expect(sent.response.headers.location).toBe('/organisations')
      expect(after.$('[data-testid="notification-banner"]').text()).toContain(
        'New Ltd added'
      )
    })

    test.each([
      ['no name', '', undefined, 'Enter the organisation’s name'],
      [
        'a name taken',
        'made-up ltd',
        {
          statusCode: 409,
          payload: {
            message: 'There is already an organisation called made-up ltd'
          }
        },
        'There is already an organisation called made-up ltd'
      ]
    ])('shows the problem with %s', async (_what, name, answer, message) => {
      answers['POST /organisations'] = answer
      const browser = admin()

      const sent = await browser.send(
        await browser.open('/organisations'),
        '[data-testid="add-form"]',
        { name }
      )

      expect(sent.statusCode).toBe(400)
      expect(errorSummary(sent)).toEqual([message])
      expect(sent.$('#name').val()).toBe(name)
    })

    test.each([
      [
        'renames',
        madeUp,
        '[data-testid="rename-form"]',
        { name: 'Made-up Limited' },
        { name: 'Made-up Limited' },
        'renamed'
      ],
      [
        'retires',
        madeUp,
        '[data-testid="retire-form"]',
        {},
        { retired: true },
        'retired'
      ],
      [
        'brings back',
        old,
        '[data-testid="retire-form"]',
        {},
        { retired: false },
        'brought back'
      ]
    ])('%s one', async (_what, organisation, form, values, update, outcome) => {
      answers[`PUT /organisations/${organisation.id}`] = {
        statusCode: 200,
        payload: { ...organisation, ...update }
      }
      const browser = admin()

      const sent = await browser.send(
        await browser.open(`/organisations/${organisation.id}`),
        form,
        values
      )
      const after = await browser.open('/organisations')

      expect(backend.put).toHaveBeenCalledWith(
        `/organisations/${organisation.id}`,
        update,
        { userToken: 'made-up-access-token' }
      )
      expect(sent.response.headers.location).toBe('/organisations')
      expect(after.$('[data-testid="notification-banner"]').text()).toContain(
        outcome
      )
    })

    test('answers 404 for one there is not', async () => {
      const page = await admin().open(
        '/organisations/00000000-0000-4000-8000-0000000000ff'
      )

      expect(page.statusCode).toBe(404)
    })
  })
})
