import { renderComponent } from '#/test-helpers/component-helpers.js'

describe('Text input component', () => {
  test('describes the input by its hint and error, and marks it invalid', () => {
    const $ = renderComponent('text-input', {
      id: 'title',
      label: 'Title',
      hint: 'A made-up hint',
      error: 'Enter a title',
      value: 'A <made-up> "title"'
    })
    const $input = $('input#title')

    expect($input.attr('name')).toBe('title')
    expect($input.attr('type')).toBe('text')
    expect($input.attr('aria-describedby')).toBe('title-hint title-error')
    expect($input.attr('aria-invalid')).toBe('true')
    expect($input.hasClass('app-input--error')).toBe(true)
    // The answer is kept as typed, escaped
    expect($input.val()).toBe('A <made-up> "title"')
  })

  test('without a hint or error, describes nothing and is valid', () => {
    const $ = renderComponent('text-input', {
      id: 'title',
      name: 'cardTitle',
      label: 'Title',
      type: 'email',
      autocomplete: 'off',
      spellcheck: false,
      width: 20
    })
    const $input = $('input#title')

    expect($input.attr('name')).toBe('cardTitle')
    expect($input.attr('type')).toBe('email')
    expect($input.attr('aria-describedby')).toBeUndefined()
    expect($input.attr('aria-invalid')).toBeUndefined()
    expect($input.attr('autocomplete')).toBe('off')
    expect($input.attr('spellcheck')).toBe('false')
    expect($input.hasClass('app-input--width-20')).toBe(true)
  })
})
