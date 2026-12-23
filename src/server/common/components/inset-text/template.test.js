import { renderComponent } from '#/test-helpers/component-helpers.js'

describe('Inset text component', () => {
  test('sets the text apart, under its title', () => {
    const $ = renderComponent(
      'inset-text',
      { title: 'An example' },
      '<p>Made-up text</p>'
    )

    expect($('.app-inset-text__title').text()).toBe('An example')
    expect($('.app-inset-text p').last().text()).toBe('Made-up text')
  })
})
