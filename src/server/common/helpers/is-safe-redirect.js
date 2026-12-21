// Open-redirect prevention: is this URL a path on this service?
//
// Sign-in takes the page to return to afterwards, so an attacker could try
// to send people elsewhere: https://evil.example, //evil.example, or forms
// browsers read the same way, such as /\evil.example or /<tab>/evil.example.
// Rather than list them, the URL is parsed as a browser would, against a
// placeholder origin, and must still be on that origin.

const placeholderOrigin = 'http://placeholder.invalid'

export function isSafeRedirect(url) {
  if (!url || typeof url !== 'string' || !url.startsWith('/')) {
    return false
  }

  try {
    return new URL(url, placeholderOrigin).origin === placeholderOrigin
  } catch {
    return false
  }
}
