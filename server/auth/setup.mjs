import {writeFileSync,renameSync} from 'node:fs'
import {provision} from './accounts.mjs'
import {text} from 'node:stream/consumers'

try {
  const {username,password,secret,connectionString}=JSON.parse(await text(process.stdin))
  const url=new URL(connectionString)
  if (!['postgres:','postgresql:'].includes(url.protocol) || !['127.0.0.1','localhost'].includes(url.hostname)
    || url.username!=='tracker_reader' || !url.password || url.search || url.hash || url.pathname!=='/tracker'
    || url.port!=='55432') throw new Error()
  if (!/^[A-Za-z0-9_-]{43,128}$/.test(secret) || secret===password) throw new Error()
  const config={...await provision(username,password),secret,connectionString}
  const path='/run/tracker/config.json'
  writeFileSync(path+'.new',JSON.stringify(config),{mode:0o600})
  renameSync(path+'.new',path)
  console.log('Account saved. Restart the shared service to load the new credentials.')
} catch {
  console.error('Setup failed. Check the username, password length, gateway key and reader URL.')
  process.exitCode=1
}
