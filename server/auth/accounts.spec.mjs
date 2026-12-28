import test from 'node:test'
import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import {PGlite} from '@electric-sql/pglite'
import {createGateway, provision} from './accounts.mjs'
import worker from '../../worker/index.js'

test('private account gateway and Worker enforce roles, session expiry and revocation',async t=>{
  const db=new PGlite()
  t.after(()=>db.close())
  const random=()=>randomBytes(32).toString('hex')
  const secret=random(), password=random(), updated=random()
  await provision(db,'owner',password)
  await assert.rejects(provision(db,'other',password),e=>e.code==='23505')
  const fetch=await createGateway({db,secret,read:(path,range)=>{
    if(path==='/api/songs') return Response.json([{id:'1',available:true}])
    return new Response(null,{status:range?'206':200})
  }})
  const origin='https://test.example'
  const env={AUTH_MODE:'local',ACCOUNTS:{fetch},GATEWAY_SECRET:secret}
  const call=(path,cookie='',data,from=origin)=>worker.fetch(new Request(origin+'/api/'+path,{
    method:data?'POST':'GET',body:JSON.stringify(data),
    headers:{origin:from,cookie,'cf-connecting-ip':'192.0.2.1','content-type':'application/json',range:'bytes=1-2'}
  }),env)
  const login=async(username,value=password)=>{
    const res=await call('login','',{username,password:value})
    assert.equal(res.status,200)
    const c=res.headers.get('set-cookie')
    assert.match(c,/Secure; HttpOnly; SameSite=Strict/)
    return c.split(';')[0]
  }
  assert.equal((await fetch(new Request(origin+'/api/session'))).status,403)
  assert.equal((await call('songs')).status,401)
  assert.equal((await call('audio/12/download')).status,401)
  assert.equal((await call('login','',{username:'owner',password},'https://other.example')).status,403)
  assert.equal((await call('login','',{password:'a'.repeat(2049)})).status,413)
  const owner=await login('owner')
  const manage=(action,username='guest')=>call('users',owner,{action,username,password})
  assert.equal((await manage('create')).status,200)
  assert.equal((await manage('delete','owner')).status,409)
  assert.equal((await (await call('database',owner)).json()).stored_audio,1)
  assert.deepEqual(await (await call('users',owner)).json(),[{username:'guest',enabled:true}])
  let guest=await login('guest')
  assert.equal((await call('songs',guest)).status,200)
  assert.equal((await call('audio/12',guest)).status,206)
  assert.equal((await call('users',guest,{action:'create',username:'new',password})).status,403)
  assert.equal((await call('database',guest)).status,403)
  for (const action of ['revoke','reset','disable']) {
    assert.equal((await manage(action)).status,200)
    assert.equal((await call('session',guest)).status,401)
    if(action==='disable'){
      assert.equal((await call('login','',{username:'guest',password})).status,401)
      await manage('enable')
    }
    guest=await login('guest')
  }
  assert.equal((await call('password',guest,{current:password,password:updated})).status,200)
  assert.equal((await call('songs',guest)).status,401)
  guest=await login('guest',updated)
  await call('logout',guest,{})
  assert.equal((await call('session',guest)).status,401)
  await db.query('UPDATE tracker_auth.sessions SET expires=now()')
  assert.equal((await call('users',owner)).status,401)
  for(let i=0;i<3;i++) await call('login','',{username:'bad',password})
  assert.equal((await call('login','',{username:'bad',password})).status,429)
})
