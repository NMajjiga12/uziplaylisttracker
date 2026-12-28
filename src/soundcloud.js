export function isTrackPage(url) {
  return typeof url === 'string' &&
    /^https:\/\/soundcloud\.com\/[a-z0-9_-]+\/[a-z0-9_-]+\/?$/i.test(url)
}
