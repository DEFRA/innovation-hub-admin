import Boom from '@hapi/boom'
import Joi from 'joi'

import { config } from '#/config/config.js'
import {
  filterNames,
  filterWords
} from '#/server/common/helpers/filter-lists.js'
import { getBackendClient } from '#/server/common/helpers/backend-client.js'
import {
  answerSections,
  idParams,
  loadCard,
  previewUrl,
  statusTag,
  titleOf,
  token
} from '#/server/routes/cards/controller.js'
import { isSent } from '#/server/routes/cards/form.js'

/**
 * Review (FR-016 to FR-021): an editor reads the cards sent for review, returns one with comments
 * or places it, chooses its drawing and approves it, which publishes it.
 */

// Shown after the redirect that follows returning or placing a card
export const noticeKey = 'reviewNotice'

export const reviewUrl = (id, rest = '') => `/review/${id}${rest}`
const readerUrl = (path) => new URL(path, config.get('frontendUrl')).href
const drawingUrl = (address) => `/review/drawings/${address.split('/').pop()}`

export const staleMessage =
  'Someone else changed this card after you opened it, so nothing was done. Open it again to see their changes'

export async function backendGet(request, path, what) {
  const { statusCode, payload } = await getBackendClient().get(
    path,
    token(request)
  )
  if (statusCode !== 200) {
    throw Boom.badGateway(`The backend could not give ${what}: ${statusCode}`)
  }
  return payload
}

export const cardRow = (card) => ({
  ...card,
  title: titleOf(card),
  statusTag: statusTag(card)
})

// --- The list --------------------------------------------------------------------------------

/** The cards waiting for review, oldest first, then the published ones. */
export const listController = {
  async handler(request, h) {
    const [waiting, published, authoring] = await Promise.all([
      backendGet(request, '/playcards?status=submitted', 'the cards sent'),
      backendGet(request, '/playcards?status=published', 'the published cards'),
      backendGet(request, '/content/authoring', 'whether cards can be approved')
    ])
    const [notice] = request.yar.flash(noticeKey)

    return h.view('review/list', {
      pageTitle: 'Review cards',
      notice,
      authoringOn: authoring.on,
      // The cards an editor could still give a value, for each filter of "Find an idea"
      without: config.get('findAnIdeaEnabled')
        ? filterNames.map((filter) => ({
            href: `/review/without/${filter}`,
            text: `Cards with no ${filterWords[filter].one}`
          }))
        : [],
      waiting: waiting.map(cardRow),
      published: published
        .map(cardRow)
        .sort((a, b) => (a.number ?? 0) - (b.number ?? 0))
    })
  }
}

// --- One card --------------------------------------------------------------------------------

/** Where the card is placed, in words, from the areas' places. */
function placeText(card, places) {
  if (!card.placement) return undefined
  const { area, group, position } = card.placement
  const place = places.find((each) => each.area === area)
  const name = place?.name ?? area
  const inGroup = place?.groups?.[group]
  if (!inGroup) return name
  const before = inGroup.entries[position - 1]
  return `${name}, in ${inGroup.name}, ${before ? `after ${before.title}` : 'first'}`
}

const onPlacePage = ['placement', 'illustration', 'area', 'people', 'connected']

/** The card's people and connected ideas, in words, from the pack's lists. */
function viewsText(card, views) {
  const lanes = new Map(views.people.map((lane) => [lane.key, lane]))
  const ideas = new Map(views.ideas.map((idea) => [idea.number, idea]))
  const people = (card.placement?.people ?? [])
    .map((key) => lanes.get(key))
    .filter(Boolean)
    .map((lane) => `${lane.name} (${lane.people.join(', ')})`)
  const connected = (card.placement?.connected ?? [])
    .map((number) => ideas.get(number))
    .filter(Boolean)
    .map(({ number, title }) => `${number} ${title}`)
  return {
    people: people.length ? people.join('; ') : 'None chosen',
    connected: connected.length ? connected.join('; ') : 'None chosen'
  }
}

/** The card's values for the filters of "Find an idea", in words, from the lists. */
function valueRows(card, lists) {
  return lists.map(({ filter, values }) => {
    const named = new Map(values.map((value) => [value.key, value]))
    const chosen = (card.values?.[filter] ?? [])
      .map((key) => named.get(key))
      .filter(Boolean)
      .map(({ name, retired }) => (retired ? `${name} (no longer used)` : name))
    return {
      key: filterWords[filter].list,
      value: chosen.length ? chosen.join('; ') : 'None chosen',
      actions: [
        {
          href: reviewUrl(card.id, '/values'),
          text: 'Change',
          visuallyHiddenText: `its ${filterWords[filter].list.toLowerCase()}`
        }
      ]
    }
  })
}

async function showCard(request, h, card, { problems = [], stale } = {}) {
  const [places, drawings, authoring, views, lists] = await Promise.all([
    backendGet(request, '/playcards/areas', 'the areas'),
    backendGet(request, '/playcards/illustrations', 'the drawings'),
    backendGet(request, '/content/authoring', 'whether cards can be approved'),
    backendGet(request, '/playcards/views', 'the pack’s other views'),
    config.get('findAnIdeaEnabled')
      ? backendGet(request, '/filters', 'the filter lists')
      : undefined
  ])
  const drawing = drawings.find(({ path }) => path === card.illustration)
  const sent = isSent(card)
  const canApprove =
    sent && authoring.on && Boolean(card.placement && card.illustration)

  const errorList = [
    ...(stale ? [{ text: staleMessage, href: reviewUrl(card.id) }] : []),
    ...problems.map(({ field, message }) => ({
      text: message,
      href: onPlacePage.includes(field)
        ? reviewUrl(card.id, '/place')
        : `/cards/${card.id}`
    }))
  ]
  const [notice] = request.yar.flash(noticeKey)

  return h
    .view('review/card', {
      pageTitle: `${errorList.length ? 'Error: ' : ''}Review / ${titleOf(card)}`,
      card,
      cardTitle: titleOf(card),
      statusTag: statusTag(card),
      notice,
      errorList,
      sent,
      authoringOn: authoring.on,
      canApprove,
      previewHref: previewUrl(card.id),
      place: placeText(card, places),
      views: viewsText(card, views),
      valueRows:
        lists && (sent || card.status === 'published')
          ? valueRows(card, lists)
          : undefined,
      drawing: drawing && { src: drawingUrl(drawing.address) },
      sections: answerSections(card)
    })
    .code(stale ? 409 : errorList.length ? 400 : 200)
}

/** The card to review: its preview, place, drawing and answers, and what can be done next. */
export const cardController = {
  options: idParams(),
  async handler(request, h) {
    return showCard(request, h, await loadCard(request))
  }
}

// --- Return ----------------------------------------------------------------------------------

function showReturn(h, card, { comments = '', error, stale } = {}) {
  const errorList = [
    ...(stale ? [{ text: staleMessage, href: reviewUrl(card.id) }] : []),
    ...(error ? [{ text: error, href: '#comments' }] : [])
  ]
  return h
    .view('review/return', {
      pageTitle: `${errorList.length ? 'Error: ' : ''}Return ${titleOf(card)}`,
      card,
      cardTitle: titleOf(card),
      comments,
      error,
      errorList
    })
    .code(stale ? 409 : error ? 400 : 200)
}

/** Asks for the comments the author will see with the card. */
export const returnFormController = {
  options: idParams(),
  async handler(request, h) {
    const card = await loadCard(request)
    return isSent(card) ? showReturn(h, card) : h.redirect(reviewUrl(card.id))
  }
}

const mostComments = 2000

export const returnController = {
  options: idParams(),
  async handler(request, h) {
    const card = await loadCard(request)
    if (!isSent(card)) {
      return h.redirect(reviewUrl(card.id))
    }
    const comments = (request.payload?.comments ?? '').replace(/\r\n/g, '\n')
    if (comments.trim() === '') {
      return showReturn(h, card, {
        comments,
        error: 'Enter your comments for the author'
      })
    }
    if (comments.length > mostComments) {
      return showReturn(h, card, {
        comments,
        error: `Your comments must be ${mostComments.toLocaleString('en-GB')} characters or fewer`
      })
    }

    const { statusCode, payload } = await getBackendClient().post(
      `/playcards/${card.id}/return`,
      { revision: Number(request.payload?.revision), comments },
      token(request)
    )
    if (statusCode === 200) {
      request.yar.flash(
        noticeKey,
        `${titleOf(card)} is returned to its author with your comments`
      )
      return h.redirect('/review')
    }
    if (statusCode === 409 && payload?.stale) {
      return showReturn(h, card, { comments, stale: true })
    }
    if (statusCode === 409) {
      return h.redirect(reviewUrl(card.id))
    }
    throw Boom.badGateway(`The backend did not return the card: ${statusCode}`)
  }
}

// --- Place -----------------------------------------------------------------------------------

/** A place's value in the form: its area, then its group and position in a themes area. */
const placeValue = ({ area, group, position }) =>
  [area, group, position].filter((part) => part !== undefined).join(':')

function parsePlace(value) {
  const [area, group, position] = (value ?? '').split(':')
  if (!/^[a-z0-9-]{1,64}$/.test(area ?? '')) return undefined
  const number = (text) =>
    text !== undefined && /^\d{1,3}$/.test(text) ? Number(text) : undefined
  return { area, group: number(group), position: number(position) }
}

/** The places an editor can choose: each area that takes a card, and each place in a group. */
function placeChoices(places) {
  return places
    .filter((place) => !place.refused)
    .map((place) => ({
      name: place.name,
      key: place.area,
      choices: place.groups
        ? place.groups.flatMap((group, index) =>
            [undefined, ...group.entries].map((entry, position) => ({
              value: placeValue({ area: place.area, group: index, position }),
              text: entry
                ? `In ${group.name}, after ${entry.title}`
                : `In ${group.name}, first`
            }))
          )
        : [
            {
              value: placeValue({ area: place.area }),
              text:
                place.role === 'flavour'
                  ? `As a flavour of ${place.name}, after the others`
                  : `As a card in ${place.name}, after the others`
            }
          ]
    }))
}

/** A drawing's name: the cards that use it, or its file's name if none does yet. */
function drawingName({ path, usedBy }) {
  return usedBy.length > 0
    ? usedBy
        .map(({ number, title }) => [number, title].filter(Boolean).join(' '))
        .join('; ')
    : `${path
        .split('/')
        .pop()
        .replace(/\.svg$/, '')}, not used by a card yet`
}

async function showPlace(
  request,
  h,
  card,
  { chosen, problems = [], stale } = {}
) {
  const [places, drawings, views] = await Promise.all([
    backendGet(request, '/playcards/areas', 'the areas'),
    backendGet(request, '/playcards/illustrations', 'the drawings'),
    backendGet(request, '/playcards/views', 'the pack’s other views')
  ])
  const published = card.status === 'published'
  const current = chosen ?? {
    place: card.placement ? placeValue(card.placement) : undefined,
    illustration: card.illustration,
    people: card.placement?.people ?? [],
    connected: (card.placement?.connected ?? []).map(String)
  }
  const errorFor = (field) =>
    problems.find((problem) => problem.field === field)?.message

  const choices = placeChoices(places)
  // A published card in an area that takes no new cards, such as a fixed layout or a full hub,
  // can keep its place there
  const where = published && card.placement && placeValue(card.placement)
  const keepPlace =
    where &&
    !choices.some((area) =>
      area.choices.some((choice) => choice.value === where)
    )
      ? where
      : undefined
  // The first radio takes the id the error summary links to
  const areas = choices.map((area, index) => ({
    ...area,
    idPrefix: index === 0 && !keepPlace ? 'place' : `place-${area.key}`
  }))
  const placeError = errorFor('area')
  const illustrationError = errorFor('illustration')
  const peopleError = errorFor('people')
  const connectedError = errorFor('connected')
  const errorList = [
    ...(stale ? [{ text: staleMessage, href: reviewUrl(card.id) }] : []),
    ...(placeError ? [{ text: placeError, href: '#place' }] : []),
    ...(illustrationError
      ? [{ text: illustrationError, href: '#illustration' }]
      : []),
    ...(peopleError ? [{ text: peopleError, href: '#people' }] : []),
    ...(connectedError ? [{ text: connectedError, href: '#connected' }] : [])
  ]

  return h
    .view('review/place', {
      pageTitle: `${errorList.length ? 'Error: ' : ''}Place ${titleOf(card)}`,
      card,
      cardTitle: titleOf(card),
      published,
      keepPlace,
      chosenPlace: current.place,
      areas,
      fixed: places.filter((place) => place.refused),
      drawings: drawings.map((drawing) => ({
        value: drawing.path,
        src: drawingUrl(drawing.address),
        checked: drawing.path === current.illustration,
        name: drawingName(drawing)
      })),
      placeError,
      illustrationError,
      people: {
        items: views.people.map((lane) => ({
          value: lane.key,
          text: lane.name,
          hint: lane.people.length
            ? `Inspired by ${lane.people.join(', ')}`
            : undefined
        })),
        values: current.people,
        error: peopleError
      },
      connected: {
        items: views.ideas
          .filter(({ number }) => number !== card.number)
          .map(({ number, title }) => ({
            value: String(number),
            text: `${number} ${title}`
          })),
        values: current.connected,
        error: connectedError
      },
      errorList
    })
    .code(stale ? 409 : errorList.length ? 400 : 200)
}

/** Where the card goes in the pack, and its drawing. */
export const placeFormController = {
  options: idParams(),
  async handler(request, h) {
    const card = await loadCard(request)
    if (!isSent(card) && card.status !== 'published') {
      return h.redirect(reviewUrl(card.id))
    }
    return showPlace(request, h, card)
  }
}

export const placeController = {
  options: idParams(),
  async handler(request, h) {
    const card = await loadCard(request)
    if (!isSent(card) && card.status !== 'published') {
      return h.redirect(reviewUrl(card.id))
    }
    // A checkbox sends its value once for each one checked: none, one or a list
    const checked = (name) => [request.payload?.[name] ?? []].flat()
    const chosen = {
      place: request.payload?.place,
      illustration: request.payload?.illustration,
      people: checked('people'),
      connected: checked('connected')
    }
    const place = parsePlace(chosen.place)
    const problems = [
      ...(place
        ? []
        : [{ field: 'area', message: 'Choose where the card goes' }]),
      ...(chosen.illustration
        ? []
        : [{ field: 'illustration', message: 'Choose its illustration' }])
    ]
    if (problems.length > 0) {
      return showPlace(request, h, card, { chosen, problems })
    }

    const { statusCode, payload } = await getBackendClient().put(
      `/playcards/${card.id}/placement`,
      {
        revision: Number(request.payload?.revision),
        area: place.area,
        ...(place.group !== undefined && { group: place.group }),
        ...(place.position !== undefined && { position: place.position }),
        illustration: chosen.illustration,
        people: chosen.people,
        connected: chosen.connected.map(Number)
      },
      token(request)
    )
    if (statusCode === 200) {
      request.yar.flash(
        noticeKey,
        card.status === 'published'
          ? `${titleOf(card)} is published in its new place`
          : `${titleOf(card)} is placed. Approve it when you are ready`
      )
      return h.redirect(reviewUrl(card.id))
    }
    if (statusCode === 400) {
      return showPlace(request, h, card, {
        chosen,
        problems: payload?.problems ?? [
          { field: 'area', message: payload?.message }
        ]
      })
    }
    if (statusCode === 409 && payload?.stale) {
      return showPlace(request, h, card, { chosen, stale: true })
    }
    if (statusCode === 409) {
      return showCard(request, h, card, {
        problems: [{ field: 'card', message: payload?.message }]
      })
    }
    throw Boom.badGateway(`The backend did not place the card: ${statusCode}`)
  }
}

// --- Approve ---------------------------------------------------------------------------------

/** Approves the card, which publishes it, then says so with links to see it. */
export const approveController = {
  options: idParams(),
  async handler(request, h) {
    const card = await loadCard(request)
    const { statusCode, payload } = await getBackendClient().post(
      `/playcards/${card.id}/approve`,
      { revision: Number(request.payload?.revision) },
      token(request)
    )

    if (statusCode === 200) {
      return h.view('review/approved', {
        pageTitle: `${titleOf(payload)} is published`,
        cardTitle: titleOf(payload),
        pageHref: readerUrl(payload.path),
        areaHref: readerUrl(`/area/${payload.placement.area}`)
      })
    }
    if (statusCode === 400) {
      return showCard(request, h, card, { problems: payload?.problems ?? [] })
    }
    if (statusCode === 409 && payload?.stale) {
      return showCard(request, h, card, { stale: true })
    }
    if (statusCode === 409) {
      return showCard(request, h, card, {
        problems: [{ field: 'card', message: payload?.message }]
      })
    }
    throw Boom.badGateway(`The backend did not approve the card: ${statusCode}`)
  }
}

// --- Hide and show -------------------------------------------------------------------------

function showVisibility(h, card, hiding, { stale } = {}) {
  const errorList = stale
    ? [{ text: staleMessage, href: reviewUrl(card.id) }]
    : []
  const action = hiding ? 'Hide' : 'Show'
  return h
    .view('review/visibility', {
      pageTitle: `${stale ? 'Error: ' : ''}${action} ${titleOf(card)}`,
      card,
      cardTitle: titleOf(card),
      hiding,
      errorList
    })
    .code(stale ? 409 : 200)
}

/**
 * Hiding a published card from readers, or showing a hidden one again (FR-032), each after a
 * confirmation page. Either publishes a new version of the pack at once.
 */
const visibility = (hiding) => {
  const action = hiding ? 'hide' : 'show'
  return {
    form: {
      options: idParams(),
      async handler(request, h) {
        return showVisibility(h, await loadCard(request), hiding)
      }
    },
    send: {
      options: idParams(),
      async handler(request, h) {
        const card = await loadCard(request)
        const { statusCode, payload } = await getBackendClient().post(
          `/playcards/${card.id}/${action}`,
          { revision: Number(request.payload?.revision) },
          token(request)
        )

        if (statusCode === 200) {
          request.yar.flash(
            noticeKey,
            hiding
              ? `${titleOf(payload)} is hidden: readers no longer see it`
              : `${titleOf(payload)} is shown to readers again`
          )
          return h.redirect(reviewUrl(card.id))
        }
        if (statusCode === 409 && payload?.stale) {
          return showVisibility(h, card, hiding, { stale: true })
        }
        if (statusCode === 409 || statusCode === 400) {
          return showCard(request, h, card, {
            problems: payload?.problems ?? [
              { field: 'card', message: payload?.message }
            ]
          })
        }
        throw Boom.badGateway(
          `The backend did not ${action} the card: ${statusCode}`
        )
      }
    }
  }
}

const hiding = visibility(true)
const showing = visibility(false)
export const hideFormController = hiding.form
export const hideController = hiding.send
export const showFormController = showing.form
export const showController = showing.send

// --- Drawings --------------------------------------------------------------------------------

/**
 * A drawing opened on its own can run nothing: no sources but inline styles, which SVG needs,
 * and the sandbox stops script whatever the file holds. As the reader's site does for media.
 */
export const drawingContentSecurityPolicy =
  "default-src 'none'; style-src 'unsafe-inline'; sandbox"

// Blankie, which sets the site's policy, only does so for HTML, so this route sets its own on
// every answer, errors included
function addDrawingPolicy(request, h) {
  const { response } = request
  const headers = response.isBoom ? response.output.headers : response.headers
  headers['content-security-policy'] = drawingContentSecurityPolicy
  return h.continue
}

/** One of the pack's drawings, from the backend, for the place page to show. */
export const drawingController = {
  options: {
    plugins: { blankie: false },
    ext: { onPreResponse: { method: addDrawingPolicy } },
    cache: { privacy: 'private', expiresIn: 60 * 60 * 1000 },
    validate: {
      params: Joi.object({
        name: Joi.string()
          .pattern(/^[0-9a-f]{64}\.svg$/)
          .required()
      }),
      failAction: () => {
        throw Boom.notFound()
      }
    }
  },
  async handler(request, h) {
    const { statusCode, text } = await getBackendClient().get(
      `/playcards/illustrations/${request.params.name}`,
      token(request)
    )
    if (statusCode === 404) {
      throw Boom.notFound()
    }
    if (statusCode !== 200 || text === undefined) {
      throw Boom.badGateway(
        `The backend did not give the drawing: ${statusCode}`
      )
    }
    return h.response(text).type('image/svg+xml')
  }
}
