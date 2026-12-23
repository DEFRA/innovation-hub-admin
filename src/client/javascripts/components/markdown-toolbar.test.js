// @vitest-environment jsdom
import { bold, bulletList, link, markdownToolbar } from './markdown-toolbar.js'

// Text with the selection shown as [ and ], for writing cases plainly
function select(marked) {
  const start = marked.indexOf('[')
  const end = marked.indexOf(']') - 1
  return [marked.replace('[', '').replace(']', ''), start, end]
}
const shown = ({ value, start, end }) =>
  `${value.slice(0, start)}[${value.slice(start, end)}]${value.slice(end)}`

describe('the formatting changes', () => {
  test.each([
    ['makes the selection bold', 'A [made-up] word', 'A **[made-up]** word'],
    [
      'keeps spaces outside the marks',
      'A[ made-up ]word',
      'A **[made-up]** word'
    ],
    ['adds the marks where nothing is selected', 'A []word', 'A **[]**word'],
    ['makes bold text plain again', 'A **[made-up]** word', 'A [made-up] word']
  ])('bold %s', (_what, before, after) => {
    expect(shown(bold(...select(before)))).toBe(after)
  })

  test.each([
    [
      'makes each line a list item',
      'Intro\n[One\nTwo]',
      'Intro\n[- One\n- Two]'
    ],
    ['takes the whole of each line touched', 'O[n]e\nTwo', '[- One]\nTwo'],
    ['makes list items plain lines again', '[- One\n- Two]', '[One\nTwo]'],
    ['starts a list on an empty line', 'Intro\n\n[]', 'Intro\n\n- []'],
    [
      'leaves blank lines in the selection alone',
      '[One\n\nTwo]',
      '[- One\n\n- Two]'
    ]
  ])('a bulleted list %s', (_what, before, after) => {
    expect(shown(bulletList(...select(before)))).toBe(after)
  })

  test.each([
    [
      'links the selection, selecting the address',
      'See [the guide] now',
      'See [the guide]([https://]) now'
    ],
    [
      'adds a link where nothing is selected, selecting its words',
      'See []',
      'See [[the words]](https://)'
    ]
  ])('a link %s', (_what, before, after) => {
    const [value, start, end] = select(before)
    const changed = link(value, start, end)
    const at = (text) =>
      `${text.value.slice(0, text.start)}[${text.value.slice(text.start, text.end)}]${text.value.slice(text.end)}`
    expect(at(changed)).toBe(after)
  })
})

describe('#markdownToolbar', () => {
  function render(lists = true) {
    document.body.innerHTML = `
      <div data-module="markdown-toolbar" data-label="The idea" data-lists="${lists}">
        <label for="idea">The idea</label>
        <textarea id="idea">A made-up idea</textarea>
      </div>`
    const element = document.querySelector('[data-module]')
    markdownToolbar(element)
    return {
      textarea: element.querySelector('textarea'),
      group: element.querySelector('[role="group"]'),
      button: (name) =>
        [...element.querySelectorAll('button')].find(
          (button) => button.textContent === name
        )
    }
  }

  test('adds a labelled group of buttons before the text area', () => {
    const { group, textarea } = render()

    expect(group.getAttribute('aria-label')).toBe('Format The idea')
    expect(
      [...group.querySelectorAll('button')].map((b) => b.textContent)
    ).toEqual(['Bold', 'Bulleted list', 'Link'])
    expect(group.nextElementSibling).toBe(textarea)
    expect(group.querySelector('button').type).toBe('button')
  })

  test('offers no list where the field takes paragraphs only', () => {
    const { button } = render(false)

    expect(button('Bulleted list')).toBeUndefined()
  })

  test('changes the text, keeps the selection in the text area, and tells the count', () => {
    const { textarea, button } = render()
    const typed = vi.fn()
    textarea.addEventListener('input', typed)
    textarea.setSelectionRange(2, 9)

    button('Bold').click()

    expect(textarea.value).toBe('A **made-up** idea')
    expect(document.activeElement).toBe(textarea)
    expect(
      textarea.value.slice(textarea.selectionStart, textarea.selectionEnd)
    ).toBe('made-up')
    expect(typed).toHaveBeenCalled()
  })
})
