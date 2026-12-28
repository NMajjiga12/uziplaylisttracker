import { randomBytes, createHash, timingSafeEqual } from 'node:crypto'
import { hash, verify, Algorithm } from '@node-rs/argon2'

const params = {algorithm:Algorithm.Argon2id, memoryCost:19456, timeCost:2, parallelism:1}
const digest = value => createHash('sha256').update(value).digest()
const validName = name => typeof name === 'string' && /^[a-z0-9_-]{3,40}$/.test(name)
const validPassword = value => typeof value === 'string' && value.length >= 15 && value.length <= 128
const cookie = '__Host-tracker'
const reply = (status, data = {}, headers = {}) =>
  Response.json(data, {status, headers:{'Cache-Control':'no-store', ...headers}})
const sessionCookie = token => ({
  'Set-Cookie': cookie + '=' + token + '; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=' + (token ? 28800 : 0)
})

// Run only during provisioning, with a dedicated database owner.
export async function provision(db, username, password) {
  if (!validName(username) || !validPassword(password)) throw new Error('Invalid admin credentials')
  const schema = `
    CREATE SCHEMA IF NOT EXISTS tracker_auth;
    CREATE TABLE IF NOT EXISTS tracker_auth.accounts (
      username text PRIMARY KEY,
      encoded text NOT NULL,
      admin boolean NOT NULL DEFAULT false,
      enabled boolean NOT NULL DEFAULT true,
      generation bigint NOT NULL DEFAULT 0
    );
    CREATE UNIQUE INDEX IF NOT EXISTS one_admin ON tracker_auth.accounts(admin) WHERE admin;
    CREATE TABLE IF NOT EXISTS tracker_auth.sessions (
      digest bytea PRIMARY KEY,
      username text NOT NULL REFERENCES tracker_auth.accounts ON DELETE CASCADE,
      generation bigint NOT NULL,
      expires timestamptz NOT NULL
    );
    CREATE INDEX IF NOT EXISTS session_expiry ON tracker_auth.sessions(expires);
  `
  for (const sql of schema.split(';')) if (sql.trim()) await db.query(sql)
  await db.query('INSERT INTO tracker_auth.accounts(username,encoded,admin) VALUES ($1,$2,true)',
    [username, await hash(password,params)])
}

export async function createGateway({db, secret, read}) {
  if (typeof secret !== 'string' || secret.length < 32 || typeof read !== 'function')
    throw new Error('Missing private gateway configuration')
  const dummy = await hash(randomBytes(32),params)
  const one = async (sql,args) => (await db.query(sql,args)).rows[0]
  // Single CasaOS process. Bound the number of concurrent memory-hard operations.
  let active = 0
  const attempts = new Map()
  function limited(ip, name) {
    const now = Date.now()
    for (const [key,item] of attempts) if (item.until <= now) attempts.delete(key)
    if (attempts.size >= 5000) return true
    for (const key of ['address/' + ip, 'user/' + name]) {
      const item = attempts.get(key) || {count:0, until:now+600000}
      attempts.set(key,item)
      if (++item.count > 10) return true
    }
    return false
  }

  async function handle(request) {
    const {headers,method} = request
    const path = new URL(request.url).pathname
    if (!timingSafeEqual(digest(headers.get('authorization') || ''),digest('Bearer ' + secret))) return reply(403)
    if (method !== 'POST' && method !== 'GET') return reply(405)
    let body
    if (method === 'POST') {
      if (headers.get('content-type') !== 'application/json') return reply(415)
      const raw = await request.text()
      if (raw.length > 2048) return reply(413)
      try { body = JSON.parse(raw) } catch { return reply(400) }
      if (!body || typeof body !== 'object') return reply(400)
    }
    if (path === '/api/login' && method === 'POST') {
      const {username,password} = body
      const ip = headers.get('x-tracker-ip')
      if (!ip || !validName(username) || !validPassword(password)) return reply(401)
      if (limited(ip,username)) return reply(429)
      const user = await one('SELECT * FROM tracker_auth.accounts WHERE username=$1',[username])
      if (!await verify(user?.encoded || dummy,password) || !user?.enabled) return reply(401)
      const token = randomBytes(32).toString('hex')
      await db.query('DELETE FROM tracker_auth.sessions WHERE expires <= now()')
      const created = await one(`INSERT INTO tracker_auth.sessions
        SELECT $1,username,generation,now()+interval '8 hours' FROM tracker_auth.accounts
        WHERE username=$2 AND generation=$3 AND enabled AND encoded=$4 RETURNING username`,
        [digest(token),username,user.generation,user.encoded])
      if (!created) return reply(401)
      return reply(200,{username,admin:user.admin},sessionCookie(token))
    }
    const token = headers.get('x-tracker-session')
    if (path === '/api/logout' && method === 'POST') {
      if (token) await db.query('DELETE FROM tracker_auth.sessions WHERE digest=$1',[digest(token)])
      return reply(200,{},sessionCookie(''))
    }
    if (!token || !/^[a-f0-9]{64}$/.test(token)) return reply(401)
    const user = await one(`SELECT a.* FROM tracker_auth.sessions s JOIN tracker_auth.accounts a
      USING(username,generation) WHERE s.digest=$1 AND a.enabled AND s.expires>now()`,[digest(token)])
    if (!user) return reply(401)
    const {username,admin} = user
    if (method === 'GET') {
      if (path === '/api/session') return reply(200,{username,admin})
      if (path === '/api/users') {
        if (!admin) return reply(403)
        return reply(200,(await db.query('SELECT username,enabled FROM tracker_auth.accounts WHERE NOT admin ORDER BY username')).rows)
      }
      if (path === '/api/database' && !admin) return reply(403)
      if (!/^\/api\/(songs|database|audio\/[1-9]\d{0,17}(?:\/download)?)$/.test(path)) return reply(404)
      return read(path === '/api/database' ? '/api/songs' : path,headers.get('range'))
    }
    if (path === '/api/password') {
      if (!validPassword(body.password) || !validPassword(body.current)) return reply(400)
      if (limited(headers.get('x-tracker-ip'),username)) return reply(429)
      if (!await verify(user.encoded,body.current)) return reply(403)
      const changed = await one(`UPDATE tracker_auth.accounts SET encoded=$1,generation=generation+1
        WHERE username=$2 AND generation=$3 RETURNING username`,[await hash(body.password,params),username,user.generation])
      return changed ? reply(200,{},sessionCookie('')) : reply(409)
    }
    if (!admin) return reply(403)
    if (path !== '/api/users' || !validName(body.username)) return reply(400)
    const {action,password} = body
    if (['create','reset'].includes(action) && !validPassword(password)) return reply(400)
    const commands = {
      create:'INSERT INTO tracker_auth.accounts(username,encoded) VALUES ($1,$2) ON CONFLICT DO NOTHING',
      reset:'UPDATE tracker_auth.accounts SET encoded=$2,generation=generation+1',
      revoke:'UPDATE tracker_auth.accounts SET generation=generation+1',
      disable:'UPDATE tracker_auth.accounts SET enabled=false,generation=generation+1',
      enable:'UPDATE tracker_auth.accounts SET enabled=true,generation=generation+1',
      delete:'DELETE FROM tracker_auth.accounts'
    }
    if (typeof action !== 'string' || !Object.hasOwn(commands,action)) return reply(400)
    const args=[body.username]
    if (action === 'reset' || action === 'create') args.push(await hash(password,params))
    const condition = action === 'create' ? '' : ' WHERE username=$1 AND NOT admin'
    return reply(await one(commands[action]+condition+' RETURNING username',args) ? 200 : 409)
  }

  return async request => {
    const write = request.method === 'POST'
    if (write && active >= 4) return reply(429)
    if (write) active++
    try { return await handle(request) }
    catch { return reply(503) }
    finally { if (write) active-- }
  }
}
