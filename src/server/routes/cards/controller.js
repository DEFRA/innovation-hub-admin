import Boom from '@hapi/boom'
import Joi from 'joi'

import { config } from '#/config/config.js'
import { getBackendClient } from '#/server/common/helpers/backend-client.js'
import { roles } from '#/server/plugins/auth.js'
import {
  controlsFor,
  fieldsFromForm,
  getAt,
  idFor,
  isEditable,
  isSent,
  sectionStatus
} from './form.js'
import { proseHint, sectionHelp } from './help.js'

// Shown after the redirect that follows sending or deleting a card
const noticeKey = 'cardsNotice'

export const token = (request) => ({
  userToken: request.auth.artifacts.accessToken
})
const cardUrl = (id, rest = '') => `/cards/${id}${rest}`
const reviewUrl = (id) => `/review/${id}`
// The card as its page will look, on the reader's site
export const previewUrl = (id) =>
  new URL(`/preview/cards/${id}`, config.get('frontendUrl')).href
export const titleOf = (card) => card.title || 'Untitled card'
const isEditor = (request) =>
  request.auth.credentials.roles.includes(roles.editor)

/** Whether this person may write the card now: its author's draft, or an editor correcting it. */
const canWrite = (request, card) =>
  isEditable(card) || (isSent(card) && isEditor(request))

const staleMessage =
  'Someone else changed this card after you opened it, so your changes were not saved. Open the card again to see theirs'

const statuses = {
  draft: { text: 'Draft' },
  submitted: { text: 'Sent for review', colour: 'cyan' },
  returned: { text: 'Returned to you', colour: 'coral' },
  published: { text: 'Published', colour: 'green' }
}

/** The card's status as a tag: a published card's change by its own status. */
export function statusTag(card) {
  if (card.hidden) {
    return { text: 'Hidden', colour: 'lavender' }
  }
  if (card.change) {
    const change = statuses[card.change.status]
    return {
      text: `Change: ${change.text.toLowerCase()}`,
      colour: change.colour
    }
  }
  return statuses[card.status]
}

const sectionStatuses = {
  'to-do': { tag: { text: 'To do', colour: 'yellow' } },
  done: { text: 'Done' },
  optional: { text: 'Optional' }
}

export async function loadCard(request) {
  const { statusCode, payload } = await getBackendClient().get(
    `/playcards/${request.params.id}`,
    token(request)
  )
  if (statusCode === 404) {
    throw Boom.notFound()
  }
  if (statusCode !== 200) {
    throw Boom.badGateway(`The backend could not find the card: ${statusCode}`)
  }
  return payload
}

export const idParams = (more = {}) => ({
  validate: {
    params: Joi.object({ id: Joi.string().guid().required(), ...more }),
    failAction: () => {
      throw Boom.notFound()
    }
  }
})

// --- Your cards ------------------------------------------------------------------------------

/** The person's own cards, newest changes first, with a button to start one. */
export const listController = {
  async handler(request, h) {
    const { statusCode, payload } = await getBackendClient().get(
      isEditor(request) ? '/playcards?author=me' : '/playcards',
      token(request)
    )
    if (statusCode !== 200) {
      throw Boom.badGateway(`The backend could not list cards: ${statusCode}`)
    }
    const [notice] = request.yar.flash(noticeKey)
    return h.view('cards/list', {
      pageTitle: 'Your cards',
      notice,
      cards: payload.map((card) => ({
        ...card,
        title: titleOf(card),
        statusTag: statusTag(card)
      }))
    })
  }
}

/** Starts a card, then shows its task list. Someone with no organisation chooses one first. */
export const startController = {
  async handler(request, h) {
    const { statusCode, payload } = await getBackendClient().post(
      '/playcards',
      undefined,
      token(request)
    )
    if (statusCode === 409) {
      return h.redirect('/organisation')
    }
    if (statusCode !== 201) {
      throw Boom.badGateway(`The backend did not start a card: ${statusCode}`)
    }
    return h.redirect(cardUrl(payload.id))
  }
}

// --- The card's task list --------------------------------------------------------------------

/** Returns the editor's comments, if the card is with its author after review. */
async function returnedComments(request, card) {
  if ((card.change?.status ?? card.status) !== 'returned') {
    return undefined
  }
  const { statusCode, payload } = await getBackendClient().get(
    `/playcards/${card.id}/events`,
    token(request)
  )
  return statusCode === 200
    ? payload.find(({ action }) => action === 'returned')?.comments
    : undefined
}

// A published card's page on the reader's site
const readerUrl = (path) => new URL(path, config.get('frontendUrl')).href

async function showCard(request, h, card, { error } = {}) {
  const editable = canWrite(request, card)
  const [notice] = request.yar.flash(noticeKey)
  const settled = card.status === 'published' && !card.change

  return h
    .view('cards/card', {
      pageTitle: `${error ? 'Error: ' : ''}${titleOf(card)}`,
      errorList: error ? [{ text: error, href: '#change' }] : [],
      card,
      settled,
      changing: Boolean(card.change) && editable,
      pageHref: card.path ? readerUrl(card.path) : undefined,
      title: titleOf(card),
      statusTag: statusTag(card),
      editable,
      correcting: editable && isSent(card),
      reviewHref: reviewUrl(card.id),
      canDelete: isEditable(card) && card.status !== 'published',
      canDiscard: canDiscard(card),
      previewHref: previewUrl(card.id),
      comments: await returnedComments(request, card),
      notice,
      tasks: card.sections.map((section) => ({
        title: section.title,
        href: editable ? cardUrl(card.id, `/${section.key}`) : undefined,
        status: sectionStatuses[sectionStatus(section, card)]
      }))
    })
    .code(error ? 409 : 200)
}

/** The card's sections, each done or not, with what can be done to the card next. */
export const cardController = {
  options: idParams(),
  async handler(request, h) {
    return showCard(request, h, await loadCard(request))
  }
}

/**
 * Starts a change of a published card (FR-024): readers keep seeing it as it is until an editor
 * approves the change.
 */
export const changeController = {
  options: idParams(),
  async handler(request, h) {
    const card = await loadCard(request)
    const { statusCode, payload } = await getBackendClient().post(
      `/playcards/${card.id}/changes`,
      { revision: Number(request.payload?.revision) },
      token(request)
    )
    if (statusCode === 201) {
      request.yar.flash(
        noticeKey,
        'You are changing the published card. Readers see it as it is until an editor approves your change.'
      )
      return h.redirect(cardUrl(card.id))
    }
    if (statusCode === 409) {
      return showCard(request, h, card, {
        error: payload?.stale ? staleMessage : payload?.message
      })
    }
    throw Boom.badGateway(`The backend did not start a change: ${statusCode}`)
  }
}

// --- One section -----------------------------------------------------------------------------

function hintFor(control) {
  switch (control.type) {
    case 'text':
      return `Up to ${control.limit} characters.`
    case 'prose':
      return proseHint(control)
    case 'texts':
      return `Up to ${control.maxItems}, each in its own box and up to ${control.limit} characters. Leave a box empty to remove it.`
    case 'stats':
      return `Up to ${control.maxItems}. Give each the figure itself, such as 3 days, and what it measures. Leave both boxes empty to remove one.`
    case 'quotes':
      return `Up to ${control.maxItems}. Give each what was said, and the role of the person who said it, not their name. Leave both boxes empty to remove one.`
    case 'findings':
      return `Up to ${control.maxItems}. Give each a title and at least one item: a figure if it has one, what was found, and where it comes from. Leave a finding empty to remove it.`
    default:
      return undefined
  }
}

// Where the summary's link for a field's problem goes: its control, or the list that holds it
function errorLink(path, cardId, sectionKey) {
  const href = `#${idFor(path)}`
  return sectionKey ? cardUrl(cardId, `/${sectionKey}${href}`) : href
}

function showSection(
  h,
  card,
  section,
  { fields, problems = [], stale, revision }
) {
  const errors = Object.fromEntries(
    problems.map(({ field, message }) => [field, message])
  )
  const errorList = [
    ...(stale
      ? [{ text: staleMessage, href: cardUrl(card.id, `/${section.key}`) }]
      : []),
    ...problems.map(({ field, message }) => ({
      text: message,
      href: errorLink(field)
    }))
  ]
  const index = card.sections.indexOf(section)
  const title = `${section.title} / ${titleOf(card)}`

  return h
    .view('cards/section', {
      pageTitle: errorList.length ? `Error: ${title}` : title,
      card,
      cardTitle: titleOf(card),
      previewHref: previewUrl(card.id),
      section,
      position: `Section ${index + 1} of ${card.sections.length}`,
      help: sectionHelp[section.key],
      revision,
      errorList,
      controls: controlsFor(section, fields, errors).map((control) => ({
        ...control,
        hint: hintFor(control)
      }))
    })
    .code(stale ? 409 : errorList.length ? 400 : 200)
}

function findSection(card, key) {
  const section = card.sections.find((candidate) => candidate.key === key)
  if (!section) {
    throw Boom.notFound()
  }
  return section
}

const sectionParams = idParams({ section: Joi.string().pattern(/^[a-z]+$/) })

/** One section of the card: what it is for, a made-up example, and its fields. */
export const sectionController = {
  options: sectionParams,
  async handler(request, h) {
    const card = await loadCard(request)
    if (!canWrite(request, card)) {
      return h.redirect(cardUrl(card.id))
    }
    const section = findSection(card, request.params.section)
    return showSection(h, card, section, {
      fields: card.fields,
      revision: card.revision
    })
  }
}

/**
 * Saves the section. "Save and continue" goes to the next section, or to checking the card after
 * the last; "Save and come back later" goes to the task list; "Save and preview" shows the card,
 * with what was just written, on the reader's site. A problem shows the section again
 * with what was sent, and saves nothing.
 */
export const saveSectionController = {
  options: sectionParams,
  async handler(request, h) {
    const card = await loadCard(request)
    if (!canWrite(request, card)) {
      return h.redirect(cardUrl(card.id))
    }
    const section = findSection(card, request.params.section)
    const fields = fieldsFromForm(section, request.payload ?? {})
    const revision = Number(request.payload?.revision)

    const { statusCode, payload } = await getBackendClient().put(
      `/playcards/${card.id}/fields`,
      { revision, fields },
      token(request)
    )

    if (statusCode === 200) {
      const next = card.sections[card.sections.indexOf(section) + 1]
      if (request.payload?.next === 'later') {
        return h.redirect(cardUrl(card.id))
      }
      if (request.payload?.next === 'preview') {
        return h.redirect(previewUrl(card.id))
      }
      // An editor correcting a sent card goes back to reviewing it after the last section
      const after = isSent(card)
        ? reviewUrl(card.id)
        : cardUrl(card.id, '/send')
      return h.redirect(next ? cardUrl(card.id, `/${next.key}`) : after)
    }
    if (statusCode === 400) {
      return showSection(h, card, section, {
        fields,
        revision,
        problems: payload?.problems ?? [
          { field: section.fields[0].path, message: payload?.message }
        ]
      })
    }
    if (statusCode === 409 && payload?.stale) {
      return showSection(h, card, section, { fields, revision, stale: true })
    }
    if (statusCode === 409) {
      return h.redirect(cardUrl(card.id))
    }
    if (statusCode === 404) {
      throw Boom.notFound()
    }
    throw Boom.badGateway(`The backend did not save the card: ${statusCode}`)
  }
}

// --- Check and send --------------------------------------------------------------------------

// An answer as plain text, one line for each item of a list
function answerText(field, value) {
  switch (field.type) {
    case 'texts':
      return value.join('\n')
    case 'stats':
      return value
        .map(({ figure, label }) => [figure, label].filter(Boolean).join(': '))
        .join('\n')
    case 'quotes':
      return value
        .map(({ text, role }) =>
          [`“${text ?? ''}”`, role].filter(Boolean).join(' ')
        )
        .join('\n')
    case 'findings':
      return value
        .map(({ title, items }) =>
          [
            title,
            ...items.map(({ figure, text, source }) =>
              [figure, text, source && `(${source})`].filter(Boolean).join(' ')
            )
          ]
            .filter(Boolean)
            .join('\n')
        )
        .join('\n\n')
    default:
      return value
  }
}

const isBlank = (value) =>
  value === undefined ||
  value === null ||
  (typeof value === 'string' && value.trim() === '') ||
  (Array.isArray(value) && value.length === 0)

function showCheck(h, card, { problems = [], stale } = {}) {
  const editable = isEditable(card)
  const sectionOf = (path) =>
    card.sections.find(({ fields }) =>
      fields.some(
        (field) => path === field.path || path.startsWith(`${field.path}[`)
      )
    )
  const labelOf = (path) =>
    card.sections
      .flatMap(({ fields }) => fields)
      .find((field) => field.path === path)?.label

  const errorList = [
    ...(stale ? [{ text: staleMessage, href: cardUrl(card.id, '/send') }] : []),
    ...problems.map(({ field, message }) => ({
      text: message,
      href: errorLink(field, card.id, sectionOf(field)?.key)
    }))
  ]

  return h
    .view('cards/send', {
      pageTitle: `${errorList.length ? 'Error: ' : ''}Check your card / ${titleOf(card)}`,
      card,
      cardTitle: titleOf(card),
      previewHref: previewUrl(card.id),
      editable,
      errorList,
      missing: card.missing.map((path) => ({
        text: `${labelOf(path)} is needed`,
        href: errorLink(path, card.id, sectionOf(path)?.key)
      })),
      sections: answerSections(card, { changeLinks: editable })
    })
    .code(stale ? 409 : errorList.length ? 400 : 200)
}

/** Every section's answers, as summary list rows, each with a link to change it if asked. */
export function answerSections(card, { changeLinks = false } = {}) {
  return card.sections.map((section) => ({
    title: section.title,
    rows: section.fields.map((field) => {
      const value = getAt(card.fields, field.path)
      return {
        key: field.label,
        value: isBlank(value) ? 'Not answered' : answerText(field, value),
        actions: changeLinks
          ? [
              {
                href: cardUrl(card.id, `/${section.key}#${idFor(field.path)}`),
                text: 'Change',
                visuallyHiddenText: field.label.toLowerCase()
              }
            ]
          : []
      }
    })
  }))
}

/** Every answer, each with a link to change it, then a button to send the card for review. */
export const checkController = {
  options: idParams(),
  async handler(request, h) {
    return showCheck(h, await loadCard(request))
  }
}

export const sendController = {
  options: idParams(),
  async handler(request, h) {
    const card = await loadCard(request)
    const { statusCode, payload } = await getBackendClient().post(
      `/playcards/${card.id}/send`,
      { revision: Number(request.payload?.revision) },
      token(request)
    )

    if (statusCode === 200) {
      request.yar.flash(
        noticeKey,
        'Your card is sent for review. An editor will read it, then publish it or return it to you with comments.'
      )
      return h.redirect(cardUrl(card.id))
    }
    if (statusCode === 400) {
      return showCheck(h, card, { problems: payload?.problems ?? [] })
    }
    if (statusCode === 409 && payload?.stale) {
      return showCheck(h, card, { stale: true })
    }
    if (statusCode === 409) {
      return h.redirect(cardUrl(card.id))
    }
    throw Boom.badGateway(`The backend did not send the card: ${statusCode}`)
  }
}

// --- Delete ----------------------------------------------------------------------------------

function showDelete(h, card, { stale } = {}) {
  return h
    .view('cards/delete', {
      pageTitle: `${stale ? 'Error: ' : ''}Delete ${titleOf(card)}`,
      card,
      cardTitle: titleOf(card),
      errorList: stale ? [{ text: staleMessage, href: cardUrl(card.id) }] : []
    })
    .code(stale ? 409 : 200)
}

const canDelete = (card) => isEditable(card) && card.status !== 'published'

/** Asks before deleting a card never published. */
export const confirmDeleteController = {
  options: idParams(),
  async handler(request, h) {
    const card = await loadCard(request)
    return canDelete(card) ? showDelete(h, card) : h.redirect(cardUrl(card.id))
  }
}

export const deleteController = {
  options: idParams(),
  async handler(request, h) {
    const card = await loadCard(request)
    if (!canDelete(card)) {
      return h.redirect(cardUrl(card.id))
    }
    const revision = Number(request.payload?.revision)
    const { statusCode, payload } = await getBackendClient().delete(
      `/playcards/${card.id}?revision=${Number.isInteger(revision) ? revision : 0}`,
      token(request)
    )

    if (statusCode === 204) {
      request.yar.flash(noticeKey, `${titleOf(card)} is deleted`)
      return h.redirect('/cards')
    }
    if (statusCode === 409 && payload?.stale) {
      return showDelete(h, card, { stale: true })
    }
    if (statusCode === 409) {
      return h.redirect(cardUrl(card.id))
    }
    throw Boom.badGateway(`The backend did not delete the card: ${statusCode}`)
  }
}

// --- Discard a change ------------------------------------------------------------------------

/** A change not with an editor can be discarded, leaving the published card as it was (FR-024). */
const canDiscard = (card) => Boolean(card.change) && isEditable(card)

function showDiscard(h, card, { stale } = {}) {
  return h
    .view('cards/discard', {
      pageTitle: `${stale ? 'Error: ' : ''}Discard the change to ${titleOf(card)}`,
      card,
      cardTitle: titleOf(card),
      errorList: stale ? [{ text: staleMessage, href: cardUrl(card.id) }] : []
    })
    .code(stale ? 409 : 200)
}

/** Asks before discarding a change. */
export const confirmDiscardController = {
  options: idParams(),
  async handler(request, h) {
    const card = await loadCard(request)
    return canDiscard(card)
      ? showDiscard(h, card)
      : h.redirect(cardUrl(card.id))
  }
}

export const discardController = {
  options: idParams(),
  async handler(request, h) {
    const card = await loadCard(request)
    if (!canDiscard(card)) {
      return h.redirect(cardUrl(card.id))
    }
    const revision = Number(request.payload?.revision)
    const { statusCode, payload } = await getBackendClient().delete(
      `/playcards/${card.id}/change?revision=${Number.isInteger(revision) ? revision : 0}`,
      token(request)
    )

    if (statusCode === 200) {
      request.yar.flash(
        noticeKey,
        'The change is discarded. Readers see the published card as it was.'
      )
      return h.redirect(cardUrl(card.id))
    }
    if (statusCode === 409 && payload?.stale) {
      return showDiscard(h, card, { stale: true })
    }
    if (statusCode === 409) {
      return h.redirect(cardUrl(card.id))
    }
    throw Boom.badGateway(
      `The backend did not discard the change: ${statusCode}`
    )
  }
}

// --- History ---------------------------------------------------------------------------------

const actions = {
  started: 'Started the card',
  saved: 'Saved changes',
  sent: 'Sent it for review',
  returned: 'Returned it with comments',
  approved: 'Published it',
  'change-started': 'Started a change',
  'change-discarded': 'Discarded a change',
  deleted: 'Deleted it',
  hidden: 'Hid it',
  shown: 'Showed it again',
  placed: 'Placed it',
  'values-set': 'Changed how readers find it',
  'carried-in': 'Carried it in from the pack'
}

/** The card's history, newest first. Admins may read it too, as may editors once it is deleted. */
export const historyController = {
  options: idParams(),
  async handler(request, h) {
    const client = getBackendClient()
    const { statusCode, payload } = await client.get(
      `/playcards/${request.params.id}/events`,
      token(request)
    )
    if (statusCode === 404) {
      throw Boom.notFound()
    }
    if (statusCode !== 200) {
      throw Boom.badGateway(
        `The backend could not read the history: ${statusCode}`
      )
    }

    const writes = request.auth.credentials.roles.some((role) =>
      [roles.author, roles.editor].includes(role)
    )
    const card = writes
      ? await client.get(`/playcards/${request.params.id}`, token(request))
      : { statusCode: 403 }
    const title = card.statusCode === 200 ? titleOf(card.payload) : 'A card'

    return h.view('cards/history', {
      pageTitle: `History / ${title}`,
      cardTitle: title,
      cardHref:
        card.statusCode === 200 ? cardUrl(request.params.id) : undefined,
      events: payload.map((event) => ({
        ...event,
        what: actions[event.action] ?? event.action
      }))
    })
  }
}
