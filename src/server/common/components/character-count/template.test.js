import { renderComponent } from '#/test-helpers/component-helpers.js'

describe('Character count component', () => {
  test('states the limit in plain text, describing the text area', () => {
    const $ = renderComponent('character-count', {
      id: 'idea',
      label: 'The idea',
      hint: 'A made-up hint',
      maxLength: 600
    })

    expect($('[data-module="character-count"]').attr('data-maxlength')).toBe(
      '600'
    )
    expect($('#idea-info').text()).toBe('You can enter up to 600 characters')
    expect($('textarea#idea').attr('aria-describedby')).toBe(
      'idea-hint idea-info'
    )
  })
})
