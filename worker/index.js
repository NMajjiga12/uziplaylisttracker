const paths = /^\/(?:App\.(?:css|js)|api\/(?:session|songs|database|audio\/[1-9]\d{0,17}(?:\/download)?))?$/

function databaseReport(rows) {
  if (!Array.isArray(rows)) throw new Error('Invalid catalog')
  const ids = new Set()
  let current = 0, removed = 0, audio = 0, lastCheck = null
  const missing = [], additions = []
  for (const row of rows) {
    if (!row.id || typeof row.available !== 'boolean') throw new Error('Incomplete catalog')
    const {id, title, uploader, first_seen, position, available, checked_at} = row
    ids.add(String(id))
    if (position != null) current++
    if (row.removed_at != null) removed++
    if (available) audio++
    else missing.push({id, title})
    if (checked_at && (!lastCheck || checked_at > lastCheck)) lastCheck = checked_at
    additions.push({id, title, uploader, first_seen, position, available})
  }
  additions.sort((a,b) => (b.first_seen || '').localeCompare(a.first_seen || '') ||
    String(a.id).localeCompare(String(b.id)))
  return Response.json({
    checked_at:lastCheck, total_songs:rows.length, unique_ids:ids.size,
    duplicate_ids:rows.length-ids.size, current_songs:current, removed_songs:removed,
    stored_audio:audio, missing_audio:missing.length, missing_tracks:missing,
    latest_additions:additions.slice(0,10)
  }, {headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}})
}

function deny(status) {
  return new Response(null, {status, headers:{'Cache-Control':'no-store'}})
}

export default {
  async fetch(request, env) {
    if (request.method !== 'GET') return deny(405)
    const {pathname, protocol} = new URL(request.url)
    if (protocol !== 'https:') return deny(403)
    if (!paths.test(pathname)) return deny(404)
    const assertion = request.headers.get('Cf-Access-Jwt-Assertion')
    if (!assertion || assertion.includes(',')) return deny(403)

    if (!pathname.startsWith('/api/')) {
      const asset = await env.ASSETS.fetch(new Request(new URL(pathname, request.url)))
      const response = new Response(asset.body, asset)
      response.headers.set('Content-Security-Policy', "default-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'")
      response.headers.set('Referrer-Policy', 'no-referrer')
      response.headers.set('X-Content-Type-Options', 'nosniff')
      response.headers.set('Cache-Control', 'no-store')
      return response
    }

    // Forward only the signed assertion. The origin validates it against its own Access audience.
    const headers = new Headers({'X-Tracker-Access':assertion})
    const range = request.headers.get('Range')
    if (range && pathname.startsWith('/api/audio/')) headers.set('Range',range)
    try {
      // Reuse the authenticated PostgreSQL catalog on existing CasaOS deployments.
      const report = pathname === '/api/database'
      const upstream = await env.TRACKER.fetch(new Request('http://127.0.0.1:17841' + (report ? '/api/songs' : pathname), {
        headers, redirect:'manual'
      }))
      if (upstream.status >= 300 && upstream.status < 400) return deny(502)
      if (report) {
        if (!upstream.ok) return deny(upstream.status)
        return databaseReport(await upstream.json())
      }
      const response = new Response(upstream.body, upstream)
      response.headers.set('Cache-Control', 'no-store')
      response.headers.set('X-Content-Type-Options', 'nosniff')
      response.headers.delete('Set-Cookie')
      response.headers.delete('X-Tracker-Access')
      response.headers.delete('Cf-Access-Jwt-Assertion')
      return response
    } catch {
      return deny(502)
    }
  }
}
