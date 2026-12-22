import Boom from '@hapi/boom'

import { getBackendClient } from '#/server/common/helpers/backend-client.js'

// An import's state, in plain words
export const importOutcomes = {
  'waiting-for-scan': 'Waiting for the virus scan',
  ready: 'Ready to start',
  checking: 'Checking',
  loading: 'Loading',
  complete: 'Loaded',
  failed: 'Failed'
}

/**
 * The content page: the kept versions, newest first, the active one marked, and recent imports
 * with their outcome. Both lists come from the backend, which checks the admin role again.
 */
export const contentController = {
  async handler(request, h) {
    const backend = getBackendClient()
    const userToken = request.auth.artifacts.accessToken

    const [versions, imports] = await Promise.all([
      backend.get('/content/versions', { userToken }),
      backend.get('/content/imports', { userToken })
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

    return h.view('content/index', {
      pageTitle: 'Content',
      heading: 'Content',
      versions: versions.payload.map(describeVersion),
      imports: imports.payload.map(describeImport)
    })
  }
}

function describeVersion(version) {
  const { media = 0, ...kinds } = version.counts ?? {}
  const items = Object.values(kinds).reduce((sum, count) => sum + count, 0)

  return {
    ...version,
    origin:
      version.source === 'import'
        ? `Imported by ${version.importedBy?.name ?? 'someone who has not signed in since'}`
        : 'Made-up content, loaded when the service started',
    contents: version.counts
      ? `${plural(items, 'item')} and ${plural(media, 'media file')}`
      : null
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
