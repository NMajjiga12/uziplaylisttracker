import test from 'node:test'
import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import {once} from 'node:events'
import {PGlite} from '@electric-sql/pglite'
import {createGateway, provision} from './accounts.mjs'
import {reader} from './catalog.mjs'
import {server} from './server.mjs'
import worker from '../../worker/index.js'

test('one shared account through Worker, HTTP gateway and PostgreSQL',async t=>{
  const db=new PGlite()
  t.after(()=>db.close())
  await db.exec(`
    CREATE TABLE songs(id bigint primary key, metadata jsonb, first_seen timestamptz, mp3 bytea);
    CREATE TABLE current_songs(id bigint, position int, checked_at timestamptz);
    CREATE TABLE removed_songs(id bigint, removed_at timestamptz);
    INSERT INTO songs VALUES (42,'{"title":"Fixture","user":{"username":"example"},"duration":12000}',now(),decode('01020304','hex')),
      (43,'{}',now(),null);
    INSERT INTO current_songs VALUES(42,1,now());
    INSERT INTO removed_songs VALUES(43,now());
  `)
  const secret=randomBytes(32).toString('hex'), password=randomBytes(32).toString('hex')
  const username='shared'
  const config=await provision(username,password)
  assert.ok(!JSON.stringify(config).includes(password))
  let time=Date.now()
  const make=()=>createGateway({...config,secret,read:reader(db),now:()=>time})
  let gateway=make()
  const http=server(req=>gateway(req)).listen(0,'127.0.0.1')
  await once(http,'listening')
  t.after(()=>http.close())
  const backend='http://127.0.0.1:'+http.address().port
  const origin='https://test.example'
  const env={AUTH_MODE:'local',GATEWAY_SECRET:secret,ACCOUNTS:{async fetch(req){
    assert.equal(req.headers.get('cookie'),null)
    return fetch(backend+new URL(req.url).pathname,{method:req.method,headers:req.headers,
      body:req.method==='POST'?await req.text():undefined})
  }}}
  const call=(path,cookie='',data,extra={})=>worker.fetch(new Request(origin+'/api/'+path,{
    method:data?'POST':'GET',body:data?JSON.stringify(data):undefined,
    headers:{origin,cookie,'cf-connecting-ip':'192.0.2.1','content-type':'application/json',...extra}
  }),env)
  assert.equal((await fetch(backend+'/api/session')).status,403)
  for(const path of ['session','songs','database','audio/42','audio/42/download'])
    assert.equal((await call(path)).status,401)
  assert.equal((await call('login','',{username,password},{origin:'https://other.example'})).status,403)
  assert.equal((await call('login','',{username,password:'x'.repeat(2050)})).status,413)
  assert.equal((await call('login','',{username:'other',password})).status,401)
  assert.equal((await call('login','',{username,password:secret})).status,401)
  async function login() {
    const res=await call('login','',{username,password})
    assert.equal(res.status,200)
    assert.deepEqual(await res.json(),{username})
    const cookie=res.headers.get('set-cookie')
    assert.match(cookie,/Secure; HttpOnly; SameSite=Strict/)
    return cookie.split(';')[0]
  }
  const first=await login(),second=await login()
  assert.notEqual(first,second)
  assert.equal((await call('users',first)).status,404)
  assert.equal((await call('password',first,{})).status,405)
  assert.equal((await call('users',first,{})).status,405)
  const rows=await (await call('songs',first)).json()
  assert.equal(rows[0].uploader,'example')
  assert.equal(rows[0].id,'42')
  assert.equal(rows[0].available,true)
  assert.equal((await (await call('database',first)).json()).stored_audio,1)
  const range=await call('audio/42',first,null,{range:'bytes=1-2'})
  assert.equal(range.status,206)
  assert.deepEqual([...await range.bytes()],[2,3])
  assert.equal((await call('audio/42',first,null,{range:'bytes=100-'})).status,416)
  assert.equal((await call('audio/43',first)).status,404)
  assert.match((await call('audio/42/download',first)).headers.get('content-disposition'),/42\.mp3/)
  await call('logout',first,{})
  assert.equal((await call('session',first)).status,401)
  assert.equal((await call('session',second)).status,200)
  time+=8*3600000
  assert.equal((await call('session',second)).status,401)
  const third=await login()
  gateway=make()
  assert.equal((await call('session',third)).status,401)
  for(let i=0;i<10;i++) await call('login','',{})
  assert.equal((await call('login','',{username,password})).status,429)
})
