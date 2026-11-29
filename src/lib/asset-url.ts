// Resolve an artwork/asset path for use as an <img> `src`.
//
// Programme artwork can be configured either as an absolute remote URL or as a
// root-relative path into the public directory (e.g.
// "/images/shows/sundown-sessions-banner.png"). The site is served from a
// configurable base path (Vite `base`, e.g. "/qwerty/" on GitHub Pages), so a
// bare root-relative path would resolve against the domain root and 404. This
// prefixes those paths with the app's base URL while leaving absolute URLs
// (http(s), protocol-relative) and data URIs untouched.
export function resolveAssetUrl(path: string): string {
  if (/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(path)) {
    return path
  }

  if (path.startsWith('/')) {
    return `${import.meta.env.BASE_URL.replace(/\/$/, '')}${path}`
  }

  return path
}
