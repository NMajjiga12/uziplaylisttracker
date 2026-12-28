const site = new URL('https://uzi-tracker.nmajjiga.workers.dev')
const shared = !process.argv.includes('--access')
const paths = ['/', '/App.css', '/App.js', '/api/session', '/api/songs', '/api/database',
  '/api/audio/1', '/api/audio/1/download']

// Request no credentials and never follow a redirect into a login flow.
for (const path of paths) {
  try {
    const response = await fetch(new URL(path, site), {
      redirect:'manual', credentials:'omit', signal:AbortSignal.timeout(15000)
    })
    await response.body?.cancel()
    if (shared) {
      const expected=path.startsWith('/api/')?401:200
      if (response.status!==expected) throw new Error('Unexpected anonymous response '+response.status)
      console.log(path,response.status)
      continue
    }
    const location = new URL(response.headers.get('location') || '/', site)
    if (![302,303,307,308].includes(response.status) ||
        !/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(location.origin) ||
        !location.pathname.startsWith('/cdn-cgi/access/login/')) {
      throw new Error('Unexpected anonymous response ' + response.status)
    }
    console.log(path, response.status, 'Cloudflare Access')
  } catch (error) {
    console.error(path, error.message)
    process.exitCode = 1
  }
}
if (!process.exitCode) console.log('Signed-out checks passed. Sign in separately to verify the library.')
