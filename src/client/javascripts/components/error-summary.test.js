// @vitest-environment jsdom
import { renderComponent } from '#/test-helpers/component-helpers.js'
import { errorSummary } from './error-summary.js'

beforeEach(() => {
  document.body.innerHTML =
    renderComponent('error-summary', {
      errors: [{ text: 'Enter a title', href: '#title' }]
    })('body').html() +
    renderComponent('text-input', {
      id: 'title',
      label: 'Title',
      error: 'Enter a title'
    })('body').html()
  Element.prototype.scrollIntoView = vi.fn()
})

describe('#errorSummary', () => {
  test('takes focus when the page loads, then gives up being focusable', () => {
    const summary = document.querySelector('.app-error-summary')
    errorSummary(summary)

    expect(document.activeElement).toBe(summary)

    summary.blur()
    expect(summary.hasAttribute('tabindex')).toBe(false)
  })

  test('a link focuses its field and shows its label', () => {
    const summary = document.querySelector('.app-error-summary')
    errorSummary(summary)

    summary.querySelector('a').click()

    expect(document.activeElement).toBe(document.getElementById('title'))
    expect(
      document.querySelector('label[for="title"]').scrollIntoView
    ).toHaveBeenCalled()
  })
})
