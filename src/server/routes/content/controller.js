import Boom from '@hapi/boom'
import Joi from 'joi'

import { config } from '#/config/config.js'
import { getBackendClient } from '#/server/common/helpers/backend-client.js'

// The upload this admin was given, kept in their session: the uploader sends them back to
// /content/import/uploaded with nothing to say which upload it was, and a reload of the import
// page shows the same upload again rather than being refused while it is open
const uploadKey = 'contentUpload'

// Shown on the import page after its "Start import" button was refused
const notStartedKey = 'contentImportNotStarted'

// Shown on the content page after a "Make active" button: `made-active` or `not-made-active`
const switchedKey = 'contentVersionSwitched'

// States in which an import is still going: its page offers "Check again"
const runningStatuses = ['waiting-for-scan', 'checking', 'loading']

const importIdParams = Joi.object({
  importId: Joi.string().guid().required()
})

// An import's state, in plain words
export const importOutcomes = {
  'waiting-for-scan': 'Waiting for the virus scan',
  ready: 'Ready to start',
  checking: 'Checking',
  loading: 'Loading',
  complete: 'Loaded',
  failed: 'Failed'
}

/** Whether editing the pack is switched on, which closes imports (spec 006). */
async function readEditing(backend, userToken) {
  if (!config.get('editThePackEnabled')) {
    return { on: false }
  }
  const { statusCode, payload } = await backend.get('/content/editing', {
    userToken
  })
  if (statusCode !== 200) {
    throw Boom.badGateway(
      `The backend could not say whether editing is on: ${statusCode}`
    )
  }
  return payload
}

/**
 * The content page: the kept versions, newest first, the active one marked, and recent imports
 * with their outcome. Both lists come from the backend, which checks the admin role again.
 */
export const contentController = {
  async handler(request, h) {
    const backend = getBackendClient()
    const userToken = request.auth.artifacts.accessToken

    const [versions, imports, editing] = await Promise.all([
      backend.get('/content/versions', { userToken }),
      backend.get('/content/imports', { userToken }),
      readEditing(backend, userToken)
    ])

    for (const [what, { statusCode }] of [
      ['versions', versions],
      ['imports', imports]
    ]) {
      if (statusCode !== 200) {
        throw Boom.badGateway(
          `The backend did not list the content ${what}: ${statusCode}`
        )
      }
    }

    const [switched] = request.yar.flash(switchedKey)

    return h.view('content/index', {
      pageTitle: 'Content',
      heading: 'Content',
      versions: versions.payload.map(describeVersion),
      imports: imports.payload.map(describeImport),
      editing,
      switched
    })
  }
}

/**
 * Makes the chosen kept version active through the backend, which checks the admin role again,
 * then back to the content page, which says whether it worked.
 */
export const makeActiveController = {
  options: {
    validate: {
      payload: Joi.object({
        crumb: Joi.string(),
        versionId: Joi.string().max(100).required()
      }),
      failAction: () => {
        throw Boom.badRequest()
      }
    }
  },
  async handler(request, h) {
    const { statusCode } = await getBackendClient().put(
      '/content/state',
      { versionId: request.payload.versionId },
      { userToken: request.auth.artifacts.accessToken }
    )

    if (statusCode === 204) {
      request.yar.flash(switchedKey, 'made-active')
    } else if (statusCode === 404 || statusCode === 409) {
      // The version is no longer kept, or an import is running
      request.yar.flash(switchedKey, 'not-made-active')
    } else {
      throw Boom.badGateway(
        `The backend did not make the version active: ${statusCode}`
      )
    }

    return h.redirect('/content')
  }
}

/**
 * Asks the backend for an upload, then shows the form that posts the package straight to CDP's
 * uploader. If the admin already has an upload that is still waiting for its file, it shows that
 * one again. If someone else's import is open, it says so and links to it.
 */
export const importController = {
  async handler(request, h) {
    const backend = getBackendClient()
    const userToken = request.auth.artifacts.accessToken
    const kept = request.yar.get(uploadKey)

    if ((await readEditing(backend, userToken)).on) {
      return h
        .view('content/import-closed', {
          pageTitle: 'Imports are closed'
        })
        .code(409)
    }

    if (kept) {
      const { statusCode, payload } = await backend.get(
        `/content/imports/${kept.importId}`,
        { userToken }
      )

      if (statusCode === 200 && payload.status === 'waiting-for-scan') {
        return showUploadForm(h, kept)
      }
    }

    const { statusCode, payload } = await backend.post(
      '/content/imports',
      {},
      { userToken }
    )

    if (statusCode === 409) {
      return showOpenImport(h, backend, userToken)
    }

    if (statusCode !== 201) {
      throw Boom.badGateway(
        `The backend did not start an upload: ${statusCode}`
      )
    }

    const upload = {
      importId: payload.importId,
      uploadUrl: payload.uploadUrl,
      maxFileSize: payload.maxFileSize
    }
    request.yar.set(uploadKey, upload)

    return showUploadForm(h, upload)
  }
}

function showUploadForm(h, { uploadUrl, maxFileSize }) {
  return h.view('content/import', {
    pageTitle: 'Import a content package',
    heading: 'Import a content package',
    uploadUrl,
    maxSize: `${Math.floor(maxFileSize / (1000 * 1000))} MB`
  })
}

async function showOpenImport(h, backend, userToken) {
  const { statusCode, payload } = await backend.get('/content/imports', {
    userToken
  })
  const open =
    statusCode === 200
      ? payload.find(
          ({ status }) => status !== 'complete' && status !== 'failed'
        )
      : undefined

  return h
    .view('content/import-open', {
      pageTitle: 'Another import is open',
      heading: 'Another import is open',
      open: open && describeImport(open)
    })
    .code(409)
}

/**
 * Where the uploader sends the admin once it has the file: on to that import's page.
 */
export const uploadedController = {
  handler(request, h) {
    const upload = request.yar.get(uploadKey)

    if (!upload) {
      return h.redirect('/content')
    }

    request.yar.clear(uploadKey)

    return h.redirect(`/content/imports/${upload.importId}`)
  }
}

/**
 * One import's state from the backend. While the backend waits for the scan, reading the import
 * asks the uploader, so "Check again" moves it on.
 */
export const importStateController = {
  options: {
    validate: {
      params: importIdParams,
      failAction: () => {
        throw Boom.notFound()
      }
    }
  },
  async handler(request, h) {
    const { importId } = request.params
    const { statusCode, payload } = await getBackendClient().get(
      `/content/imports/${importId}`,
      { userToken: request.auth.artifacts.accessToken }
    )

    if (statusCode === 404) {
      throw Boom.notFound('No such import')
    }

    if (statusCode !== 200) {
      throw Boom.badGateway(
        `The backend did not give the import: ${statusCode}`
      )
    }

    const [notStarted] = request.yar.flash(notStartedKey)
    const found = describeImport(payload)

    return h.view('content/import-state', {
      pageTitle: `Import: ${found.outcome}`,
      heading: 'Content import',
      found,
      running: runningStatuses.includes(found.status),
      summary: payload.summary && describeSummary(payload.summary),
      notStarted
    })
  }
}

/**
 * Starts a ready import through the backend, which checks the admin role again and runs it after
 * answering. Then back to the import's page, which follows it.
 */
export const startImportController = {
  options: {
    validate: {
      params: importIdParams,
      payload: Joi.object({ crumb: Joi.string() }),
      failAction: () => {
        throw Boom.badRequest()
      }
    }
  },
  async handler(request, h) {
    const { importId } = request.params
    const { statusCode } = await getBackendClient().post(
      `/content/imports/${importId}/start`,
      {},
      { userToken: request.auth.artifacts.accessToken }
    )

    if (statusCode === 404) {
      throw Boom.notFound('No such import')
    }

    if (statusCode === 409) {
      request.yar.flash(notStartedKey, true)
    } else if (statusCode !== 202) {
      throw Boom.badGateway(
        `The backend did not start the import: ${statusCode}`
      )
    }

    return h.redirect(`/content/imports/${importId}`)
  }
}

function describeSummary({ items = {}, media = 0, unusedMedia = [] }) {
  return {
    items: Object.entries(items).map(([kind, count]) => ({ kind, count })),
    media: plural(media, 'media file'),
    unusedMedia
  }
}

function describeVersion(version) {
  const { media = 0, ...kinds } = version.counts ?? {}
  const items = Object.values(kinds).reduce((sum, count) => sum + count, 0)

  return {
    ...version,
    origin: originOf(version),
    contents: version.counts
      ? `${plural(items, 'item')} and ${plural(media, 'media file')}`
      : null
  }
}

const someoneGone = 'someone who has not signed in since'

function originOf(version) {
  switch (version.source) {
    case 'import':
      return `Imported by ${version.importedBy?.name ?? someoneGone}`
    case 'publish':
      return `Made by publishing ${version.entry ? 'a change to the pack' : 'a card'}, by ${version.publishedBy?.name ?? someoneGone}`
    default:
      return 'Made-up content, loaded when the service started'
  }
}

function describeImport(found) {
  return {
    ...found,
    outcome: found.unchanged
      ? 'No change: the package matched the active version'
      : found.status === 'failed' && found.errorCount
        ? `${importOutcomes.failed}: ${plural(found.errorCount, 'problem')}`
        : importOutcomes[found.status]
  }
}

function plural(count, noun) {
  return `${count} ${noun}${count === 1 ? '' : 's'}`
}
