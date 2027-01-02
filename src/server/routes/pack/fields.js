import { idFor } from '#/server/routes/cards/form.js'

/**
 * An entry's form, between the backend's fields and the page's. Each control is named by its
 * field's path, as the backend names it, so what is sent and any problem find their way back.
 */

// More choices than this are a list to choose from, rather than radios
const mostRadios = 6

// The hint for a description, which a page reads out in the image's place
const descriptionHint = 'Say what the image shows'

/** The fields with what the page needs to draw each, and the problem with each, by path. */
export function controlsFor(fields, errors = {}, sent) {
  return fields.map((field) => {
    const control = {
      ...field,
      id: idFor(field.path),
      error: errors[field.path]
    }
    if (field.fields) {
      return { ...control, fields: controlsFor(field.fields, errors, sent) }
    }
    if (field.items) {
      return {
        ...control,
        items: field.items.map((item, index) => ({
          ...item,
          id: `${idFor(item.path)}-item`,
          isFirst: index === 0,
          isLast: index === field.items.length - 1,
          fields: controlsFor(item.fields, errors, sent)
        }))
      }
    }
    if (sent && field.type !== 'media') {
      const typed = sent[field.path]
      control.value =
        field.type === 'yesno' ? typed === 'yes' : (typed ?? control.value)
      control.decoration = sent[`${field.path}#decoration`] === 'yes'
    }
    if (field.type === 'description') control.hint = descriptionHint
    if (field.type === 'choice') {
      const options = field.needed
        ? field.options
        : [{ value: '', text: 'None' }, ...field.options]
      control.asRadios = options.length <= mostRadios
      control.options =
        field.needed && !control.asRadios && !field.value
          ? [{ value: '', text: 'Choose one' }, ...options]
          : options
    }
    if (field.type === 'media') {
      control.isImage = /\.(png|jpe?g|webp|svg)$/.test(field.value)
      control.fileName = field.value.split('/').pop()
      control.href = fileHref(field.value)
    }
    if (field.type === 'prose') {
      control.videos = (field.markers ?? []).filter(({ marker }) =>
        marker.startsWith('[[video')
      ).length
    }
    return control
  })
}

export const fileHref = (path) => `/pack/files?path=${encodeURIComponent(path)}`

/** What was typed, by path, without the form's own parts. */
export function valuesFrom(payload = {}) {
  const { crumb: _, revision: __, seen: ___, do: ____, ...values } = payload
  // One box that was sent twice is not something the form does
  return Object.fromEntries(
    Object.entries(values).filter(([, value]) => typeof value === 'string')
  )
}

// A button's value: what to do, and to which field
const buttons =
  /^(save|check|add|remove|up|down|clear|file):?([A-Za-z0-9_.[\]-]*)((?:#\d+#(?:media|poster|captions))?)$/

/** The button that was pressed: `{ type, path, index, part }`. Enter in a field saves. */
export function pressed(payload = {}) {
  const [, type, path, at] = buttons.exec(payload.do ?? 'save') ?? []
  if (!type) return null
  const [, index, part] = at.split('#')
  return { type, path, ...(part && { index: Number(index), part }) }
}

/** The address of the part of the form an action leaves the person at. */
export function anchorAfter({ type, path }, fields) {
  if (type === 'save') return ''
  const list = type === 'add' ? find(fields, path) : undefined
  if (list?.items?.length) return `#${idFor(list.items.at(-1).path)}-item`
  return `#${idFor(path.replace(/\[\d+\]$/, ''))}`
}

function find(fields, path) {
  for (const field of fields) {
    if (field.path === path) return field
    const below = [
      ...(field.fields ?? []),
      ...(field.items ?? []).flatMap((item) => item.fields)
    ]
    const found = find(below, path)
    if (found) return found
  }
  return undefined
}

/** Problems as the page shows them: by field, and as links at its top. */
export function problemsFor(problems = [], base = '') {
  return {
    errors: Object.fromEntries(
      problems.map(({ field, message }) => [field, message])
    ),
    errorList: problems.map(({ field, message }) => ({
      text: message,
      ...(field && { href: `${base}#${idFor(field)}` })
    }))
  }
}
