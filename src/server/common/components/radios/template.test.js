import { renderComponent } from '#/test-helpers/component-helpers.js'

describe('Radios component', () => {
  const params = {
    idPrefix: 'organisation',
    name: 'organisationId',
    legend: 'Choose your organisation',
    items: [
      { value: 'a', text: 'Made-up Ltd' },
      { value: 'b', text: 'Other Ltd', hint: 'A made-up hint' }
    ]
  }

  test('asks the question in a fieldset, with a radio for each answer', () => {
    const $ = renderComponent('radios', params)

    expect($('fieldset legend').text().trim()).toBe('Choose your organisation')
    expect(
      $('input[type="radio"][name="organisationId"]')
        .map((_i, input) => $(input).attr('id'))
        .get()
    ).toEqual(['organisation', 'organisation-2'])
    expect($('label[for="organisation-2"]').text()).toBe('Other Ltd')
    expect($('#organisation-2').attr('aria-describedby')).toBe(
      'organisation-2-item-hint'
    )
  })

  test('checks the answer so far', () => {
    const $ = renderComponent('radios', { ...params, value: 'b' })

    expect($('input:checked').val()).toBe('b')
  })

  test('can ask the page’s question, as its heading', () => {
    const $ = renderComponent('radios', {
      ...params,
      legendIsPageHeading: true
    })

    expect($('legend h1').text()).toBe('Choose your organisation')
  })

  test('shows its error, and names it and the hint in the fieldset', () => {
    const $ = renderComponent('radios', {
      ...params,
      hint: 'A made-up hint',
      error: 'Choose your organisation'
    })

    expect($('fieldset').attr('aria-describedby')).toBe(
      'organisation-hint organisation-error'
    )
    expect($('#organisation-error').text().trim()).toBe(
      'Error: Choose your organisation'
    )
    expect($('.app-field--error')).toHaveLength(1)
  })
})
