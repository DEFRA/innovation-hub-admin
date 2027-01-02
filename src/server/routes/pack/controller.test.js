import { Readable } from 'node:stream'

import { load } from 'cheerio'

import { config } from '#/config/config.js'
import { createServer } from '#/server/server.js'
import { getBackendClient } from '#/server/common/helpers/backend-client.js'
import { roles } from '#/server/plugins/auth.js'
import { signedIn } from '#/test-helpers/auth.js'
import { browse } from '#/test-helpers/browser.js'

vi.mock('#/server/common/helpers/backend-client.js', () => ({
  getBackendClient: vi.fn()
}))

const id = '00000000-0000-4000-8000-0000000000aa'
const url = '/pack/entries/theme/made-up'
const at = '2027-01-02T10:00:00.000Z'

// One made-up field of every type, as the backend describes them
const fields = [
  {
    type: 'text',
    path: 'name',
    label: 'Name',
    needed: true,
    value: 'Made-up <b>'
  },
  {
    type: 'text',
    path: 'about',
    label: 'About',
    needed: false,
    value: 'A\nB',
    long: true,
    limit: 4000
  },
  {
    type: 'prose',
    path: 'body',
    label: 'Body',
    needed: true,
    value: '[[video: media/a.mp4]]',
    limit: 20000,
    hint: 'A hint',
    markers: [{ marker: '[[video: media/a.mp4]]', means: 'shows a video here' }]
  },
  { type: 'number', path: 'score', label: 'Score', needed: true, value: '2.5' },
  { type: 'yesno', path: 'big', label: 'Big', needed: false, value: true },
  {
    type: 'choice',
    path: 'team',
    label: 'Team',
    needed: false,
    value: 'b',
    options: ['a', 'b'].map((value) => ({ value, text: `Team ${value}` }))
  },
  {
    type: 'choice',
    path: 'idea',
    label: 'Idea',
    needed: true,
    value: '7',
    options: [1, 2, 3, 4, 5, 6, 7].map((n) => ({
      value: `${n}`,
      text: `Idea ${n}`
    }))
  },
  {
    type: 'group',
    path: 'image',
    label: 'Image',
    needed: false,
    canClear: true,
    fields: [
      {
        type: 'media',
        path: 'image.src',
        label: 'Src',
        needed: true,
        value: 'media/images/a.png',
        accepts: ['png'],
        canClear: false
      },
      {
        type: 'description',
        path: 'image.alt',
        label: 'Description',
        needed: true,
        value: '',
        decoration: true
      }
    ]
  },
  {
    type: 'list',
    path: 'points',
    label: 'Points',
    needed: true,
    one: 'Point',
    canAdd: true,
    items: [0, 1].map((n) => ({
      path: `points[${n}]`,
      label: `Point ${n + 1}`,
      canRemove: true,
      canMove: true,
      fields: [
        {
          type: 'text',
          path: `points[${n}].text`,
          label: 'Text',
          needed: true,
          value: `p${n}`
        }
      ]
    }))
  }
]
const entry = {
  kind: 'theme',
  key: 'made-up',
  kindName: 'Investment themes',
  one: 'theme',
  open: true,
  title: 'A made-up theme',
  published: true,
  pages: ['/assess/themes'],
  place: 1,
  of: 2,
  usedBy: [],
  revision: 3,
  seen: 'made-up-form',
  draft: { at, by: 'Test Editor', isNew: false, changedSince: false },
  fields,
  editing: true
}
const checked = {
  problems: [],
  warnings: ['A video is taken out or changed'],
  changes: [{ label: 'Name', before: 'Old', after: 'New' }],
  silentVideos: ['media/a.mp4'],
  changedSince: false,
  revision: 3
}
const kindsList = [
  {
    kind: 'theme',
    name: 'Investment themes',
    one: 'theme',
    open: true,
    ordered: true,
    entries: [
      {
        kind: 'theme',
        key: 'made-up',
        title: 'A made-up theme',
        pages: [],
        draft: { at, by: 'Test Editor' }
      }
    ]
  },
  {
    kind: 'page',
    name: 'Page text',
    one: 'page',
    open: false,
    ordered: false,
    entries: []
  }
]
const change = {
  id,
  action: 'changed',
  title: 'A made-up theme',
  at,
  by: 'Test Editor',
  canRestoreBefore: true,
  canRestoreAfter: true,
  changes: checked.changes
}

describe('editing the rest of the pack', () => {
  let server
  let backend
  let answers

  beforeAll(async () => {
    config.set('editThePackEnabled', true)
    server = await createServer()
    await server.initialize()
  })
  afterAll(async () => {
    config.set('editThePackEnabled', false)
    await server.stop({ timeout: 0 })
  })

  beforeEach(() => {
    answers = {
      'get /pack/entries': kindsList,
      'get /content/editing': {
        on: true,
        authoring: true,
        since: at,
        by: { name: 'An Admin' }
      },
      [`get ${url}`]: entry,
      [`get ${url}/draft/check`]: checked,
      [`get ${url}/history`]: [change],
      [`get ${url}/history/${id}`]: change,
      [`put ${url}/draft`]: entry
    }
    const answer = (method) => async (path) => {
      const found = answers[`${method} ${path.split('?')[0]}`]
      if (found?.statusCode) return found
      return found === undefined && method === 'get'
        ? { statusCode: 404, payload: null }
        : { statusCode: 200, payload: found }
    }
    backend = {
      get: vi.fn(answer('get')),
      put: vi.fn(answer('put')),
      post: vi.fn(answer('post')),
      delete: vi.fn(answer('delete')),
      stream: vi.fn()
    }
    getBackendClient.mockReturnValue(backend)
  })

  const editor = () => browse(server, signedIn([roles.editor]))
  const admin = () => browse(server, signedIn([roles.admin]))
  /** Posts only these values, with the person's own CSRF token. */
  async function post(person, to, values) {
    const { $ } = await person.open('/pack/theme/made-up')
    const crumb = $('[name=crumb]').first().val()
    const form = load(
      `<form action="${to}"><input name="crumb" value="${crumb}"></form>`
    )
    return person.send({ $: form }, 'form', values)
  }
  const refuse = (statusCode, message, more) => ({
    statusCode,
    payload: { message, ...more }
  })
  const form = { revision: '3', seen: 'made-up-form', name: 'New' }

  test('the home page and the content page link to it', async () => {
    expect((await editor().open('/')).$('a[href="/pack"]')).toHaveLength(1)
    answers['get /content/versions'] = []
    answers['get /content/imports'] = []
    const { $ } = await admin().open('/content')
    expect($('[data-testid=copy-link]')).toHaveLength(1)
    expect($('[data-testid=import-link]')).toHaveLength(0)
  })

  test('finds entries by kind and by words, and says what has a draft', async () => {
    const all = await editor().open('/pack')
    expect(all.$('[data-testid=kinds] a').first().text()).toBe(
      'Investment themes'
    )

    const { $ } = await editor().open('/pack?q=made')
    expect(backend.get).toHaveBeenCalledWith(
      '/pack/entries?q=made',
      expect.anything()
    )
    expect($('[data-testid=count]').text()).toBe('1 place has “made”.')
    expect($('[data-testid=entries]').text()).toContain(
      'has a draft by Test Editor'
    )
  })

  test('draws every type of field with its answer, escaped', async () => {
    const { $ } = await editor().open('/pack/theme/made-up')

    expect($('#name').val()).toBe('Made-up <b>')
    expect($('#about').val()).toBe('A\nB')
    expect($('#score').val()).toBe('2.5')
    expect($('#big').attr('checked')).toBeDefined()
    expect($('[name=team]:checked').val()).toBe('b')
    expect($('select#idea option:selected').val()).toBe('7')
    expect($('#image-src img').attr('src')).toBe(
      '/pack/files?path=media%2Fimages%2Fa.png'
    )
    expect($('[name="image.alt#decoration"]').attr('checked')).toBeDefined()
    expect($('[name="points[1].text"]').val()).toBe('p1')
    expect($('[name=revision]').val()).toBe('3')
    // Enter in a field presses the first button, so that one saves
    expect(
      $('[data-testid=entry-form] button[type=submit]').first().val()
    ).toBe('save')
    const buttons = $('button[name=do]')
      .map((_i, el) => $(el).val())
      .get()
    expect(buttons).toEqual(
      expect.arrayContaining([
        'add:points',
        'remove:points[0]',
        'down:points[0]',
        'up:points[1]',
        'clear:image',
        'file:image.src',
        'file:body#0#captions'
      ])
    )
    expect(buttons).not.toContain('up:points[0]')
  })

  test.each([
    ['save', '/pack/theme/made-up', undefined],
    ['check', '/pack/theme/made-up/check', undefined],
    [
      'add:points',
      '/pack/theme/made-up#points-1-item',
      { type: 'add', path: 'points' }
    ],
    [
      'remove:points[1]',
      '/pack/theme/made-up#points',
      { type: 'remove', path: 'points[1]' }
    ],
    [
      'file:body#0#captions',
      '/pack/theme/made-up/file?target=body&index=0&part=captions',
      undefined
    ]
  ])('%s saves what was typed, then goes on', async (pressed, to, action) => {
    const { response } = await post(editor(), '/pack/theme/made-up', {
      ...form,
      do: pressed
    })

    expect(backend.put).toHaveBeenCalledWith(
      `${url}/draft`,
      {
        revision: 3,
        seen: 'made-up-form',
        values: { name: 'New' },
        ...(action && { action })
      },
      expect.anything()
    )
    expect(response.statusCode).toBe(302)
    expect(response.headers.location).toBe(to)
  })

  test('keeps what was typed when someone else saved first', async () => {
    answers[`put ${url}/draft`] = refuse(409, 'Stale', { stale: true })
    const { response, $ } = await post(editor(), '/pack/theme/made-up', form)

    expect(response.statusCode).toBe(409)
    expect($('#name').val()).toBe('New')
    expect($('[data-testid=error-summary]').text()).toContain('is not saved')
  })

  test('shows each problem by its field', async () => {
    answers[`get ${url}/draft/check`] = {
      ...checked,
      problems: [{ field: 'points[0].text', message: 'Enter text' }]
    }
    const check = await editor().open('/pack/theme/made-up/check')
    expect(
      check.$('a[href="/pack/theme/made-up?problems#points-0-text"]').text()
    ).toBe('Enter text')
    expect(check.$('[data-testid=publish-form]')).toHaveLength(0)

    const { $ } = await editor().open('/pack/theme/made-up?problems')
    expect($('#points-0-text-error').text()).toContain('Enter text')
  })

  test('checks a change with its previews, and publishes it', async () => {
    const { $ } = await editor().open('/pack/theme/made-up/check')
    expect($('[data-testid=change]').text()).toContain('Old')
    expect($('[data-testid=previews] a').attr('href')).toMatch(
      /\/assess\/themes\?preview=theme\/made-up$/
    )
    expect($('[name=noSpeech]')).toHaveLength(1)

    const { response } = await post(editor(), '/pack/theme/made-up/publish', {
      revision: '3',
      noSpeech: 'yes'
    })
    expect(backend.post).toHaveBeenCalledWith(
      `${url}/publish`,
      { revision: 3, noSpeech: true },
      expect.anything()
    )
    expect(response.headers.location).toBe('/pack/theme/made-up')

    answers[`post ${url}/publish`] = refuse(400, 'A video has no captions', {
      problems: [{ field: 'noSpeech', message: 'Add captions' }]
    })
    const refused = await post(editor(), '/pack/theme/made-up/publish', {
      revision: '3'
    })
    expect(refused.$('#noSpeech-error').text()).toContain('Add captions')
  })

  test('cannot publish while editing is off', async () => {
    answers[`get ${url}`] = { ...entry, editing: false }
    const { $ } = await editor().open('/pack/theme/made-up/check')
    expect($('[data-testid=editing-off]')).toHaveLength(1)
    expect($('[data-testid=publish-form]')).toHaveLength(0)
  })

  test('keeps or discards a draft, adds, moves and removes', async () => {
    const person = editor()
    await post(person, '/pack/theme/made-up/keep', { revision: '3' })
    expect(backend.post).toHaveBeenCalledWith(
      `${url}/draft/keep`,
      { revision: 3 },
      expect.anything()
    )
    await post(person, '/pack/theme/made-up/discard', { revision: '3' })
    expect(backend.delete).toHaveBeenCalledWith(
      `${url}/draft?revision=3`,
      expect.anything()
    )
    await post(person, '/pack/theme/made-up/move', { direction: 'down' })
    expect(backend.post).toHaveBeenCalledWith(
      `${url}/move`,
      { direction: 'down' },
      expect.anything()
    )

    answers['post /pack/entries'] = { kind: 'theme', key: 'another' }
    const added = await post(person, '/pack/new/theme', { name: 'Another' })
    expect(added.response.headers.location).toBe('/pack/theme/another')
    expect(
      (await post(person, '/pack/new/theme', { name: ' ' })).response.statusCode
    ).toBe(400)

    const removed = await post(person, '/pack/theme/made-up/remove', {})
    expect(removed.response.headers.location).toBe(
      '/pack/theme/made-up/history'
    )

    answers[`get ${url}`] = {
      ...entry,
      usedBy: [
        {
          kind: 'page',
          key: 'made-up-page',
          title: 'A page',
          kindName: 'Page text'
        }
      ]
    }
    const { $ } = await person.open('/pack/theme/made-up/remove')
    expect($('[data-testid=used-by] a').attr('href')).toBe(
      '/pack/page/made-up-page'
    )
    expect($('[data-testid=remove-form]')).toHaveLength(0)
  })

  test('shows its history, and makes a draft from an earlier one', async () => {
    const { $ } = await editor().open('/pack/theme/made-up/history')
    expect($('[data-testid=history]').text()).toContain(
      'Changed by Test Editor'
    )
    const one = await editor().open(`/pack/theme/made-up/history/${id}`)
    expect(one.$('[data-testid=change]').text()).toContain('New')
    const { response } = await post(
      editor(),
      `/pack/theme/made-up/history/${id}`,
      { state: 'before' }
    )
    expect(response.headers.location).toBe('/pack/theme/made-up/check')
  })

  test('uploads a file, follows its scan, and comes back to its field', async () => {
    answers['post /pack/uploads'] = {
      uploadId: id,
      uploadUrl: '/upload-and-scan/x',
      maxFileSize: 50_000_000,
      accepts: ['png']
    }
    const person = editor()
    const { $ } = await person.open('/pack/theme/made-up/file?target=image.src')
    expect($('[data-testid=upload-form]').attr('action')).toBe(
      '/upload-and-scan/x'
    )
    expect($('#file').attr('accept')).toBe('.png')
    expect(
      (await person.open('/pack/uploaded')).response.headers.location
    ).toBe(`/pack/uploads/${id}`)

    const upload = {
      entry: { kind: 'theme', key: 'made-up' },
      target: { path: 'image.src' }
    }
    answers[`get /pack/uploads/${id}`] = { ...upload, status: 'waiting' }
    expect(
      (await person.open(`/pack/uploads/${id}`)).$(
        '[data-testid=upload-waiting]'
      )
    ).toHaveLength(1)
    answers[`get /pack/uploads/${id}`] = {
      ...upload,
      status: 'failed',
      message: 'The file is empty'
    }
    expect(
      (await person.open(`/pack/uploads/${id}`))
        .$('[data-testid=upload-failed]')
        .text()
    ).toBe('The file is empty.')
    answers[`get /pack/uploads/${id}`] = { ...upload, status: 'done' }
    expect(
      (await person.open(`/pack/uploads/${id}`)).response.headers.location
    ).toBe('/pack/theme/made-up#image-src')
  })

  test('shows a file with a policy that lets it run nothing', async () => {
    backend.stream.mockResolvedValue({
      statusCode: 200,
      contentType: 'image/svg+xml',
      body: Readable.from(['<svg/>'], { objectMode: false })
    })
    const { response } = await editor().open(
      '/pack/files?path=media/images/a.svg'
    )
    expect(response.headers['content-security-policy']).toContain('sandbox')
    expect(response.payload).toBe('<svg/>')
    expect(
      (await editor().open('/pack/files?path=media/../imports/a.zip')).response
        .statusCode
    ).toBe(404)
  })

  test('a card’s other parts are saved in its change', async () => {
    const parts = `/playcards/${id}/parts`
    answers[`get ${parts}`] = {
      id,
      title: 'A made-up card',
      kept: [],
      revision: 3,
      fields,
      problems: []
    }
    answers[`put ${parts}`] = answers[`get ${parts}`]
    const { $ } = await editor().open(`/review/${id}/parts`)
    expect($('#name')).toHaveLength(1)
    const { response } = await post(editor(), `/review/${id}/parts`, {
      ...form,
      do: 'file:image.src'
    })
    expect(response.headers.location).toBe(
      `/pack/experiment/${id}/file?target=image.src`
    )
    answers[`put ${parts}`] = refuse(409, 'Start a change of this card first')
    const refused = await post(editor(), `/review/${id}/parts`, form)
    expect(refused.$('[data-testid=error-summary]').text()).toContain(
      'Start a change'
    )
  })

  test('an admin switches editing on and downloads a copy, and imports are closed', async () => {
    answers['get /content/editing'] = { on: false, authoring: false }
    const person = admin()
    expect(
      (await person.open('/content/editing')).$('[data-testid=authoring-first]')
    ).toHaveLength(1)
    answers['get /content/editing'] = { on: false, authoring: true }
    expect(
      (await person.open('/content/editing')).$('[data-testid=switch-form]')
    ).toHaveLength(1)
    const { response } = await person.send(
      await person.open('/content/editing'),
      '#switch'
    )
    expect(response.statusCode).toBe(302)

    answers['get /content/editing'] = {
      on: true,
      authoring: true,
      since: at,
      by: { name: 'An Admin' }
    }
    expect(
      (await person.open('/content/editing'))
        .$('[data-testid=editing-on]')
        .text()
    ).toContain('An Admin')
    expect(
      (await person.open('/content/import')).$('[data-testid=import-closed]')
    ).toHaveLength(1)

    backend.stream.mockResolvedValue({
      statusCode: 200,
      contentType: 'application/zip',
      disposition: 'attachment; filename="a.zip"',
      body: Readable.from(['PK'], { objectMode: false })
    })
    const copy = await person.open('/content/copy')
    expect(copy.response.headers['content-disposition']).toContain('a.zip')
    expect(copy.response.headers['cache-control']).toBe('no-store')
  })
})
