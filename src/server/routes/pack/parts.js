import Boom from '@hapi/boom'
import Joi from 'joi'

import { ask, read } from './backend.js'
import { fileUrl, noticeKey, params, savedBy } from './controller.js'
import {
  anchorAfter,
  controlsFor,
  pressed,
  problemsFor,
  valuesFrom
} from './fields.js'

/**
 * The parts of a card its own form keeps as they are, such as a named drawing or a video (spec 006).
 * An editor changes them in a change of the card, which then goes through its review.
 */
const onCard = params({ id: Joi.string().guid().required() })
const backendUrl = ({ id }) => `/playcards/${id}/parts`

async function showParts(request, h, { refused, sent } = {}) {
  const parts = await read(request, backendUrl(request.params))
  const { errors, errorList } = problemsFor(refused?.problems ?? parts.problems)
  const [notice] = request.yar.flash(noticeKey)
  return h
    .view('pack/parts', {
      pageTitle: `${refused || errorList.length ? 'Error: ' : ''}Other parts of ${parts.title}`,
      parts,
      notice: refused ? undefined : notice,
      cardUrl: `/cards/${request.params.id}`,
      controls: controlsFor(parts.fields, errors, sent),
      errorList:
        refused && errorList.length === 0
          ? [{ text: refused.message }]
          : errorList
    })
    .code(refused?.statusCode ?? 200)
}

export const partsController = {
  options: onCard,
  handler: (request, h) => showParts(request, h)
}

export const savePartsController = {
  options: { ...onCard, payload: { maxBytes: 2 * 1000 * 1000 } },
  async handler(request, h) {
    const button = pressed(request.payload)
    if (!button) throw Boom.badRequest()
    const saved = await ask(
      request,
      'put',
      backendUrl(request.params),
      savedBy(button, request.payload)
    )
    if (!saved.ok) {
      return showParts(request, h, {
        refused: saved,
        sent: valuesFrom(request.payload)
      })
    }
    if (button.type === 'file') {
      return h.redirect(
        fileUrl(`/pack/experiment/${request.params.id}`, button)
      )
    }
    if (button.type === 'save') request.yar.flash(noticeKey, 'Saved')
    return h.redirect(
      `/review/${request.params.id}/parts${anchorAfter(button, saved.payload.fields)}`
    )
  }
}
