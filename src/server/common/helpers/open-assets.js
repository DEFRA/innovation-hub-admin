// The stylesheet and its fonts are open, so the open pages (sign-in, signed out, access refused,
// privacy and cookies) are styled without a session. Every other asset, including all
// JavaScript, needs sign-in (research R11).
const openAsset = /\.(?:s?css|woff2?)$/

export function isOpenAsset(pathname) {
  return openAsset.test(pathname)
}
