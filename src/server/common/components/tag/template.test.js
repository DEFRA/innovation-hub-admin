import { renderComponent } from '#/test-helpers/component-helpers.js'

describe('Tag component', () => {
  test('shows a status in one of the site’s colours', () => {
    const $ = renderComponent('tag', { text: 'Sent', colour: 'yellow' })

    expect($('strong.app-tag.app-tag--yellow').text()).toBe('Sent')
  })

  test('is dark when no colour is given', () => {
    const $ = renderComponent('tag', { text: 'Draft' })

    expect($('strong').attr('class')).toBe('app-tag')
  })
})
