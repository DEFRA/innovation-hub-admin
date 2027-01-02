import { renderComponent } from '#/test-helpers/component-helpers.js'

describe('Select component', () => {
  test('labels the list, chooses the answer so far and describes its error', () => {
    const $ = renderComponent('select', {
      id: 'team',
      label: 'Team',
      error: 'Choose a team',
      value: 'b',
      items: [
        { value: 'a', text: 'Made-up <A>' },
        { value: 'b', text: 'Made-up B' }
      ]
    })

    expect($('label[for=team]').text()).toBe('Team')
    expect($('select#team').attr('name')).toBe('team')
    expect($('select').attr('aria-describedby')).toBe('team-error')
    expect($('option:selected').text()).toBe('Made-up B')
    expect($('option').first().text()).toBe('Made-up <A>')
  })
})
