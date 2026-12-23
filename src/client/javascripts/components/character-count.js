/**
 * Counts the characters in a text area with a limit as people type, as the GOV.UK Design
 * System's character count does. Without the script, the limit is stated in plain text, which
 * stays for screen readers; the server checks the limit either way.
 *
 * Shows the count to sighted people at once, and tells screen readers it once they pause, so
 * they are not interrupted at each key.
 */
export const announceDelayMs = 1000

export function characterCount(element) {
  const maxLength = Number(element.dataset.maxlength)
  const textarea = element.querySelector('textarea')
  const message = element.querySelector('.app-character-count__message')

  if (!textarea || !message || !Number.isInteger(maxLength) || maxLength < 1) {
    return
  }

  // The plain-text limit stays as the text area's description, for screen readers
  message.classList.add('visually-hidden')

  const status = document.createElement('div')
  status.className = 'app-hint app-character-count__status'
  status.setAttribute('aria-hidden', 'true')
  message.after(status)

  const screenReaderStatus = document.createElement('div')
  screenReaderStatus.className = 'visually-hidden'
  screenReaderStatus.setAttribute('aria-live', 'polite')
  status.after(screenReaderStatus)

  let announceTimer

  const update = ({ announce }) => {
    const remaining = maxLength - textarea.value.length
    const tooMany = remaining < 0
    const count = Math.abs(remaining)
    const characters = count === 1 ? 'character' : 'characters'
    const text = tooMany
      ? `You have ${count} ${characters} too many`
      : `You have ${count} ${characters} remaining`

    status.textContent = text
    status.classList.toggle('app-character-count__status--error', tooMany)
    textarea.classList.toggle('app-textarea--error', tooMany)

    clearTimeout(announceTimer)
    if (announce) {
      announceTimer = setTimeout(() => {
        screenReaderStatus.textContent = text
      }, announceDelayMs)
    }
  }

  textarea.addEventListener('input', () => update({ announce: true }))
  update({ announce: false })
}
