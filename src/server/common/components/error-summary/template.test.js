import { renderComponent } from '#/test-helpers/component-helpers.js'

describe('Error summary component', () => {
  test('links each problem to its field, in an alert', () => {
    const $ = renderComponent('error-summary', {
      errors: [
        { text: 'Enter a title', href: '#title' },
        { text: 'Enter the problem', href: '#problem' }
      ]
    })
    const links = $('[role="alert"] li a')

    expect($('h2').text()).toBe('There is a problem')
    expect(links.map((_i, link) => $(link).attr('href')).get()).toEqual([
      '#title',
      '#problem'
    ])
    expect(links.first().text()).toBe('Enter a title')
  })
})
