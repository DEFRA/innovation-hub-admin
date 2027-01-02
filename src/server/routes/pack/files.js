import Boom from '@hapi/boom'
import Joi from 'joi'

import { getBackendClient } from '#/server/common/helpers/backend-client.js'
import { idFor } from '#/server/routes/cards/form.js'
import { ask } from './backend.js'
import { noticeKey, params } from './controller.js'

// The upload this editor was given: the uploader sends them back to /pack/uploaded with nothing to
// say which it was
const uploadKey = 'packUpload'

const notFound = () => {
  throw Boom.notFound()
}

/** The form an upload is for: an entry's, or the other parts of a card, by its ID. */
const formUrl = ({ kind, key }) =>
  kind === 'experiment' ? `/review/${key}/parts` : `/pack/${kind}/${key}`

const partWords = {
  media: 'a video',
  poster: 'the still shown before a video plays',
  captions: 'a video’s captions'
}

/** Asks the backend for an upload, and shows the form that posts the file straight to CDP's. */
export const fileController = {
  options: {
    validate: {
      params: params({
        kind: Joi.string()
          .pattern(/^[A-Za-z]{1,50}$/)
          .required(),
        key: Joi.string()
          .pattern(/^[a-z0-9-]{1,100}$/)
          .required()
      }).validate.params,
      query: Joi.object({
        target: Joi.string()
          .pattern(/^[A-Za-z0-9_.[\]-]{1,200}$/)
          .required(),
        index: Joi.number().integer().min(0),
        part: Joi.string().valid(...Object.keys(partWords))
      }).and('index', 'part'),
      failAction: notFound
    }
  },
  async handler(request, h) {
    const { target: path, index, part } = request.query
    const entry = request.params
    const answer = await ask(request, 'post', '/pack/uploads', {
      ...entry,
      target: { path, ...(part && { index, part }) }
    })
    if (!answer.ok) throw Boom.notFound()
    const { uploadId, uploadUrl, maxFileSize, accepts } = answer.payload
    request.yar.set(uploadKey, uploadId)

    return h.view('pack/file', {
      pageTitle: 'Upload a file',
      back: `${formUrl(entry)}#${idFor(path)}`,
      what: partWords[part],
      uploadUrl,
      accept: accepts.map((extension) => `.${extension}`).join(','),
      types: accepts.map((extension) => extension.toUpperCase()).join(', '),
      maxSize: `${Math.floor(maxFileSize / (1000 * 1000))} MB`
    })
  }
}

/** Where the uploader sends the editor once it has the file. */
export const uploadedController = {
  handler(request, h) {
    const uploadId = request.yar.get(uploadKey)
    return h.redirect(uploadId ? `/pack/uploads/${uploadId}` : '/pack')
  }
}

/** An upload's state. Each reading moves it on, so "Check again" follows the scan. */
export const uploadController = {
  options: params({ id: Joi.string().guid().required() }),
  async handler(request, h) {
    const answer = await ask(
      request,
      'get',
      `/pack/uploads/${request.params.id}`
    )
    if (!answer.ok) throw Boom.notFound()
    const { status, message, entry, target } = answer.payload
    const back = `${formUrl(entry)}#${idFor(target.path)}`
    if (status === 'done') {
      request.yar.flash(noticeKey, 'File added to the draft')
      return h.redirect(back)
    }

    const failed = status === 'failed'
    const query = new URLSearchParams({
      target: target.path,
      ...(target.part && { index: target.index, part: target.part })
    })
    return h.view('pack/upload', {
      pageTitle: failed ? 'The file was not added' : 'Checking the file',
      failed,
      message,
      back,
      here: request.path,
      again: `/pack/${entry.kind}/${entry.key}/file?${query}`
    })
  }
}

// As the reader's site serves media: opened on its own, a file can run nothing
const fileContentSecurityPolicy =
  "default-src 'none'; style-src 'unsafe-inline'; sandbox"

function addFilePolicy(request, h) {
  const { response } = request
  const headers = response.isBoom ? response.output.headers : response.headers
  headers['content-security-policy'] = fileContentSecurityPolicy
  return h.continue
}

/** A file of the pack, or an upload not yet published, for the forms to show. */
export const showFileController = {
  options: {
    plugins: { blankie: false },
    ext: { onPreResponse: { method: addFilePolicy } },
    validate: {
      query: Joi.object({
        path: Joi.string()
          .pattern(/^media\/[A-Za-z0-9._/-]{1,200}$/)
          // Never a step up, which would leave the backend's files
          .pattern(/\.\./, { invert: true })
          .required()
      }),
      failAction: notFound
    }
  },
  async handler(request, h) {
    const path = request.query.path.split('/').map(encodeURIComponent).join('/')
    const { statusCode, contentType, body } = await getBackendClient().stream(
      `/pack/files/${path}`,
      { userToken: request.auth.artifacts.accessToken }
    )
    if (statusCode !== 200) {
      body?.destroy()
      throw statusCode === 404
        ? Boom.notFound()
        : Boom.badGateway(`The backend did not give the file: ${statusCode}`)
    }
    const response = h
      .response(body)
      .type(contentType)
      .header('cache-control', 'private, max-age=300')
    return /^(text\/html|application\/)/.test(contentType)
      ? response.header('content-disposition', 'attachment')
      : response
  }
}
