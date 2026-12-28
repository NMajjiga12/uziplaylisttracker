import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {randomBytes} from 'node:crypto'
import {PGlite} from '@electric-sql/pglite'
import {once} from 'node:events'
import {createGateway,provision} from './accounts.mjs'
import {reader} from './catalog.mjs'
import {editor} from './edit.mjs'
import {server} from './server.mjs'
import worker from '../../worker/index.js'

test('admin mode through Worker, HTTP and isolated PostgreSQL with real role grants',async t=>{
  const db=new PGlite()
  t.after(()=>db.close())
  await db.exec(`CREATE ROLE tracker_reader;
    CREATE TABLE songs(id bigint primary key,metadata jsonb,first_seen timestamptz,mp3 bytea);
    CREATE TABLE current_songs(id bigint,position int,checked_at timestamptz);
    CREATE TABLE removed_songs(id bigint,removed_at timestamptz);
    INSERT INTO songs VALUES (42,'{"title":"Example"}',now(),NULL);
    INSERT INTO current_songs VALUES(42,1,now());
    GRANT SELECT ON current_songs,removed_songs TO tracker_reader;`)
  const sql=readFileSync(new URL('archive.sql',import.meta.url),'utf8')
  await db.exec('CREATE DATABASE tracker')
  await db.exec(sql)
  await db.exec(sql)
  const as=role=>({query:async(sql,args)=>{
    await db.exec('SET ROLE '+role)
    const result=await db.query(sql,args)
    return {...result,rowCount:result.affectedRows}
  }})
  const writer=as('tracker_editor')
  writer.connect=async()=>({...writer,release(){}})
  const key=()=>randomBytes(32).toString('hex')
  const password=key(),owner=key(),secret=key()
  const gateway=createGateway({...await provision('viewer',password),secret,
    admin:await provision('owner',owner),edit:editor(writer),read:reader(as('tracker_reader'),true)})
  const http=server(gateway).listen(0,'127.0.0.1')
  await once(http,'listening')
  t.after(()=>http.close())
  const env={AUTH_MODE:'local',GATEWAY_SECRET:secret,ACCOUNTS:{fetch:r=>fetch(
    'http://127.0.0.1:'+http.address().port+new URL(r.url).pathname,
    {method:r.method,headers:r.headers,body:r.body,duplex:'half'})}}
  const origin='https://example.test'
  const call=(path,cookie='',data,extra={})=>worker.fetch(new Request(origin+'/api/'+path,{
    method:data?'POST':'GET',body:Buffer.isBuffer(data)?data:JSON.stringify(data),
    headers:{origin,cookie,'cf-connecting-ip':'192.0.2.2',
      'content-type':Buffer.isBuffer(data)?'audio/mpeg':'application/json',...extra}
  }),env)
  const login=async(username,password)=>(await call('login','',{username,password})).headers.get('set-cookie').split(';')[0]
  const shared=await login('viewer',password),admin=await login('owner',owner)
  const edit=(path,data={},extra)=>call('admin/'+path,admin,data,extra)
  const songs=async()=>await (await call('songs',shared)).json()
  assert.equal((await call('admin/mode',shared,{editing:true})).status,403)
  assert.equal((await call('admin/42/remove',shared,{})).status,403)
  assert.equal((await edit('42/remove')).status,403)
  assert.equal((await edit('mode',{editing:true})).status,200)
  assert.equal((await edit('42/remove',{},{origin:'https://other.test'})).status,403)
  const record={title:'Manual',uploader:'',duration:1000}
  assert.equal((await edit('42/add',record)).status,409)
  assert.equal((await edit('43/add',record)).status,201)
  assert.equal((await edit('43/add',record)).status,409)
  assert.equal((await songs())[1].manual,true)
  const frame=Buffer.alloc(417)
  frame.set([255,251,144,0])
  const mp3=Buffer.concat([frame,frame,frame])
  assert.equal((await edit('42/upload',Buffer.from('bad'))).status,415)
  assert.equal((await edit('42/upload',mp3)).status,200)
  assert.equal((await edit('42/upload',mp3)).status,409)
  assert.equal((await songs())[0].available,true)
  assert.deepEqual(Buffer.from(await (await call('audio/42/download',shared)).arrayBuffer()),mp3)
  assert.equal((await edit('42/clear')).status,200)
  assert.equal((await call('audio/42',shared)).status,404)
  assert.equal((await edit('42/undo')).status,200)
  assert.equal((await edit('42/remove')).status,200)
  assert.equal((await call('audio/42',shared)).status,404)
  assert.equal((await songs()).length,1)
  assert.equal((await (await call('admin/hidden',admin)).json())[0].id,'42')
  assert.equal((await edit('42/restore')).status,200)
  assert.equal((await songs())[0].available,true)
  assert.equal((await edit('mode',{editing:false})).status,200)
  assert.equal((await edit('43/remove')).status,403)
  await db.exec("RESET ROLE; INSERT INTO songs VALUES (43,'{}',now(),NULL)")
  assert.equal((await songs()).length,2)
  await db.exec('RESET ROLE')
  assert.equal((await db.query('SELECT count(mp3)::int AS n FROM songs')).rows[0].n,0)
})
