import {randomBytes,createHash,timingSafeEqual} from 'node:crypto'
import {hash,verify,Algorithm} from '@node-rs/argon2'

const digest = value => createHash('sha256').update(value).digest()
const equal = (a,b) => timingSafeEqual(digest(a),digest(b))
const expiresIn = 8*60*60
const validPassword = value => typeof value==='string' && value.length>=15 && value.length<=128
const reply = (status,data={},headers={}) =>
  Response.json(data,{status,headers:{'Cache-Control':'no-store',...headers}})
const cookie = token => ({
  'Set-Cookie':'__Host-tracker='+token+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age='+(token ? expiresIn : 0)
})

export async function provision(username,password) {
  if (!/^[a-zA-Z0-9_.-]{3,40}$/.test(username) || !validPassword(password))
    throw new Error('Invalid username or password length')
  const encoded = await hash(password,{algorithm:Algorithm.Argon2id,memoryCost:19456,timeCost:2,parallelism:1})
  return {username,encoded}
}

export function createGateway({username,encoded,secret,read,admin,edit,now=Date.now}) {
  if (!username || !encoded?.startsWith('$argon2id$') || !secret || secret.length<32 || typeof read!=='function')
    throw new Error('Missing gateway configuration')
  const sessions=new Map(), attempts=new Map()
  let active=0
  async function login(request) {
    const ip=request.headers.get('x-tracker-ip')
    if (!ip || request.headers.get('content-type')!=='application/json') return reply(400)
    for (const [key,item] of attempts) if (item.until<=now()) attempts.delete(key)
    if (active>=2 || attempts.size>=1024) return reply(429)
    const entry=attempts.get(ip) || {count:0,until:now()+600000}
    attempts.set(ip,entry)
    if (++entry.count>10) return reply(429)
    active++
    try {
      const body=await request.json().catch(()=>null)
      if (typeof body?.username!=='string' || !validPassword(body.password)) return reply(401)
      const owner=!!(admin && edit && equal(body.username,admin.username))
      const correct=await verify(owner?admin.encoded:encoded,body.password)
      if ((!owner && !equal(body.username,username)) || !correct) return reply(401)
      attempts.delete(ip)
      const token=randomBytes(32).toString('hex')
      if (sessions.size>=16) sessions.delete(sessions.keys().next().value)
      const identity=owner ? {username:admin.username,admin:true,editing:false} : {username}
      sessions.set(digest(token).toString('hex'),{until:now()+expiresIn*1000,identity})
      return reply(200,identity,cookie(token))
    } finally { active-- }
  }

  return async request=>{
    const {headers,method}=request
    const path=new URL(request.url).pathname
    if (!equal(headers.get('authorization') || '', 'Bearer '+secret)) return reply(403)
    if (method==='POST' && path==='/api/login') return login(request)
    const key=digest(headers.get('x-tracker-session') || '').toString('hex')
    if (method==='POST' && path==='/api/logout') {
      sessions.delete(key)
      return reply(200,{},cookie(''))
    }
    const session=sessions.get(key)
    if (!(session?.until>now())) return reply(401)
    const user=session.identity
    if (path.startsWith('/api/admin/')) {
      if (!user.admin) return reply(403)
      if (method==='POST' && path==='/api/admin/mode') {
        const data=await request.json().catch(()=>null)
        if (typeof data?.editing!=='boolean') return reply(400)
        user.editing=data.editing
        return reply(200,user)
      }
      if (!user.editing) return reply(403)
      if (method==='GET' && path==='/api/admin/hidden') return edit(request,null,'hidden')
      const match=/^\/api\/admin\/([1-9]\d{0,17})\/(add|remove|restore|upload|clear|undo)$/.exec(path)
      if (!match || method!=='POST') return reply(404)
      return edit(request,match[1],match[2])
    }
    if (method!=='GET') return reply(405)
    if (path==='/api/session') return reply(200,user)
    if (path==='/api/songs') return read(path)
    if (/^\/api\/audio\/[1-9]\d{0,17}(?:\/download)?$/.test(path)) return read(path,headers.get('range'))
    return reply(404)
  }
}
