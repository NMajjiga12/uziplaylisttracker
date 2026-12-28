import {readFileSync,writeFileSync,renameSync} from 'node:fs'
import {text} from 'node:stream/consumers'
import {verify} from '@node-rs/argon2'
import pg from 'pg'
import {provision} from './accounts.mjs'

const root='/run/tracker/'
try {
  const shared=JSON.parse(readFileSync(root+'config.json','utf8'))
  const {username,password,db}=JSON.parse(await text(process.stdin))
  const account=await provision(username,password)
  const readerPassword=decodeURIComponent(new URL(shared.connectionString).password)
  if (username===shared.username || db.length<15 || db===password ||
      [password,db].some(value=>[shared.secret,readerPassword].includes(value)) ||
      await verify(shared.encoded,password) || await verify(shared.encoded,db))
    throw new Error()
  const client=new pg.Client({host:'127.0.0.1',port:55432,database:'tracker',
    user:'tracker_editor',password:db,connectionTimeoutMillis:5000})
  try {
    await client.connect()
    const {rows:[permissions]}=await client.query(`SELECT
      has_table_privilege('public.archive_edits','UPDATE') AS editor,
      has_any_column_privilege('public.songs','UPDATE') AS unsafe`)
    if (!permissions?.editor || permissions.unsafe) throw new Error()
  } finally {await client.end()}
  writeFileSync(root+'admin.tmp',JSON.stringify({...account,password:db}),{mode:0o600})
  renameSync(root+'admin.tmp',root+'admin.json')
  console.log('Admin saved. Restart the shared gateway to activate it.')
} catch {
  console.error('Check the existing shared settings, separate username and passwords, archive SQL and tracker_editor access.')
  process.exitCode=1
}
