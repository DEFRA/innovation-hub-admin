import Boom from '@hapi/boom'
import Joi from 'joi'

import { getBackendClient } from '#/server/common/helpers/backend-client.js'

// Shown after the redirect that follows a change to the list
const changedKey = 'organisationsChanged'

const userToken = (request) => ({
  userToken: request.auth.artifacts.accessToken
})

async function fromBackend(request, path, what) {
  const { statusCode, payload } = await getBackendClient().get(
    path,
    userToken(request)
  )
  if (statusCode !== 200) {
    throw Boom.badGateway(`The backend could not list ${what}: ${statusCode}`)
  }
  return payload
}

const withError = (page, error) =>
  error ? { ...page, pageTitle: `Error: ${page.pageTitle}`, error } : page

// --- An author's or editor's own organisation -----------------------------------------------

const choosePage = { pageTitle: 'Choose your organisation' }

async function showChoice(request, h, { value, error } = {}) {
  const [{ organisation }, organisations] = await Promise.all([
    fromBackend(request, '/people/me/organisation', 'your organisation'),
    fromBackend(request, '/organisations', 'organisations')
  ])
  return h
    .view(
      'organisations/choose',
      withError({ ...choosePage, organisation, organisations, value }, error)
    )
    .code(error ? 400 : 200)
}

/**
 * Asks an author or editor which organisation they write for, before their first card. Once it is
 * chosen, the page says which it is: only an admin can change it.
 */
export const chooseController = {
  handler: (request, h) => showChoice(request, h)
}

export const chosenController = {
  async handler(request, h) {
    const { value: organisationId, error } = Joi.string()
      .guid()
      .required()
      .validate(request.payload?.organisationId)
    if (error) {
      return showChoice(request, h, { error: 'Choose your organisation' })
    }

    const { statusCode } = await getBackendClient().put(
      '/people/me/organisation',
      { organisationId },
      userToken(request)
    )
    if (statusCode === 400) {
      return showChoice(request, h, {
        error: 'Choose your organisation from the list'
      })
    }
    if (statusCode !== 200 && statusCode !== 409) {
      throw Boom.badGateway(
        `The backend did not set the organisation: ${statusCode}`
      )
    }
    // Chosen now, or already: either way the page says which it is
    return h.redirect(statusCode === 200 ? '/cards' : '/organisation')
  }
}

// --- The admins' list ------------------------------------------------------------------------

const listPage = { pageTitle: 'Organisations' }

async function showList(request, h, { name, error } = {}) {
  const organisations = await fromBackend(
    request,
    '/organisations?retired=true',
    'organisations'
  )
  const [changed] = request.yar.flash(changedKey)
  return h
    .view(
      'organisations/list',
      withError({ ...listPage, organisations, changed, name }, error)
    )
    .code(error ? 400 : 200)
}

/** The organisations authors choose from, with a form to add one. */
export const listController = {
  handler: (request, h) => showList(request, h)
}

const nameError = (statusCode, payload) =>
  statusCode === 400 || statusCode === 409 ? payload?.message : undefined

export const addController = {
  async handler(request, h) {
    const name = request.payload?.name ?? ''
    if (!name.trim()) {
      return showList(request, h, {
        name,
        error: 'Enter the organisation’s name'
      })
    }

    const { statusCode, payload } = await getBackendClient().post(
      '/organisations',
      { name },
      userToken(request)
    )
    const error = nameError(statusCode, payload)
    if (error) {
      return showList(request, h, { name, error })
    }
    if (statusCode !== 201) {
      throw Boom.badGateway(
        `The backend did not add the organisation: ${statusCode}`
      )
    }

    request.yar.flash(changedKey, `${payload.name} added`)
    return h.redirect('/organisations')
  }
}

const idParams = {
  validate: {
    params: Joi.object({ id: Joi.string().guid().required() }),
    failAction: () => {
      throw Boom.notFound()
    }
  }
}

async function showOrganisation(request, h, { name, error } = {}) {
  const organisations = await fromBackend(
    request,
    '/organisations?retired=true',
    'organisations'
  )
  const organisation = organisations.find(({ id }) => id === request.params.id)
  if (!organisation) {
    throw Boom.notFound()
  }
  return h
    .view(
      'organisations/show',
      withError(
        {
          pageTitle: `Change ${organisation.name}`,
          organisation,
          name: name ?? organisation.name
        },
        error
      )
    )
    .code(error ? 400 : 200)
}

/** One organisation: rename it, or retire it or bring it back. */
export const showController = {
  options: idParams,
  handler: (request, h) => showOrganisation(request, h)
}

const changes = {
  rename: (payload) => ({ name: payload.name ?? '' }),
  retire: () => ({ retired: true }),
  restore: () => ({ retired: false })
}

export const changeController = {
  options: idParams,
  async handler(request, h) {
    const change = changes[request.payload?.action]
    if (!change) {
      throw Boom.badRequest()
    }
    const update = change(request.payload)
    if (update.name !== undefined && !update.name.trim()) {
      return showOrganisation(request, h, {
        name: update.name,
        error: 'Enter the organisation’s name'
      })
    }

    const { statusCode, payload } = await getBackendClient().put(
      `/organisations/${request.params.id}`,
      update,
      userToken(request)
    )
    const error = nameError(statusCode, payload)
    if (error) {
      return showOrganisation(request, h, { name: update.name, error })
    }
    if (statusCode === 404) {
      throw Boom.notFound()
    }
    if (statusCode !== 200) {
      throw Boom.badGateway(
        `The backend did not change the organisation: ${statusCode}`
      )
    }

    const outcome = {
      rename: 'renamed',
      retire: 'retired',
      restore: 'brought back'
    }[request.payload.action]
    request.yar.flash(changedKey, `${payload.name} ${outcome}`)
    return h.redirect('/organisations')
  }
}
