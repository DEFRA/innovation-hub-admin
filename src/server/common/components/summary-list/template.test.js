import { renderComponent } from '#/test-helpers/component-helpers.js'

describe('Summary list component', () => {
  test('shows each answer, with a change link that names it', () => {
    const $ = renderComponent('summary-list', {
      rows: [
        {
          key: 'Title',
          value: 'A <made-up> title',
          actions: [
            {
              href: '/made-up/title',
              text: 'Change',
              visuallyHiddenText: 'title'
            }
          ]
        },
        { key: 'Problem', html: '<p>Made-up problem</p>' }
      ]
    })
    const rows = $('.app-summary-list__row')

    expect(rows.eq(0).find('dt').text()).toBe('Title')
    expect(rows.eq(0).find('.app-summary-list__value').text()).toBe(
      'A <made-up> title'
    )
    expect(rows.eq(0).find('a').attr('href')).toBe('/made-up/title')
    expect(rows.eq(0).find('a').text()).toBe('Change title')
    expect(rows.eq(1).find('.app-summary-list__value p').text()).toBe(
      'Made-up problem'
    )
    expect(rows.eq(1).find('.app-summary-list__actions')).toHaveLength(0)
  })
})
