import test from 'node:test'
import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import {mkdtempSync,readFileSync,readdirSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {verify} from '@node-rs/argon2'
import {configure,validate} from './setup.mjs'

const random=()=>randomBytes(32).toString('hex')
const url=new URL('postgresql://127.0.0.1:55432/tracker')
url.username='tracker_reader'
url.password=random()
const data={username:'sample',password:random(),secret:random(),connectionString:url.href}

test('field errors are specific and do not disclose input',()=>{
  for(const [key,value,field] of [['username','*','SHARED_USERNAME'],['password','tiny','SHARED_PASSWORD'],
    ['secret','tiny','GATEWAY_SECRET'],['connectionString','invalid','DATABASE_URL']]) {
    assert.throws(()=>validate({...data,[key]:value}),error=>
      error.message.includes(field) && !error.message.includes(value) && !error.message.includes(data.secret))
  }
})

test('check mode and failed checks leave settings unchanged, saved password is hashed',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'shared-setup-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const probe=async value=>assert.equal(value,data.connectionString)
  await configure({...data,checkOnly:true},dir,probe)
  assert.deepEqual(readdirSync(dir),[])
  await configure(data,dir,probe)
  const contents=()=>readFileSync(join(dir,'config.json'),'utf8')
  const original=contents()
  assert.equal(original.includes(data.password),false)
  assert.ok(await verify(JSON.parse(original).encoded,data.password))
  await assert.rejects(configure({...data,secret:random()},dir,async()=>{throw new Error('DB offline')}))
  assert.equal(contents(),original)
  assert.deepEqual(readdirSync(dir),['config.json'])
})
