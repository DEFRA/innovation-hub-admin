/**
 * Buttons above a prose field that add the Hub's Markdown for bold, a bulleted list and a link,
 * as GOV.UK's publishing tools offer them. Without the script the field's hint explains the same
 * marks, and people type them. The server checks the text either way.
 *
 * Each change is a function of the text and the selection, so it can be tested on its own. The
 * buttons sit in a labelled group, each with its name as its text, and Tab reaches each one.
 */

// Spaces at the edges of a selection stay outside the marks: "** bold**" is not bold
function trimmed(value, start, end) {
  let from = start
  let to = end
  while (from < to && /\s/.test(value[from])) from++
  while (to > from && /\s/.test(value[to - 1])) to--
  return [from, to]
}

/** Makes the selection bold, or plain again if it is bold; with nothing selected, adds the marks. */
export function bold(value, start, end) {
  const [from, to] = trimmed(value, start, end)
  const isBold =
    value.slice(from - 2, from) === '**' && value.slice(to, to + 2) === '**'

  if (isBold && to > from) {
    return {
      value:
        value.slice(0, from - 2) + value.slice(from, to) + value.slice(to + 2),
      start: from - 2,
      end: to - 2
    }
  }
  return {
    value: `${value.slice(0, from)}**${value.slice(from, to)}**${value.slice(to)}`,
    start: from + 2,
    end: to + 2
  }
}

/**
 * Makes each line of the selection an item of a bulleted list, or plain lines again if they all
 * are. With nothing selected on an empty line, starts a list there.
 */
export function bulletList(value, start, end) {
  const lineStart = value.lastIndexOf('\n', start - 1) + 1
  const lineEndAt = value.indexOf(
    '\n',
    Math.max(end - (end > start ? 1 : 0), start)
  )
  const lineEnd = lineEndAt === -1 ? value.length : lineEndAt
  const lines = value.slice(lineStart, lineEnd).split('\n')
  const written = lines.filter((line) => line.trim() !== '')

  if (written.length === 0) {
    const item = `${value.slice(0, lineStart)}- ${value.slice(lineStart)}`
    return { value: item, start: lineStart + 2, end: lineStart + 2 }
  }

  const allItems = written.every((line) => line.startsWith('- '))
  const block = lines
    .map((line) => {
      if (line.trim() === '') return line
      if (allItems) return line.slice(2)
      return line.startsWith('- ') ? line : `- ${line}`
    })
    .join('\n')

  return {
    value: value.slice(0, lineStart) + block + value.slice(lineEnd),
    start: lineStart,
    end: lineStart + block.length
  }
}

export const linkWords = 'the words'
export const linkAddress = 'https://'

/**
 * Makes the selection a link, selecting the address for people to type over; with nothing
 * selected, adds a link with its words selected.
 */
export function link(value, start, end) {
  const [from, to] = trimmed(value, start, end)
  const words = value.slice(from, to) || linkWords
  const before = `${value.slice(0, from)}[${words}](`
  const text = `${before}${linkAddress})${value.slice(to)}`

  return from < to
    ? {
        value: text,
        start: before.length,
        end: before.length + linkAddress.length
      }
    : { value: text, start: from + 1, end: from + 1 + words.length }
}

const actions = [
  { name: 'Bold', change: bold },
  { name: 'Bulleted list', change: bulletList, isList: true },
  { name: 'Link', change: link }
]

export function markdownToolbar(element) {
  const textarea = element.querySelector('textarea')
  if (!textarea) {
    return
  }
  const lists = element.dataset.lists !== 'false'

  const toolbar = document.createElement('div')
  toolbar.className = 'app-markdown-toolbar'
  toolbar.setAttribute('role', 'group')
  toolbar.setAttribute(
    'aria-label',
    `Format ${element.dataset.label ?? 'the text'}`
  )

  for (const { name, change, isList } of actions) {
    if (isList && !lists) {
      continue
    }
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'app-markdown-toolbar__button'
    button.textContent = name
    button.addEventListener('click', () => {
      const changed = change(
        textarea.value,
        textarea.selectionStart,
        textarea.selectionEnd
      )
      textarea.value = changed.value
      textarea.focus()
      textarea.setSelectionRange(changed.start, changed.end)
      // So the character count counts the marks too
      textarea.dispatchEvent(new Event('input', { bubbles: true }))
    })
    toolbar.append(button)
  }

  textarea.before(toolbar)
}
