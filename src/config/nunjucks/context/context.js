import path from 'node:path'
import { readFileSync } from 'node:fs'

import { config } from '#/config/config.js'
import { isOpenAsset } from '#/server/common/helpers/open-assets.js'
import { createLogger } from '#/server/common/helpers/logging/logger.js'

const logger = createLogger()
const assetPath = config.get('assetPath')
const protectedAssetPath = config.get('protectedAssetPath')
const manifestPath = path.join(
  config.get('root'),
  '.public/.vite/manifest.json'
)

let viteManifest

export function context(request) {
  if (config.get('isProduction') && !viteManifest) {
    try {
      viteManifest = JSON.parse(readFileSync(manifestPath, 'utf-8'))
    } catch (error) {
      logger.error(`Vite ${path.basename(manifestPath)} not found`)
    }
  }

  return {
    assetPath: `${assetPath}/assets`,
    // The name people see; the logs keep the service's ID
    serviceName: config.get('serviceDisplayName'),
    serviceUrl: '/',
    findAnIdeaEnabled: config.get('findAnIdeaEnabled'),
    editThePackEnabled: config.get('editThePackEnabled'),
    // Whether to offer sign-out in the header: open pages have no session
    isSignedIn: request?.auth?.isAuthenticated ?? false,
    getAssetPath(asset) {
      if (!config.get('isProduction')) {
        return `${assetPath}/${asset}`
      }

      const file = viteManifest?.[asset]?.file ?? asset

      // Built files are in assets/; the protected route serves that folder at its own path
      return isOpenAsset(file)
        ? `${assetPath}/${file}`
        : `${protectedAssetPath}/${file.replace(/^assets\//, '')}`
    }
  }
}
