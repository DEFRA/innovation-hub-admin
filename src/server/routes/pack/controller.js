import Boom from '@hapi/boom'
import Joi from 'joi'

import { config } from '#/config/config.js'
import { ask, read } from './backend.js'
import {
  anchorAfter,
  controlsFor,
  pressed,
  problemsFor,
  valuesFrom
} from './fields.js'

// Shown after the redirect that follows a step
export const noticeKey = 'packNotice'

const kind = Joi.string()
  .pattern(/^[A-Za-z]{1,50}$/)
  .required()
const key = Joi.string()
  .pattern(/^[a-z0-9-]{1,100}$/)
  .required()

const notFound = () => {
  throw Boom.notFound()
}
/** Checks an address's parts, a page with others not being there. */
export const params = (schema) => ({
  validate: { params: Joi.object(schema), failAction: notFound }
})
const onEntry = params({ kind, key })
const onChange = params({ kind, key, id: Joi.string().guid().required() })

// A page of the pack with everything in it is far under this
const longForm = { payload: { maxBytes: 2 * 1000 * 1000 } }

const entryUrl = ({ kind: ofKind, key: ofKey }) => `/pack/${ofKind}/${ofKey}`
const backendUrl = ({ kind: ofKind, key: ofKey }) =>
  `/pack/entries/${ofKind}/${ofKey}`
const readerUrl = (path) => new URL(path, config.get('frontendUrl')).href

/** Each page that shows the entry, as readers see it and with the draft in it. */
const pagesFor = ({ pages }, { kind: ofKind, key: ofKey }) =>
  pages.map((path) => ({
    path,
    href: readerUrl(path),
    previewHref: readerUrl(`${path}?preview=${ofKind}/${ofKey}`)
  }))

// --- Finding an entry --------------------------------------------------------------------------

export const findController = {
  async handler(request, h) {
    const ask1 = (value) => (typeof value === 'string' ? value : '')
    const q = ask1(request.query.q).trim().slice(0, 200)
    const ofKind = ask1(request.query.kind)
    if (ofKind && kind.validate(ofKind).error) throw Boom.notFound()

    const query = new URLSearchParams({
      ...(q && { q }),
      ...(ofKind && { kind: ofKind })
    })
    const [kinds, editing] = await Promise.all([
      ask(request, 'get', `/pack/entries?${query}`),
      read(request, '/content/editing')
    ])
    if (!kinds.ok) throw Boom.notFound()
    const [notice] = request.yar.flash(noticeKey)
    const [one] = ofKind ? kinds.payload : []
    const count = kinds.payload.reduce(
      (sum, { entries }) => sum + entries.length,
      0
    )

    return h.view('pack/find', {
      pageTitle: one ? one.name : 'Edit the rest of the pack',
      notice,
      editing,
      q,
      one,
      kinds: kinds.payload,
      count
    })
  }
}

// --- An entry's form ---------------------------------------------------------------------------

async function showEntry(request, h, { refused, sent } = {}) {
  const entry = await read(request, backendUrl(request.params))
  // After a check found problems, each is shown by its field
  const problems =
    refused?.problems ??
    (request.query.problems !== undefined && entry.draft
      ? (await read(request, `${backendUrl(request.params)}/draft/check`))
          .problems
      : [])
  const { errors, errorList } = problemsFor(problems)
  const [notice] = request.yar.flash(noticeKey)

  return h
    .view('pack/entry', {
      pageTitle: `${refused || errorList.length ? 'Error: ' : ''}${entry.title}`,
      entry,
      notice: refused ? undefined : notice,
      base: entryUrl(request.params),
      pages: pagesFor(entry, request.params),
      controls: controlsFor(entry.fields, errors, sent),
      errorList:
        refused && errorList.length === 0
          ? [{ text: refused.message }]
          : errorList
    })
    .code(refused?.statusCode ?? 200)
}

export const entryController = {
  options: onEntry,
  handler: (request, h) => showEntry(request, h)
}

const revisionFrom = (payload) => {
  const revision = Number(payload?.revision)
  if (!Number.isInteger(revision)) throw Boom.badRequest()
  return revision
}

/** The body the backend takes for a pressed button. */
export const savedBy = (button, payload) => ({
  revision: revisionFrom(payload),
  values: valuesFrom(payload),
  ...(['add', 'remove', 'up', 'down', 'clear'].includes(button.type) && {
    action: { type: button.type, path: button.path }
  })
})

/** The address of a file's page, for the field whose button was pressed. */
export const fileUrl = (base, { path, index, part }) =>
  `${base}/file?${new URLSearchParams({ target: path, ...(part && { index, part }) })}`

export const saveController = {
  options: { ...onEntry, ...longForm },
  async handler(request, h) {
    const button = pressed(request.payload)
    if (!button) throw Boom.badRequest()
    const saved = await ask(
      request,
      'put',
      `${backendUrl(request.params)}/draft`,
      {
        ...savedBy(button, request.payload),
        seen: String(request.payload.seen ?? '')
      }
    )
    if (!saved.ok) {
      // What was typed is shown again, over what is there now, to save or leave
      return showEntry(request, h, {
        refused: saved.stale
          ? {
              ...saved,
              message:
                'Someone else changed this after you opened it. What you typed is below and is not saved. Saving it now replaces theirs'
            }
          : saved,
        sent: valuesFrom(request.payload)
      })
    }

    const base = entryUrl(request.params)
    if (button.type === 'check') return h.redirect(`${base}/check`)
    if (button.type === 'file') return h.redirect(fileUrl(base, button))
    if (button.type === 'save') {
      request.yar.flash(
        noticeKey,
        saved.payload.draft ? 'Draft saved' : 'Nothing has changed'
      )
    }
    return h.redirect(`${base}${anchorAfter(button, saved.payload.fields)}`)
  }
}

// --- Checking and publishing -------------------------------------------------------------------

async function showCheck(request, h, refused) {
  const url = backendUrl(request.params)
  const entry = await read(request, url)
  const base = entryUrl(request.params)
  if (!entry.draft) return h.redirect(base)
  const checked = await read(request, `${url}/draft/check`)
  const problems = refused?.problems ?? checked.problems
  const { errorList, errors } = problemsFor(problems, `${base}?problems`)

  return h
    .view('pack/check', {
      pageTitle: `${errorList.length || refused ? 'Error: ' : ''}Check ${entry.title}`,
      entry,
      base,
      checked,
      pages: pagesFor(entry, request.params),
      // The box about captions is on this page, and everything else on the form
      noSpeechError: errors.noSpeech,
      errorList: errors.noSpeech
        ? [{ text: errors.noSpeech, href: '#noSpeech' }]
        : refused && errorList.length === 0
          ? [{ text: refused.message }]
          : errorList
    })
    .code(refused?.statusCode ?? 200)
}

export const checkController = {
  options: onEntry,
  handler: (request, h) => showCheck(request, h)
}

const published =
  'Published. Readers see it on their next page. You can undo it from its history'

export const publishController = {
  options: onEntry,
  async handler(request, h) {
    const answer = await ask(
      request,
      'post',
      `${backendUrl(request.params)}/publish`,
      {
        revision: revisionFrom(request.payload),
        noSpeech: request.payload.noSpeech === 'yes'
      }
    )
    if (!answer.ok) return showCheck(request, h, answer)
    request.yar.flash(noticeKey, published)
    return h.redirect(entryUrl(request.params))
  }
}

export const discardController = {
  options: onEntry,
  async handler(request, h) {
    const answer = await ask(
      request,
      'delete',
      `${backendUrl(request.params)}/draft?revision=${revisionFrom(request.payload)}`
    )
    if (!answer.ok) return showCheck(request, h, answer)
    request.yar.flash(noticeKey, 'Draft discarded')
    return h.redirect(`/pack?kind=${request.params.kind}`)
  }
}

export const keepController = {
  options: onEntry,
  async handler(request, h) {
    const answer = await ask(
      request,
      'post',
      `${backendUrl(request.params)}/draft/keep`,
      { revision: revisionFrom(request.payload) }
    )
    return answer.ok
      ? h.redirect(`${entryUrl(request.params)}/check`)
      : showCheck(request, h, answer)
  }
}

// --- Adding, moving and removing ---------------------------------------------------------------

async function showNew(request, h, { name = '', refused } = {}) {
  const found = await ask(
    request,
    'get',
    `/pack/entries?kind=${request.params.kind}`
  )
  const [of] = found.ok ? found.payload : []
  if (!of?.open) throw Boom.notFound()
  const error = refused?.problems?.[0]?.message ?? refused?.message
  const title = `Add ${/^[aeiou]/.test(of.one) ? 'an' : 'a'} ${of.one}`

  return h
    .view('pack/new', {
      pageTitle: `${error ? 'Error: ' : ''}${title}`,
      title,
      of,
      name,
      error
    })
    .code(refused?.statusCode ?? 200)
}

export const newController = {
  options: params({ kind }),
  handler: (request, h) => showNew(request, h)
}

export const startController = {
  options: params({ kind }),
  async handler(request, h) {
    const name = String(request.payload?.name ?? '').trim()
    const answer = name
      ? await ask(request, 'post', '/pack/entries', {
          kind: request.params.kind,
          name
        })
      : { ok: false, statusCode: 400, message: 'Enter what to call it' }
    return answer.ok
      ? h.redirect(entryUrl(answer.payload))
      : showNew(request, h, { name, refused: answer })
  }
}

export const moveController = {
  options: onEntry,
  async handler(request, h) {
    const direction = request.payload?.direction
    if (!['up', 'down'].includes(direction)) throw Boom.badRequest()
    const answer = await ask(
      request,
      'post',
      `${backendUrl(request.params)}/move`,
      { direction }
    )
    if (!answer.ok) return showEntry(request, h, { refused: answer })
    request.yar.flash(noticeKey, `Moved ${direction}, and published`)
    return h.redirect(entryUrl(request.params))
  }
}

async function showRemove(request, h, refused) {
  const entry = await read(request, backendUrl(request.params))
  if (!entry.open || !entry.published) throw Boom.notFound()
  return h
    .view('pack/remove', {
      pageTitle: `${refused ? 'Error: ' : ''}Remove ${entry.title}`,
      entry,
      base: entryUrl(request.params),
      usedBy: entry.usedBy.map(usedHref),
      errorList: refused ? [{ text: refused.message }] : []
    })
    .code(refused?.statusCode ?? 200)
}

// A playcard is changed on its own pages
const usedHref = (used) => ({
  ...used,
  href: used.kind === 'experiment' ? '/review' : entryUrl(used)
})

export const removeFormController = {
  options: onEntry,
  handler: (request, h) => showRemove(request, h)
}

export const removeController = {
  options: onEntry,
  async handler(request, h) {
    const answer = await ask(
      request,
      'post',
      `${backendUrl(request.params)}/remove`,
      {}
    )
    if (!answer.ok) return showRemove(request, h, answer)
    request.yar.flash(
      noticeKey,
      'Removed, and published. Undo it from its history'
    )
    return h.redirect(`${entryUrl(request.params)}/history`)
  }
}

// --- History -----------------------------------------------------------------------------------

const actions = {
  changed: 'Changed',
  added: 'Added',
  removed: 'Removed',
  restored: 'Brought back as it was',
  moved: 'Moved in its list',
  'renamed-with': 'Changed with the name of something it uses'
}
const described = (change) => ({ ...change, words: actions[change.action] })

export const historyController = {
  options: onEntry,
  async handler(request, h) {
    const changes = await read(request, `${backendUrl(request.params)}/history`)
    const [notice] = request.yar.flash(noticeKey)
    const [latest] = changes
    return h.view('pack/history', {
      pageTitle: 'History',
      title: latest?.title ?? 'This entry',
      notice,
      base: entryUrl(request.params),
      isThere: latest?.action !== 'removed',
      changes: changes.map(described)
    })
  }
}

async function showChange(request, h, refused) {
  const change = await read(
    request,
    `${backendUrl(request.params)}/history/${request.params.id}`
  )
  return h
    .view('pack/change', {
      pageTitle: `${refused ? 'Error: ' : ''}${change.title}: one change`,
      change: described(change),
      base: entryUrl(request.params),
      errorList: refused ? [{ text: refused.message }] : []
    })
    .code(refused?.statusCode ?? 200)
}

export const changeController = {
  options: onChange,
  handler: (request, h) => showChange(request, h)
}

export const restoreController = {
  options: onChange,
  async handler(request, h) {
    const state = request.payload?.state
    if (!['before', 'after'].includes(state)) throw Boom.badRequest()
    const answer = await ask(
      request,
      'post',
      `${backendUrl(request.params)}/history/${request.params.id}/restore`,
      { state }
    )
    return answer.ok
      ? h.redirect(`${entryUrl(request.params)}/check`)
      : showChange(request, h, answer)
  }
}
