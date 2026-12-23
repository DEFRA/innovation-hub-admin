// @vitest-environment jsdom
import { renderComponent } from '#/test-helpers/component-helpers.js'
import { announceDelayMs, characterCount } from './character-count.js'

function render(value = '') {
  document.body.innerHTML = renderComponent('character-count', {
    id: 'idea',
    label: 'The idea',
    value,
    maxLength: 10
  })('body').html()
  const element = document.querySelector('[data-module="character-count"]')
  characterCount(element)
  return {
    textarea: element.querySelector('textarea'),
    status: element.querySelector('.app-character-count__status'),
    announced: element.querySelector('[aria-live="polite"]'),
    info: element.querySelector('#idea-info')
  }
}

function type(textarea, value) {
  textarea.value = value
  textarea.dispatchEvent(new Event('input'))
}

describe('#characterCount', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  test('shows what is left, and keeps the plain limit for screen readers', () => {
    const { status, info, textarea } = render('Made-up')

    expect(status.textContent).toBe('You have 3 characters remaining')
    expect(status.getAttribute('aria-hidden')).toBe('true')
    expect(info.classList.contains('visually-hidden')).toBe(true)
    expect(textarea.getAttribute('aria-describedby')).toContain('idea-info')
  })

  test('counts as people type, and says one character', () => {
    const { textarea, status } = render()

    type(textarea, 'Made-up wo')
    expect(status.textContent).toBe('You have 0 characters remaining')

    type(textarea, 'Made-up w')
    expect(status.textContent).toBe('You have 1 character remaining')
  })

  test('marks an answer over the limit', () => {
    const { textarea, status } = render()

    type(textarea, 'Made-up words')

    expect(status.textContent).toBe('You have 3 characters too many')
    expect(
      status.classList.contains('app-character-count__status--error')
    ).toBe(true)
    expect(textarea.classList.contains('app-textarea--error')).toBe(true)

    type(textarea, 'Made-up')
    expect(textarea.classList.contains('app-textarea--error')).toBe(false)
  })

  test('tells screen readers the count only once people pause', () => {
    const { textarea, announced } = render()

    expect(announced.textContent).toBe('')
    type(textarea, 'Made')
    type(textarea, 'Made-up')
    vi.advanceTimersByTime(announceDelayMs - 1)
    expect(announced.textContent).toBe('')

    vi.advanceTimersByTime(1)
    expect(announced.textContent).toBe('You have 3 characters remaining')
  })

  test('leaves a count without a limit alone', () => {
    document.body.innerHTML =
      '<div data-module="character-count" data-maxlength="none"><textarea></textarea><div class="app-character-count__message">Made-up</div></div>'
    characterCount(document.body.firstElementChild)

    expect(document.querySelector('.app-character-count__status')).toBeNull()
  })
})
