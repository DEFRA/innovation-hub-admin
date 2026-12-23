// Copied from the frontend, so both services start their scripts the same way
/**
 * Starts the module each element names in its `data-module` attribute, as GOV.UK Frontend does.
 * A module is a function that takes its element. Each element is started once, and a module that
 * fails does not stop the others: the page works without them.
 */
export function startModules(root, modules) {
  for (const element of root.querySelectorAll('[data-module]')) {
    const name = element.dataset.module

    if (!Object.hasOwn(modules, name) || element.dataset.moduleStarted) {
      continue
    }

    element.dataset.moduleStarted = 'true'

    try {
      modules[name](element)
    } catch (error) {
      console.error(`The ${name} module did not start`, error)
    }
  }
}
