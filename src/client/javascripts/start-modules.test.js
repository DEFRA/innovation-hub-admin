// @vitest-environment jsdom
import { startModules } from './start-modules.js'

describe('#startModules', () => {
  beforeEach(() => {
    document.body.innerHTML = `
      <div data-module="first" id="one"></div>
      <div data-module="second" id="two"></div>
      <div data-module="first" id="three"></div>
      <div data-module="unknown" id="four"></div>
      <div data-module="constructor" id="five"></div>
      <div id="six"></div>`
  })

  test('starts each element’s module with the element', () => {
    const first = vi.fn()
    const second = vi.fn()

    startModules(document, { first, second })

    expect(first.mock.calls.map(([element]) => element.id)).toEqual([
      'one',
      'three'
    ])
    expect(second.mock.calls.map(([element]) => element.id)).toEqual(['two'])
  })

  test('starts each element once, however often it is called', () => {
    const first = vi.fn()

    startModules(document, { first })
    startModules(document, { first })

    expect(first).toHaveBeenCalledTimes(2)
  })

  test('ignores names it has no module for, including inherited ones', () => {
    expect(() => startModules(document, {})).not.toThrow()
    expect(document.getElementById('five').dataset.moduleStarted).toBe(
      undefined
    )
  })

  test('starts the other modules when one fails', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const second = vi.fn()

    startModules(document, {
      first: () => {
        throw new Error('A made-up failure')
      },
      second
    })

    expect(second).toHaveBeenCalledTimes(1)
    expect(error).toHaveBeenCalledWith(
      'The first module did not start',
      expect.any(Error)
    )
  })

  test('starts only the modules inside the root it is given', () => {
    const first = vi.fn()

    startModules(document.getElementById('one'), { first })

    expect(first).not.toHaveBeenCalled()
  })
})
