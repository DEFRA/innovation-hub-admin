/**
 * The card form's fields, between the backend's shape and the page's. Each control is named by its
 * field's path, as the backend names it (`value.stats[0].figure`), so the backend's problems can be
 * shown by their controls. Lists are shown with one blank slot more than they hold, up to their
 * most, so a page with no JavaScript can add an item by saving.
 */

/** A control's id from its field's path: `value.stats[0].figure` gives `value-stats-0-figure`. */
export const idFor = (path) => path.replace(/[.[\]]+/g, '-').replace(/-$/, '')

export function getAt(object, path) {
  return path
    .split('.')
    .reduce((value, key) => (value == null ? undefined : value[key]), object)
}

function setAt(object, path, value) {
  const keys = path.split('.')
  const last = keys.pop()
  let target = object
  for (const key of keys) {
    target[key] ??= {}
    target = target[key]
  }
  target[last] = value
}

// Browsers send a text area's line breaks as CRLF
const text = (value) =>
  (typeof value === 'string' ? value : '').replace(/\r\n?/g, '\n')

// The indexes the form sent for a list, in order: `value.stats[0].figure` gives 0
function indexes(payload, prefix) {
  const pattern = new RegExp(
    `^${prefix.replace(/[.[\]]/g, '\\$&')}\\[(\\d+)\\]`
  )
  return [
    ...new Set(
      Object.keys(payload)
        .map((key) => pattern.exec(key)?.[1])
        .filter((index) => index !== undefined)
        .map(Number)
    )
  ].sort((a, b) => a - b)
}

// Each item's parts as sent, trimmed; a blank part is left out, and a blank item dropped
function items(payload, path, parts) {
  return indexes(payload, path)
    .map((index) =>
      Object.fromEntries(
        parts
          .map((part) => [
            part,
            text(payload[`${path}[${index}].${part}`]).trim()
          ])
          .filter(([, value]) => value !== '')
      )
    )
    .filter((item) => Object.keys(item).length > 0)
}

function valueFromForm(field, payload) {
  const { path } = field
  switch (field.type) {
    case 'text':
      return text(payload[path]).trim()
    case 'prose':
      return text(payload[path]).trimEnd()
    case 'texts':
      return indexes(payload, path)
        .map((index) => text(payload[`${path}[${index}]`]).trim())
        .filter((line) => line !== '')
    case 'stats':
      return items(payload, path, ['figure', 'label'])
    case 'quotes':
      return items(payload, path, ['text', 'role'])
    case 'findings':
      return indexes(payload, path)
        .map((index) => {
          const at = `${path}[${index}]`
          const title = text(payload[`${at}.title`]).trim()
          const found = items(payload, `${at}.items`, [
            'figure',
            'text',
            'source'
          ])
          return { ...(title && { title }), items: found }
        })
        .filter((finding) => finding.title || finding.items.length > 0)
    default:
      throw new Error(`Unknown field type: ${field.type}`)
  }
}

/** The section's fields from the posted form, in the shape the backend takes. */
export function fieldsFromForm(section, payload = {}) {
  const fields = {}
  for (const field of section.fields) {
    setAt(fields, field.path, valueFromForm(field, payload))
  }
  return fields
}

// A list's items, and one blank slot more while it has room
const withBlank = (list, max, blank) =>
  list.length < max ? [...list, blank()] : list

/**
 * The section's controls for the page: each field with its value, laid out for its type, and the
 * problem with each part, if any. `errors` is keyed by path.
 */
export function controlsFor(section, fields, errors = {}) {
  return section.fields.map((field) => {
    const { path } = field
    const value = getAt(fields, path)
    const control = { ...field, id: idFor(path), error: errors[path] }
    const part = (at, name) => ({
      name: `${at}.${name}`,
      id: idFor(`${at}.${name}`),
      error: errors[`${at}.${name}`]
    })

    switch (field.type) {
      case 'text':
      case 'prose':
        return { ...control, value: value ?? '' }
      case 'texts':
        return {
          ...control,
          items: withBlank(value ?? [], field.maxItems, () => '').map(
            (line, index) => ({
              name: `${path}[${index}]`,
              id: idFor(`${path}[${index}]`),
              error: errors[`${path}[${index}]`],
              value: line
            })
          )
        }
      case 'stats':
      case 'quotes': {
        const parts =
          field.type === 'stats' ? ['figure', 'label'] : ['text', 'role']
        return {
          ...control,
          items: withBlank(value ?? [], field.maxItems, () => ({})).map(
            (item, index) =>
              Object.fromEntries(
                parts.map((name) => [
                  name,
                  {
                    ...part(`${path}[${index}]`, name),
                    value: item[name] ?? ''
                  }
                ])
              )
          )
        }
      }
      case 'findings':
        return {
          ...control,
          items: withBlank(value ?? [], field.maxItems, () => ({
            items: []
          })).map((finding, index) => {
            const at = `${path}[${index}]`
            return {
              title: { ...part(at, 'title'), value: finding.title ?? '' },
              error: errors[`${at}.items`],
              id: idFor(`${at}.items`),
              items: withBlank(
                finding.items ?? [],
                field.maxSubItems,
                () => ({})
              ).map((item, itemIndex) =>
                Object.fromEntries(
                  ['figure', 'text', 'source'].map((name) => [
                    name,
                    {
                      ...part(`${at}.items[${itemIndex}]`, name),
                      value: item[name] ?? ''
                    }
                  ])
                )
              )
            }
          })
        }
      default:
        throw new Error(`Unknown field type: ${field.type}`)
    }
  })
}

const isBlank = (value) =>
  value === undefined ||
  value === null ||
  (typeof value === 'string' && value.trim() === '') ||
  (Array.isArray(value) && value.length === 0)

/**
 * Where a section stands, for the task list: to do while a field it needs is blank, done once any
 * field has an answer, and optional while it needs nothing and has nothing.
 */
export function sectionStatus(section, card) {
  if (section.fields.some(({ path }) => card.missing.includes(path))) {
    return 'to-do'
  }
  return section.fields.some(({ path }) => !isBlank(getAt(card.fields, path)))
    ? 'done'
    : 'optional'
}

export const isEditable = (card) =>
  ['draft', 'returned'].includes(card.change?.status ?? card.status)

/** A card, or change, sent for review: an editor may correct its wording (FR-018). */
export const isSent = (card) =>
  (card.change?.status ?? card.status) === 'submitted'
