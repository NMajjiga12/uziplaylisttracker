import { newest } from '../src/order.js'
const paths = /^\/(?:App\.(?:css|js)|api\/(?:session|songs|database|audio\/[1-9]\d{0,17}(?:\/download)?))?$/
const writes = /^\/api\/(?:login|logout|admin\/(?:mode|[1-9]\d{0,17}\/(?:add|remove|restore|clear|undo|upload)))$/

async function localRequest(request, env, url) {
  const headers = new Headers({Authorization:'Bearer ' + env.GATEWAY_SECRET})
  const token = request.headers.get('cookie')?.match(/(?:^|;\s*)__Host-tracker=([a-f0-9]{64})(?:;|$)/)
  if (token) headers.set('X-Tracker-Session',token[1])
  if (url.pathname.startsWith('/api/audio/') && request.headers.has('range'))
    headers.set('Range',request.headers.get('range'))
  let body
  if (request.method === 'POST') {
    if (request.headers.get('origin') !== url.origin) return deny(403)
    const upload=url.pathname.endsWith('/upload')
    const type=upload?'audio/mpeg':'application/json'
    if (request.headers.get('content-type') !== type) return deny(415)
    if (upload && !token) return deny(401)
    const ip = request.headers.get('cf-connecting-ip')
    if (!ip) return deny(403)
    headers.set('X-Tracker-IP',ip)
    headers.set('Content-Type',type)
    if (upload) {
      if (!request.body || Number(request.headers.get('content-length'))>24*1024*1024) return deny(413)
      return env.ACCOUNTS.fetch(new Request('http://127.0.0.1:17842'+url.pathname,
        {method:'POST',headers,body:request.body,duplex:'half',redirect:'manual'}))
    }
    const reader = request.body?.getReader()
    if (!reader) return deny(400)
    const bytes = new Uint8Array(2048)
    let length = 0
    while (true) {
      const {done,value} = await reader.read()
      if (done) break
      if (length + value.length > bytes.length) {
        await reader.cancel()
        return deny(413)
      }
      bytes.set(value,length)
      length += value.length
    }
    body = bytes.subarray(0,length)
  }
  const path = url.pathname === '/api/database' ? '/api/songs' : url.pathname
  return env.ACCOUNTS.fetch(new Request('http://127.0.0.1:17842'+path,
    {method:request.method,headers,body,redirect:'manual'}))
}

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
  additions.sort(newest)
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
    const local = env.AUTH_MODE === 'local'
    if (env.AUTH_MODE && !local && env.AUTH_MODE !== 'access') return deny(503)
    if (local && (!env.ACCOUNTS || !env.GATEWAY_SECRET || env.GATEWAY_SECRET.length < 32)) return deny(503)
    const url = new URL(request.url)
    const {pathname, protocol} = url
    const write = local && request.method === 'POST' && writes.test(pathname)
    if (request.method !== 'GET' && !write) return deny(405)
    if (protocol !== 'https:') return deny(403)
    if (!paths.test(pathname) && !write && !(local && pathname==='/api/admin/hidden')) return deny(404)
    const assertion = request.headers.get('Cf-Access-Jwt-Assertion')
    if (!local && (!assertion || assertion.includes(','))) return deny(403)

    if (!pathname.startsWith('/api/')) {
      const asset = await env.ASSETS.fetch(new Request(new URL(pathname, request.url)))
      const response = new Response(asset.body, asset)
      response.headers.set('Content-Security-Policy', "default-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'self'")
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
      const upstream = local ? await localRequest(request,env,url) : await env.TRACKER.fetch(new Request('http://127.0.0.1:17841' + (report ? '/api/songs' : pathname), {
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
      if (!local || !write || pathname.startsWith('/api/admin/') || !upstream.ok) response.headers.delete('Set-Cookie')
      response.headers.delete('Authorization')
      response.headers.delete('X-Tracker-Session')
      response.headers.delete('X-Tracker-Access')
      response.headers.delete('Cf-Access-Jwt-Assertion')
      return response
    } catch {
      return deny(502)
    }
  }
}
