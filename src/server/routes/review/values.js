import Boom from '@hapi/boom'
import Joi from 'joi'

import { getBackendClient } from '#/server/common/helpers/backend-client.js'
import {
  filterNames,
  filterWords
} from '#/server/common/helpers/filter-lists.js'
import {
  idParams,
  loadCard,
  titleOf,
  token
} from '#/server/routes/cards/controller.js'
import { isSent } from '#/server/routes/cards/form.js'
import {
  backendGet,
  cardRow,
  noticeKey,
  reviewUrl,
  staleMessage
} from './controller.js'

/**
 * What a card is about, for the filters of "Find an idea" (spec 005, FR-014 to FR-018): an editor
 * chooses its values from the lists admins keep, at review or once it is published.
 */

const missionFields = ['mission', 'secondMission']

const canSet = (card) => isSent(card) || card.status === 'published'

/** The card's values in the form's shape: the two missions are asked for apart. */
function answersOf(card) {
  const {
    group = [],
    theme = [],
    mission = [],
    status = []
  } = card.values ?? {}
  return {
    group,
    theme,
    mission: mission[0],
    secondMission: mission[1],
    status: status[0]
  }
}

function answersFrom(payload) {
  // A checkbox sends its value once for each one checked: none, one or a list
  const checked = (name) => [payload?.[name] ?? []].flat()
  // "None" sends an empty value
  const chosen = (name) => payload?.[name] || undefined
  return {
    group: checked('group'),
    theme: checked('theme'),
    mission: chosen('mission'),
    secondMission: chosen('secondMission'),
    status: chosen('status')
  }
}

function missionProblem({ mission, secondMission }) {
  if (secondMission && !mission) {
    return { field: 'mission', message: 'Choose its main mission' }
  }
  if (secondMission && secondMission === mission) {
    return {
      field: 'secondMission',
      message: 'Choose a different second mission, or none'
    }
  }
  return undefined
}

async function showValues(
  request,
  h,
  card,
  { answers = answersOf(card), problems = [], stale } = {}
) {
  const lists = await backendGet(request, '/filters', 'the filter lists')
  // A value no longer used is offered only to a card that has it, to keep or take off
  const itemsFor = (filter) =>
    lists
      .find((list) => list.filter === filter)
      .values.filter(
        ({ key, retired }) => !retired || card.values?.[filter]?.includes(key)
      )
      .map(({ key, name, retired }) => ({
        value: key,
        text: name,
        ...(retired && { hint: 'No longer used. Readers do not see it.' })
      }))
  const errorFor = (field) =>
    problems.find((problem) => problem.field === field)?.message
  const oneOf = (name, items, none) => ({
    name,
    value: answers[name] ?? '',
    error: errorFor(name),
    items: items.length > 0 ? [...items, { value: '', text: none }] : []
  })
  const anyOf = (name) => ({
    name,
    values: answers[name],
    error: errorFor(name),
    items: itemsFor(name)
  })

  const errorList = [
    ...(stale ? [{ text: staleMessage, href: reviewUrl(card.id) }] : []),
    ...problems.map(({ field, message }) => ({
      text: message,
      href: `#${field}`
    }))
  ]

  return h
    .view('review/values', {
      pageTitle: `${errorList.length ? 'Error: ' : ''}How readers find ${titleOf(card)}`,
      card,
      cardTitle: titleOf(card),
      published: card.status === 'published',
      group: anyOf('group'),
      theme: anyOf('theme'),
      mission: oneOf('mission', itemsFor('mission'), 'No mission'),
      secondMission: oneOf(
        'secondMission',
        itemsFor('mission'),
        'No second mission'
      ),
      status: oneOf('status', itemsFor('status'), 'No status'),
      errorList
    })
    .code(stale ? 409 : errorList.length ? 400 : 200)
}

export const valuesFormController = {
  options: idParams(),
  async handler(request, h) {
    const card = await loadCard(request)
    return canSet(card)
      ? showValues(request, h, card)
      : h.redirect(reviewUrl(card.id))
  }
}

export const valuesController = {
  options: idParams(),
  async handler(request, h) {
    const card = await loadCard(request)
    if (!canSet(card)) {
      return h.redirect(reviewUrl(card.id))
    }
    const answers = answersFrom(request.payload)
    const problem = missionProblem(answers)
    if (problem) {
      return showValues(request, h, card, { answers, problems: [problem] })
    }

    const { statusCode, payload } = await getBackendClient().put(
      `/playcards/${card.id}/values`,
      {
        revision: Number(request.payload?.revision),
        group: answers.group,
        theme: answers.theme,
        mission: missionFields.map((name) => answers[name]).filter(Boolean),
        status: [answers.status].filter(Boolean)
      },
      token(request)
    )
    if (statusCode === 200) {
      request.yar.flash(
        noticeKey,
        card.status === 'published'
          ? `Readers now find ${titleOf(card)} by what you chose`
          : `What ${titleOf(card)} is about is saved`
      )
      return h.redirect(reviewUrl(card.id))
    }
    if (statusCode === 400) {
      return showValues(request, h, card, {
        answers,
        problems: payload?.problems ?? [
          { field: 'group', message: payload?.message }
        ]
      })
    }
    if (statusCode === 409 && payload?.stale) {
      return showValues(request, h, card, { answers, stale: true })
    }
    if (statusCode === 409) {
      return h.redirect(reviewUrl(card.id))
    }
    throw Boom.badGateway(
      `The backend did not set the card's values: ${statusCode}`
    )
  }
}

/** The published cards with no value for a filter, for an editor to work through (FR-018). */
export const withoutController = {
  options: {
    validate: {
      params: Joi.object({
        filter: Joi.string()
          .valid(...filterNames)
          .required()
      }),
      failAction: () => {
        throw Boom.notFound()
      }
    }
  },
  async handler(request, h) {
    const { filter } = request.params
    const cards = await backendGet(
      request,
      `/playcards/without/${filter}`,
      'the cards without a value'
    )
    return h.view('review/without', {
      pageTitle: `Published cards with no ${filterWords[filter].one}`,
      words: filterWords[filter],
      cards: cards.map(cardRow)
    })
  }
}
