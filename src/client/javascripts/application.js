// Scripts only add to pages, which work without them.
import { startModules } from './start-modules.js'
import { characterCount } from './components/character-count.js'
import { errorSummary } from './components/error-summary.js'
import { notificationBanner } from './components/notification-banner.js'

// Each module by the name pages give it in data-module
const modules = {
  'character-count': characterCount,
  'error-summary': errorSummary,
  'notification-banner': notificationBanner
}

startModules(document, modules)
