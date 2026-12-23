import { renderComponent } from '#/test-helpers/component-helpers.js'

describe('Field component', () => {
  test('labels the control, and gives the hint and error their ids', () => {
    const $ = renderComponent(
      'field',
      {
        id: 'made-up',
        label: 'Made-up question',
        hint: 'Made-up hint',
        error: 'Made-up problem'
      },
      '<input id="made-up">'
    )

    expect($('label[for="made-up"]').text()).toBe('Made-up question')
    expect($('#made-up-hint').text()).toBe('Made-up hint')
    expect($('#made-up-error').text().trim()).toBe('Error: Made-up problem')
    expect($('.app-field').hasClass('app-field--error')).toBe(true)
    expect($('.app-field input#made-up')).toHaveLength(1)
  })

  test('has no hint, error or heading unless given', () => {
    const $ = renderComponent(
      'field',
      { id: 'made-up', label: 'Made-up question' },
      '<input id="made-up">'
    )

    expect($('.app-hint, .app-error-message, h1')).toHaveLength(0)
    expect($('.app-field').hasClass('app-field--error')).toBe(false)
  })

  test('makes the label the page’s heading for a page with one question', () => {
    const $ = renderComponent(
      'field',
      { id: 'made-up', label: 'Made-up question', labelIsPageHeading: true },
      '<input id="made-up">'
    )

    expect($('h1 > label[for="made-up"]').text()).toBe('Made-up question')
  })
})
