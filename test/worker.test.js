import test from 'node:test'
import assert from 'node:assert/strict'
import worker from '../worker/index.js'
import {readFile} from 'node:fs/promises'
import {storedLength} from '../src/frontend/storage.js'

const origin='https://uzi-tracker.sample.workers.dev'
test('workers.dev address, allowed routes and request isolation',async()=>{
  for (const path of ['/','/App.js','/App.css','/api/database','/api/session','/api/songs','/api/audio/1','/api/audio/1/download']) {
    for (const headers of [{},{Authorization:'Basic fixture'},{'Cf-Access-Jwt-Assertion':'one,two'}]) {
      assert.equal((await worker.fetch(new Request(origin+path,{headers}),{})).status,403)
    }
  }
  let requests=0
  const env={TRACKER:{fetch:async request=>{
    requests++
    assert.equal(request.url,'http://127.0.0.1:17841/api/songs')
    assert.equal(request.headers.get('X-Tracker-Access'),'signed')
    assert.equal(request.headers.get('cookie'),null)
    assert.equal(request.headers.get('authorization'),null)
    return new Response(null,{status:302,headers:{location:'https://example.org/'}})
  }}}
  const call=(path,init)=>worker.fetch(new Request(origin+path,init),env)
  assert.equal((await call('/api/songs',{headers:{'X-Tracker-Access':'spoofed'}})).status,403)
  assert.equal((await call('/api/songs',{method:'POST'})).status,405)
  assert.equal((await call('/admin')).status,404)
  assert.equal(requests,0)
  const response=await call('/api/songs?extra=secret',{headers:{
    'Cf-Access-Jwt-Assertion':'signed','X-Tracker-Access':'spoofed',Cookie:'private',Authorization:'private'
  }})
  assert.equal(response.status,502)
  assert.equal(requests,1)
})

test('API responses cannot set browser sessions or echo access headers',async()=>{
  const headers={'Set-Cookie':'fixture=1','X-Tracker-Access':'fixture','Cf-Access-Jwt-Assertion':'fixture'}
  const env={TRACKER:{fetch:async()=>Response.json({service:'fixture'},{headers})}}
  const response=await worker.fetch(new Request(origin+'/api/session',{headers}),env)
  assert.equal(response.status,200)
  assert.equal(response.headers.get('cache-control'),'no-store')
  for(const name of Object.keys(headers)) assert.equal(response.headers.get(name),null)
})

test('Worker preserves API denials, byte ranges and download headers',async ()=>{
  const token='fixture'
  const env={TRACKER:{async fetch(req){
    if(req.headers.get('X-Tracker-Access')!==token) return new Response(null,{status:403})
    const path=new URL(req.url).pathname
    if(path==='/api/audio/12/download'){
      return new Response('abcd',{headers:{'Content-Disposition':'attachment; filename="12.mp3"'}})
    }
    if(path==='/api/audio/12'){
      const range=req.headers.get('range')
      if(range==='bytes=2147483647-') return new Response(null,{status:416,headers:{'Content-Range':'bytes */4'}})
      assert.equal(range,'bytes=1-2')
      return new Response('bc',{status:206,headers:{'Content-Range':'bytes 1-2/4'}})
    }
    const body=path==='/api/songs'?[{id:'12',available:true,position:1}]:{service:'fixture'}
    return Response.json(body,{headers:{'Cache-Control':'no-store'}})
  }}
  }
  const get=(path,headers)=>worker.fetch(new Request(origin+path,{headers:{'Cf-Access-Jwt-Assertion':token,...headers}}),env)
  assert.equal((await get('/api/songs',{'Cf-Access-Jwt-Assertion':'invalid'})).status,403)
  assert.equal((await get('/api/database',{'Cf-Access-Jwt-Assertion':'invalid'})).status,403)
  assert.equal((await (await get('/api/database')).json()).stored_audio,1)
  const size=await storedLength('12',undefined,async (path,options)=>{
    const response=await get(path,options.headers)
    assert.equal(response.status,416)
    assert.equal((await response.clone().arrayBuffer()).byteLength,0)
    return response
  })
  assert.equal(size,4)
  for(const path of ['/api/session','/api/songs']){
    const response=await get(path)
    assert.equal(response.status,200)
    assert.equal(response.headers.get('cache-control'),'no-store')
    await response.arrayBuffer()
  }
  const part=await get('/api/audio/12',{Range:'bytes=1-2'})
  assert.equal(part.status,206)
  assert.equal(part.headers.get('content-range'),'bytes 1-2/4')
  assert.equal(await part.text(),'bc')
  const file=await get('/api/audio/12/download')
  assert.match(file.headers.get('content-disposition'),/12\.mp3/)
  assert.equal(await file.text(),'abcd')
})

test('database report uses only catalog fields and orders new tracks by first_seen',async()=>{
  const rows=Array.from({length:12},(_,i)=>({
    id:String(i+1),title:'Test '+i,position:i?i:null,removed_at:i?null:'2026-12-01',
    available:i>0, first_seen:new Date(Date.UTC(2026,0,i+1)).toISOString(),
    checked_at:i?'2026-12-10T00:00:00Z':null,private_field:'redacted'
  }))
  const req=new Request(origin+'/api/database',{headers:{'Cf-Access-Jwt-Assertion':'fixture'}})
  const env={TRACKER:{fetch:async r=>{
    assert.equal(new URL(r.url).pathname,'/api/songs')
    return Response.json(rows)
  }}}
  const response=await worker.fetch(req,env)
  assert.equal(response.headers.get('cache-control'),'no-store')
  const report=await response.json()
  assert.equal(report.total_songs,12)
  assert.equal(report.unique_ids,12)
  assert.equal(report.duplicate_ids,0)
  assert.equal(report.current_songs,11)
  assert.equal(report.removed_songs,1)
  assert.equal(report.stored_audio,11)
  assert.deepEqual(report.missing_tracks,[{id:'1',title:'Test 0'}])
  assert.equal(report.latest_additions.length,10)
  assert.equal(report.latest_additions[0].id,'12')
  assert.ok(!JSON.stringify(report).includes('redacted'))
  const broken={TRACKER:{fetch:async()=>Response.json([{id:'invalid'}])}}
  assert.equal((await worker.fetch(req,broken)).status,502)
})

test('built web interface is served from the Worker without contacting the API', async()=>{
  const env={ASSETS:{async fetch(req){
    const path=new URL(req.url).pathname
    assert.equal(req.headers.get('cookie'),null)
    const asset=path==='/'?'/index.html':path
    return new Response(await readFile('dist/site'+asset),{headers:{'Content-Type':path==='/'?'text/html':'text/plain'}})
  }}}
  for(const path of ['/','/App.js','/App.css']){
    const req=new Request(origin+path,{headers:{'Cf-Access-Jwt-Assertion':'fixture',Cookie:'private'}})
    const response=await worker.fetch(req,env)
    assert.equal(response.status,200)
    assert.match(response.headers.get('Content-Security-Policy'),/frame-ancestors 'none'/)
    assert.match(response.headers.get('Cache-Control'),/no-store/)
    const body=await response.text()
    if(path==='/App.js') assert.ok(body.includes('/cdn-cgi/access/logout'))
    assert.ok(body.length>0)
    if(path==='/'){
      assert.match(body,/src="\/App.js"/)
      assert.match(body,/href="\/App.css"/)
    }
  }
})
