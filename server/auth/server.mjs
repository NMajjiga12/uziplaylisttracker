import {createServer} from 'node:http'
import {existsSync,readFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import pg from 'pg'
import {createGateway} from './accounts.mjs'
import {editor} from './edit.mjs'
import {reader} from './catalog.mjs'

export function server(gateway) {
  return createServer({requestTimeout:90000},async(req,res)=>{
    try {
      const upload=req.method==='POST' && req.url.endsWith('/upload')
      const parts=[]
      let size=0
      if (!upload) for await (const part of req) {
        size+=part.length
        if (size>2048) return res.writeHead(413).end()
        parts.push(part)
      }
      const result=await gateway(new Request('http://127.0.0.1:17842'+req.url,{
        method:req.method,headers:req.headers,body:upload ? req : size ? Buffer.concat(parts) : undefined,duplex:'half'
      }))
      res.writeHead(result.status,{...Object.fromEntries(result.headers),'cache-control':'no-store'})
      res.end(Buffer.from(await result.arrayBuffer()))
    } catch { res.writeHead(503).end() }
  })
}

if (import.meta.url===pathToFileURL(process.argv[1]).href) {
  const {connectionString,...config}=JSON.parse(readFileSync('/run/tracker/config.json','utf8'))
  const db=new pg.Pool({connectionString,max:4,connectionTimeoutMillis:5000,
    options:'-c default_transaction_read_only=on -c statement_timeout=15000'})
  db.on('error',()=>console.error('Database connection lost'))
  const adminPath='/run/tracker/admin.json'
  let admin,edit
  if (existsSync(adminPath)) {
    const {password,...account}=JSON.parse(readFileSync(adminPath,'utf8'))
    if (account.username===config.username) throw new Error('Admin must have a distinct username')
    const writer=new pg.Pool({host:'127.0.0.1',port:55432,database:'tracker',user:'tracker_editor',
      password,max:2,connectionTimeoutMillis:5000,statement_timeout:15000})
    writer.on('error',()=>console.error('Editor connection lost'))
    admin=account
    edit=editor(writer)
  }
  const read=reader(db,!!edit)
  try {
    const rows=await (await read('/api/songs')).json()
    console.log('Catalog rows',rows.length,'with audio',rows.filter(row=>row.available).length)
  } catch {
    console.error('Read-only catalog check failed. Verify the connection and schema.')
    process.exit(1)
  }
  server(createGateway({...config,read,admin,edit})).listen(17842,'127.0.0.1')
}
