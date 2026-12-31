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

// --- A person's organisation, changed by an admin (FR-014) ----------------------------------

// The last search and the people it found, kept in the session, so the email is never in a URL:
// request logs record URLs, and must not hold personal data. The backend audits each search.
const peopleKey = 'organisationPeople'
const personChangedKey = 'personOrganisationChanged'

const emailSchema = Joi.string().trim().email().required()

const peoplePage = {
  pageTitle: 'Change a person’s organisation',
  heading: 'Change a person’s organisation'
}

async function showPeople(request, h, { email, emailError } = {}) {
  const [changed] = request.yar.flash(personChangedKey)
  const search = emailError ? undefined : request.yar.get(peopleKey)
  if (!search) {
    return h
      .view(
        'organisations/people',
        emailError
          ? {
              ...peoplePage,
              pageTitle: `Error: ${peoplePage.pageTitle}`,
              email,
              emailError
            }
          : { ...peoplePage, changed }
      )
      .code(emailError ? 400 : 200)
  }

  const organisations = await fromBackend(
    request,
    '/organisations?retired=true',
    'organisations'
  )
  const names = new Map(organisations.map(({ id, name }) => [id, name]))
  return h.view('organisations/people', {
    ...peoplePage,
    changed,
    email: search.email,
    people: search.people.map((person) => ({
      ...person,
      organisationName: names.get(person.organisationId)
    }))
  })
}

/** Finds a person by email, then lists the people found with the organisation each writes for. */
export const peopleController = {
  handler: (request, h) => showPeople(request, h)
}

export const findPeopleController = {
  async handler(request, h) {
    const sent = request.payload?.email
    const { value: email, error } = emailSchema.validate(sent)
    if (error) {
      return showPeople(request, h, {
        email: sent,
        emailError: 'Enter an email address, like name@example.com'
      })
    }

    const { statusCode, payload } = await getBackendClient().post(
      '/people/search',
      { email },
      userToken(request)
    )
    if (statusCode !== 200) {
      throw Boom.badGateway(`The backend could not find people: ${statusCode}`)
    }
    request.yar.set(peopleKey, { email, people: payload })
    return h.redirect('/organisations/people')
  }
}

const personParams = {
  validate: {
    params: Joi.object({ oid: Joi.string().min(1).max(64).required() }),
    failAction: () => {
      throw Boom.notFound()
    }
  }
}

/** The person found by the last search, or none, when the page is opened without one. */
const foundPerson = (request) =>
  request.yar
    .get(peopleKey)
    ?.people.find(({ oid }) => oid === request.params.oid)

async function showPerson(request, h, person, { value, error } = {}) {
  const organisations = (
    await fromBackend(request, '/organisations?retired=true', 'organisations')
  ).filter(({ id, retired }) => !retired || id === person.organisationId)
  return h
    .view(
      'organisations/person',
      withError(
        {
          pageTitle: `${person.name}’s organisation`,
          person,
          organisations,
          value: value ?? person.organisationId
        },
        error
      )
    )
    .code(error ? 400 : 200)
}

/** Offers the organisations, the person's own checked, even if it is retired. */
export const personController = {
  options: personParams,
  async handler(request, h) {
    const person = foundPerson(request)
    return person
      ? showPerson(request, h, person)
      : h.redirect('/organisations/people')
  }
}

export const setPersonController = {
  options: personParams,
  async handler(request, h) {
    const person = foundPerson(request)
    if (!person) {
      return h.redirect('/organisations/people')
    }
    const { value: organisationId, error } = Joi.string()
      .guid()
      .required()
      .validate(request.payload?.organisationId)
    if (error) {
      return showPerson(request, h, person, {
        error: `Choose the organisation ${person.name} writes for`
      })
    }

    const { statusCode, payload } = await getBackendClient().put(
      `/people/${encodeURIComponent(person.oid)}/organisation`,
      { organisationId },
      userToken(request)
    )
    if (statusCode === 400) {
      return showPerson(request, h, person, {
        value: organisationId,
        error: 'Choose an organisation from the list'
      })
    }
    if (statusCode === 404) {
      throw Boom.notFound()
    }
    if (statusCode !== 200) {
      throw Boom.badGateway(
        `The backend did not set the organisation: ${statusCode}`
      )
    }

    const search = request.yar.get(peopleKey)
    request.yar.set(peopleKey, {
      ...search,
      people: search.people.map((each) =>
        each.oid === person.oid ? { ...each, organisationId } : each
      )
    })
    request.yar.flash(
      personChangedKey,
      `${person.name} now writes for ${payload.organisation.name}`
    )
    return h.redirect('/organisations/people')
  }
}
