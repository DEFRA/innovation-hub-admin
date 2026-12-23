/**
 * Moves focus to the error summary when the page loads, so people hear what is wrong first, and
 * makes each of its links focus the field it names, as the GOV.UK Design System's error summary
 * does. Without the script, the summary is announced and its links jump to the fields.
 */
export function errorSummary(element) {
  element.setAttribute('tabindex', '-1')
  // Focus is only for the page's first look; it is not a control
  element.addEventListener('blur', () => element.removeAttribute('tabindex'), {
    once: true
  })
  element.focus()

  element.addEventListener('click', (event) => {
    const link = event.target.closest('a[href^="#"]')
    const field = link && document.getElementById(link.hash.slice(1))

    if (!field) {
      return
    }

    event.preventDefault()
    // Bring the field's label into view with it, which a jump to the field alone would hide
    const label = document.querySelector(`label[for="${CSS.escape(field.id)}"]`)
    ;(label ?? field).scrollIntoView()
    field.focus({ preventScroll: true })
  })
}
