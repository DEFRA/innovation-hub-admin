import Boom from '@hapi/boom'
import Joi from 'joi'

import { getBackendClient } from '#/server/common/helpers/backend-client.js'
import {
  filterNames,
  filterWords
} from '#/server/common/helpers/filter-lists.js'

// Shown after the redirect that follows a change to a list
const changedKey = 'filtersChanged'

const userToken = (request) => ({
  userToken: request.auth.artifacts.accessToken
})

const params = (schema) => ({
  validate: {
    params: Joi.object(schema),
    failAction: () => {
      throw Boom.notFound()
    }
  }
})
const filter = Joi.string()
  .valid(...filterNames)
  .required()
const key = Joi.string()
  .pattern(/^[a-z0-9-]{1,64}$/)
  .required()

async function readLists(request) {
  const { statusCode, payload } = await getBackendClient().get(
    '/filters',
    userToken(request)
  )
  if (statusCode !== 200) {
    throw Boom.badGateway(
      `The backend could not give the filter lists: ${statusCode}`
    )
  }
  return payload
}

/** `failed`: the list a new value was refused by, with the name typed and the reason. */
async function showLists(request, h, failed) {
  const lists = await readLists(request)
  const [changed] = request.yar.flash(changedKey)
  const pageTitle = 'Filter lists'

  return h
    .view('filters/list', {
      pageTitle: failed ? `Error: ${pageTitle}` : pageTitle,
      changed,
      errorList: failed
        ? [{ text: failed.error, href: `#name-${failed.filter}` }]
        : [],
      lists: lists.map((list) => ({
        ...list,
        ...filterWords[list.filter],
        ...(failed?.filter === list.filter && {
          name: failed.name,
          error: failed.error
        })
      }))
    })
    .code(failed ? 400 : 200)
}

/** The four lists, each with its values in order and a form to add one. */
export const listController = {
  handler: (request, h) => showLists(request, h)
}

const nameError = (statusCode, payload) =>
  statusCode === 400 || statusCode === 409 ? payload?.message : undefined
const noName = 'Enter a name'

export const addController = {
  options: params({ filter }),
  async handler(request, h) {
    const list = request.params.filter
    const name = request.payload?.name ?? ''
    if (!name.trim()) {
      return showLists(request, h, { filter: list, name, error: noName })
    }

    const { statusCode, payload } = await getBackendClient().post(
      `/filters/${list}/values`,
      { name },
      userToken(request)
    )
    const error = nameError(statusCode, payload)
    if (error) {
      return showLists(request, h, { filter: list, name, error })
    }
    if (statusCode !== 201) {
      throw Boom.badGateway(`The backend did not add the value: ${statusCode}`)
    }

    request.yar.flash(changedKey, `${payload.name} added`)
    return h.redirect('/filters')
  }
}

async function showValue(request, h, { name, error } = {}) {
  const lists = await readLists(request)
  const { values } = lists.find((list) => list.filter === request.params.filter)
  const index = values.findIndex((each) => each.key === request.params.key)
  if (index === -1) {
    throw Boom.notFound()
  }
  const value = values[index]
  const title = `Change ${value.name}`

  return h
    .view('filters/show', {
      pageTitle: error ? `Error: ${title}` : title,
      words: filterWords[request.params.filter],
      value,
      place: index + 1,
      of: values.length,
      name: name ?? value.name,
      error
    })
    .code(error ? 400 : 200)
}

/** One value: rename it, move it, or retire it or bring it back. */
export const showController = {
  options: params({ filter, key }),
  handler: (request, h) => showValue(request, h)
}

const actions = {
  rename: { change: ({ name }) => ({ name: name ?? '' }), done: 'renamed' },
  up: { change: () => ({ move: 'up' }), done: 'moved up' },
  down: { change: () => ({ move: 'down' }), done: 'moved down' },
  retire: { change: () => ({ retired: true }), done: 'retired' },
  restore: { change: () => ({ retired: false }), done: 'brought back' }
}

export const changeController = {
  options: params({ filter, key }),
  async handler(request, h) {
    const sent = request.payload?.action
    const action = Object.hasOwn(actions, sent) && actions[sent]
    if (!action) {
      throw Boom.badRequest()
    }
    const change = action.change(request.payload)
    if (change.name !== undefined && !change.name.trim()) {
      return showValue(request, h, { name: change.name, error: noName })
    }

    const { statusCode, payload } = await getBackendClient().put(
      `/filters/${request.params.filter}/values/${request.params.key}`,
      change,
      userToken(request)
    )
    const error = nameError(statusCode, payload)
    if (error) {
      return showValue(request, h, { name: change.name, error })
    }
    if (statusCode === 404) {
      throw Boom.notFound()
    }
    if (statusCode !== 200) {
      throw Boom.badGateway(
        `The backend did not change the value: ${statusCode}`
      )
    }

    request.yar.flash(changedKey, `${payload.name} ${action.done}`)
    return h.redirect('/filters')
  }
}
