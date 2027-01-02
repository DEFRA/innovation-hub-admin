import { config } from '#/config/config.js'
import { onlyFor, roles } from '#/server/plugins/auth.js'
import {
  changeController,
  checkController,
  discardController,
  entryController,
  findController,
  historyController,
  keepController,
  moveController,
  newController,
  publishController,
  removeController,
  removeFormController,
  restoreController,
  saveController,
  startController
} from './controller.js'
import {
  fileController,
  showFileController,
  uploadController,
  uploadedController
} from './files.js'
import { partsController, savePartsController } from './parts.js'
import {
  copyController,
  editingController,
  switchEditingController
} from './switch.js'

const get = (path, controller) => ({ method: 'GET', path, ...controller })
const post = (path, controller) => ({ method: 'POST', path, ...controller })

const entry = '/pack/{kind}/{key}'

const editors = [
  get('/pack', findController),
  get('/pack/new/{kind}', newController),
  post('/pack/new/{kind}', startController),
  get('/pack/files', showFileController),
  get('/pack/uploaded', uploadedController),
  get('/pack/uploads/{id}', uploadController),
  get(entry, entryController),
  post(entry, saveController),
  get(`${entry}/check`, checkController),
  post(`${entry}/publish`, publishController),
  post(`${entry}/discard`, discardController),
  post(`${entry}/keep`, keepController),
  post(`${entry}/move`, moveController),
  get(`${entry}/remove`, removeFormController),
  post(`${entry}/remove`, removeController),
  get(`${entry}/file`, fileController),
  get(`${entry}/history`, historyController),
  get(`${entry}/history/{id}`, changeController),
  post(`${entry}/history/{id}`, restoreController),
  get('/review/{id}/parts', partsController),
  post('/review/{id}/parts', savePartsController)
]

const admins = [
  get('/content/editing', editingController),
  post('/content/editing', switchEditingController),
  get('/content/copy', copyController)
]

/**
 * Editing the rest of the pack (spec 006), for editors; and its switch and the full copy, for
 * admins. They exist only when EDIT_THE_PACK_ENABLED is on.
 */
export const pack = {
  plugin: {
    name: 'pack',
    register(server) {
      if (!config.get('editThePackEnabled')) {
        return
      }
      const allow = (role) => (route) => ({
        ...route,
        options: onlyFor([role], route.options)
      })
      server.route([
        ...editors.map(allow(roles.editor)),
        ...admins.map(allow(roles.admin))
      ])
    }
  }
}
