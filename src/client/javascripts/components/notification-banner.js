/**
 * Moves focus to a success banner when the page loads, so people hear the outcome of what they
 * did, as the GOV.UK Design System's notification banner does. Other banners are left alone.
 */
export function notificationBanner(element) {
  if (element.getAttribute('role') !== 'alert') {
    return
  }

  element.setAttribute('tabindex', '-1')
  element.addEventListener('blur', () => element.removeAttribute('tabindex'), {
    once: true
  })
  element.focus()
}
