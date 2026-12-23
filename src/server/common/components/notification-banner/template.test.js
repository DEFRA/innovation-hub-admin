import { renderComponent } from '#/test-helpers/component-helpers.js'

describe('Notification banner component', () => {
  test('announces a success as an alert', () => {
    const $ = renderComponent('notification-banner', {
      id: 'sent',
      type: 'success',
      heading: 'Your card was sent for review',
      text: 'A made-up note'
    })
    const $banner = $('.app-notification-banner')

    expect($banner.attr('role')).toBe('alert')
    expect($banner.attr('aria-labelledby')).toBe('sent-title')
    expect($('#sent-title').text()).toBe('Success')
    expect($('.app-notification-banner__heading').text()).toBe(
      'Your card was sent for review'
    )
  })

  test('marks other news as a region titled Important', () => {
    const $ = renderComponent('notification-banner', {
      id: 'news',
      heading: 'Made-up news'
    })

    expect($('.app-notification-banner').attr('role')).toBe('region')
    expect($('#news-title').text()).toBe('Important')
  })
})
