// @vitest-environment jsdom
import { renderComponent } from '#/test-helpers/component-helpers.js'
import { notificationBanner } from './notification-banner.js'

function render(type) {
  document.body.innerHTML = renderComponent('notification-banner', {
    id: 'made-up',
    type,
    heading: 'Made-up news'
  })('body').html()
  const banner = document.querySelector('.app-notification-banner')
  notificationBanner(banner)
  return banner
}

describe('#notificationBanner', () => {
  test('a success banner takes focus when the page loads', () => {
    const banner = render('success')

    expect(document.activeElement).toBe(banner)
    banner.blur()
    expect(banner.hasAttribute('tabindex')).toBe(false)
  })

  test('other banners leave focus alone', () => {
    const banner = render()

    expect(document.activeElement).not.toBe(banner)
    expect(banner.hasAttribute('tabindex')).toBe(false)
  })
})
