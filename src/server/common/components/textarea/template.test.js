import { renderComponent } from '#/test-helpers/component-helpers.js'

describe('Textarea component', () => {
  test('keeps the answer, and is described by its hint, error and more', () => {
    const $ = renderComponent('textarea', {
      id: 'problem',
      label: 'The problem',
      hint: 'A made-up hint',
      error: 'Enter the problem',
      value: 'Made-up <b>answer</b>',
      rows: 8,
      describedBy: 'something-else'
    })
    const $textarea = $('textarea#problem')

    expect($textarea.attr('name')).toBe('problem')
    expect($textarea.attr('rows')).toBe('8')
    expect($textarea.text()).toBe('Made-up <b>answer</b>')
    expect($textarea.attr('aria-describedby')).toBe(
      'problem-hint problem-error something-else'
    )
    expect($textarea.attr('aria-invalid')).toBe('true')
  })

  test('is five lines high and empty unless told otherwise', () => {
    const $ = renderComponent('textarea', { id: 'problem', label: 'Problem' })

    expect($('textarea').attr('rows')).toBe('5')
    expect($('textarea').text()).toBe('')
  })
})
