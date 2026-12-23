import { renderComponent } from '#/test-helpers/component-helpers.js'

describe('Fieldset component', () => {
  test('groups the answers under a legend, naming its hint and error', () => {
    const $ = renderComponent(
      'fieldset',
      {
        id: 'value-stats',
        legend: 'Figures',
        hint: 'Up to 6',
        error: 'Figures can have up to 6'
      },
      '<input id="made-up">'
    )

    expect($('fieldset#value-stats legend').text()).toBe('Figures')
    expect($('fieldset').attr('aria-describedby')).toBe(
      'value-stats-hint value-stats-error'
    )
    expect($('#value-stats-error').text().trim()).toBe(
      'Error: Figures can have up to 6'
    )
    expect($('fieldset #made-up')).toHaveLength(1)
  })

  test('can be a smaller group inside a group', () => {
    const $ = renderComponent('fieldset', {
      id: 'made-up',
      legend: 'Figure 1',
      small: true
    })

    expect($('fieldset').attr('class')).toBe('app-fieldset app-fieldset--small')
    expect($('fieldset').attr('aria-describedby')).toBeUndefined()
  })
})
