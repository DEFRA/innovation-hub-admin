import { renderComponent } from '#/test-helpers/component-helpers.js'

describe('Checkboxes component', () => {
  const params = {
    idPrefix: 'people',
    name: 'people',
    legend: 'Who inspired it',
    items: [
      { value: 'a', text: 'Made-up lane' },
      { value: 'b', text: 'Other lane', hint: 'A made-up hint' },
      { value: 'c', text: 'Third lane' }
    ]
  }

  test('asks the question in a fieldset, with a checkbox for each answer', () => {
    const $ = renderComponent('checkboxes', params)

    expect($('fieldset legend').text().trim()).toBe('Who inspired it')
    expect(
      $('input[type="checkbox"][name="people"]')
        .map((_i, input) => $(input).attr('id'))
        .get()
    ).toEqual(['people', 'people-2', 'people-3'])
    expect($('label[for="people-2"]').text()).toBe('Other lane')
    expect($('#people-2').attr('aria-describedby')).toBe('people-2-item-hint')
  })

  test('checks each answer so far', () => {
    const $ = renderComponent('checkboxes', { ...params, values: ['a', 'c'] })

    expect(
      $('input:checked')
        .map((_i, input) => $(input).val())
        .get()
    ).toEqual(['a', 'c'])
  })

  test('shows its error, and names it and the hint in the fieldset', () => {
    const $ = renderComponent('checkboxes', {
      ...params,
      hint: 'A made-up hint',
      error: 'Choose from the list'
    })

    expect($('fieldset').attr('aria-describedby')).toBe(
      'people-hint people-error'
    )
    expect($('#people-error').text().trim()).toBe('Error: Choose from the list')
  })
})
