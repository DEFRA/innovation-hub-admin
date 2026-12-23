import { renderComponent } from '#/test-helpers/component-helpers.js'

describe('Button component', () => {
  test('is a submit button for the page’s main action', () => {
    const $ = renderComponent('button', { text: 'Save and continue' })

    expect($('button').attr('type')).toBe('submit')
    expect($('button').attr('class')).toBe('app-button')
    expect($('button').text()).toBe('Save and continue')
  })

  test('sends its name and value, for a form with more than one action', () => {
    const $ = renderComponent('button', {
      text: 'Return to the author',
      variant: 'warning',
      name: 'decision',
      value: 'return'
    })

    expect($('button').attr('class')).toBe('app-button app-button--warning')
    expect($('button').attr('name')).toBe('decision')
    expect($('button').attr('value')).toBe('return')
  })

  test('is a link when it goes to another page', () => {
    const $ = renderComponent('button', {
      text: 'Preview',
      href: '/made-up/preview',
      variant: 'secondary'
    })

    expect($('a.app-button.app-button--secondary').attr('href')).toBe(
      '/made-up/preview'
    )
    expect($('button')).toHaveLength(0)
  })
})
