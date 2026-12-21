import { isOpenAsset } from './open-assets.js'

describe('#isOpenAsset', () => {
  test.each([
    '/public/assets/applicationCss-abc123.css',
    '/public/src/client/stylesheets/application.scss',
    '/public/assets/inter-latin-wght-normal-abc123.woff2',
    '/public/assets/ibm-plex-mono-latin-400-normal-abc123.woff'
  ])('opens %s', (pathname) => {
    expect(isOpenAsset(pathname)).toBe(true)
  })

  test.each([
    '/public/assets/application-abc123.js',
    '/public/@vite/client',
    '/public/assets/applicationCss-abc123.css.map',
    '/public/assets/an-image.png',
    '/public/.vite/manifest.json',
    '/public/assets/'
  ])('keeps %s protected', (pathname) => {
    expect(isOpenAsset(pathname)).toBe(false)
  })
})
