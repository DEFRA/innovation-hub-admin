import { renderComponent } from '#/test-helpers/component-helpers.js'

describe('Task list component', () => {
  const $ = renderComponent('task-list', {
    idPrefix: 'sections',
    items: [
      {
        title: 'The idea',
        href: '/made-up/idea',
        hint: 'What it is',
        status: { text: 'Done' }
      },
      {
        title: 'The example',
        href: '/made-up/example',
        status: { tag: { text: 'Not started', colour: 'yellow' } }
      },
      { title: 'Placing', status: { text: 'Cannot start yet' } }
    ]
  })
  const items = $('li.app-task-list__item')

  test('links each section, described by its hint and status', () => {
    const link = items.eq(0).find('a')

    expect(link.attr('href')).toBe('/made-up/idea')
    expect(link.attr('aria-describedby')).toBe(
      'sections-1-hint sections-1-status'
    )
    expect($('#sections-1-hint').text()).toBe('What it is')
    expect($('#sections-1-status').text().trim()).toBe('Done')
  })

  test('shows a status as a tag when given one', () => {
    expect(items.eq(1).find('a').attr('aria-describedby')).toBe(
      'sections-2-status'
    )
    expect(items.eq(1).find('.app-tag--yellow').text()).toBe('Not started')
  })

  test('shows a section that cannot be started without a link', () => {
    expect(items.eq(2).find('a')).toHaveLength(0)
    expect(items.eq(2).hasClass('app-task-list__item--with-link')).toBe(false)
    expect(items.eq(2).text()).toContain('Placing')
  })
})
