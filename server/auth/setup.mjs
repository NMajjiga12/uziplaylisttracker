import {accessSync,constants,writeFileSync,renameSync,unlinkSync} from 'node:fs'
import {randomUUID} from 'node:crypto'
import {pathToFileURL} from 'node:url'
import {text} from 'node:stream/consumers'
import pg from 'pg'
import {provision} from './accounts.mjs'

class InputError extends Error {}

export function validate({username,password,secret,connectionString}) {
  if (typeof username!=='string' || !/^[a-zA-Z0-9_.-]{3,40}$/.test(username))
    throw new InputError('SHARED_USERNAME must contain 3-40 letters, digits, underscores, dots or hyphens.')
  if (typeof password!=='string' || password.length<15 || password.length>128)
    throw new InputError('SHARED_PASSWORD must be 15-128 characters.')
  if (typeof secret!=='string' || !/^[A-Za-z0-9_-]{43,128}$/.test(secret) || secret===password)
    throw new InputError('GATEWAY_SECRET must be separate from the password. Use 64 random hex characters.')
  let url, dbPassword
  try {
    url=new URL(connectionString)
    dbPassword=decodeURIComponent(url.password)
  } catch {
    throw new InputError('DATABASE_URL is malformed. Try DB_PASSWORD using the raw reader password.')
  }
  if (!['postgres:','postgresql:'].includes(url.protocol) || !['127.0.0.1','localhost'].includes(url.hostname)
      || url.username!=='tracker_reader' || !dbPassword || url.search || url.hash
      || url.pathname!=='/tracker' || url.port!=='55432' || /[\s\\]/.test(connectionString))
    throw new InputError('DATABASE_URL must use tracker_reader, loopback port 55432, database tracker and no query string.')
  if (dbPassword===password || dbPassword===secret)
    throw new InputError('Keep the reader password separate from both website and gateway credentials.')
}

async function checkReader(connectionString) {
  const client=new pg.Client({connectionString,connectionTimeoutMillis:5000,statement_timeout:5000,
    options:'-c default_transaction_read_only=on'})
  try {
    await client.connect()
    await client.query(`SELECT s.id,s.first_seen,s.metadata,s.mp3,c.position,c.checked_at,r.removed_at
      FROM songs s LEFT JOIN current_songs c ON c.id=s.id LEFT JOIN removed_songs r ON r.id=s.id LIMIT 0`)
  } catch (error) {
    if (['28P01','28000'].includes(error.code))
      throw new InputError('PostgreSQL rejected tracker_reader. Check DB_PASSWORD or DATABASE_URL.')
    if (error.code==='42501') throw new InputError('tracker_reader lacks permission to read the catalog.')
    if (['42P01','42703'].includes(error.code)) throw new InputError('The tracker database schema does not match the catalog reader.')
    throw new InputError('Reader check failed. Verify the tracker database is reachable at 127.0.0.1:55432.')
  } finally { await client.end().catch(()=>{}) }
}

export async function configure(input, directory='/run/tracker', probe=checkReader) {
  validate(input)
  const {username,password,secret,connectionString,checkOnly}=input
  await probe(connectionString)
  const account=await provision(username,password)
  const temp=directory+'/.setup-'+randomUUID()
  try {
    accessSync(directory,constants.W_OK | constants.X_OK)
    if (checkOnly) return
    writeFileSync(temp,JSON.stringify({...account,secret,connectionString}),{mode:0o600,flag:'wx'})
    renameSync(temp,directory+'/config.json')
  } catch (error) {
    try { unlinkSync(temp) } catch {}
    if (['EACCES','EPERM','EROFS'].includes(error.code))
      throw new InputError('Cannot write /run/tracker. Check the settings volume ownership and mount permissions.')
    throw new InputError('Could not save settings. Check the volume mount and free disk space.')
  }
}

if (import.meta.url===pathToFileURL(process.argv[1]).href) {
  try {
    const input=JSON.parse(await text(process.stdin))
    await configure(input)
    console.log(input.checkOnly ? 'Settings and catalog access verified. Nothing saved.' :
      'Account saved. Restart the shared service to load the new credentials.')
  } catch (error) {
    console.error(error instanceof InputError ? error.message : 'Setup failed internally. Check the shared image and rebuild it.')
    process.exitCode=1
  }
}
