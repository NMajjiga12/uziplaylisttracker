const limit=24*1024*1024

// Require consecutive MPEG Layer III frames after any leading ID3v2 tag.
function isMP3(bytes) {
  let offset=0
  if (bytes.toString('ascii',0,3)==='ID3') {
    if (bytes.length<10 || bytes.subarray(6,10).some(n=>n>127)) return false
    offset=10+bytes.subarray(6,10).reduce((sum,n)=>128*sum+n,0)
    if (bytes[3]===4 && (bytes[5]&16)) offset+=10
  }
  for(let i=0;i<3;i++) {
    const b=bytes[offset+1], c=bytes[offset+2], version=(b>>3)&3
    if (bytes[offset]!==255 || (b&230)!==226 || version===1) return false
    const rate=[44100,48000,32000][(c>>2)&3]/(version===3?1:version===2?2:4)
    const kbps=(version===3?[0,32,40,48,56,64,80,96,112,128,160,192,224,256,320]:
      [0,8,16,24,32,40,48,56,64,80,96,112,128,144,160])[c>>4]
    if (!rate || !kbps) return false
    offset+=Math.floor((version===3?144000:72000)*kbps/rate)+((c>>1)&1)
    if (offset>bytes.length) return false
  }
  return true
}

const reply=status=>new Response(null,{status})
export function editor(db) {
  let uploading=false
  return async (request,id,action)=>{
    if (action==='hidden') {
      const {rows}=await db.query('SELECT id::text AS id, metadata->>\'title\' AS title FROM public.archive_catalog WHERE hidden ORDER BY id')
      return Response.json(rows)
    }
    if (action==='add') {
      const data=await request.json().catch(()=>null)
      const title=typeof data?.title==='string' && data.title.trim()
      const uploader=typeof data?.uploader==='string' && data.uploader.trim()
      if (!title || title.length>200 || uploader===false || uploader.length>100 ||
          !Number.isInteger(data.duration) || data.duration<0 || data.duration>86400000) return reply(400)
      const result=await db.query(`INSERT INTO public.archive_edits (id,title,uploader,duration)
        SELECT $1::bigint,$2,$3,$4 WHERE NOT EXISTS (SELECT FROM public.archive_catalog WHERE id=$1)
        ON CONFLICT DO NOTHING`,[id,title,uploader,data.duration])
      return reply(result.rowCount?201:409)
    }
    const changes={
      remove:['hidden=true','NOT hidden'],restore:['hidden=false','hidden'],
      clear:['muted=true','NOT hidden AND mp3 IS NOT NULL'],
      undo:['muted=false','NOT hidden AND muted'],
      upload:['audio=$2, muted=false','NOT hidden AND mp3 IS NULL']
    }
    if (!Object.hasOwn(changes,action)) return reply(404)
    const [change,condition]=changes[action]
    const upload=action==='upload'
    if (upload && uploading) return reply(429)
    if (upload) uploading=true
    try {
      const values=[id]
      if (upload) {
        if (request.headers.get('content-type')!=='audio/mpeg' || !request.body) return reply(415)
        let size=0
        const parts=[]
        for await (const part of request.body) {
          size+=part.length
          if (size>limit) return reply(413)
          parts.push(part)
        }
        const audio=Buffer.concat(parts,size)
        if (!isMP3(audio)) return reply(415)
        values.push(audio)
      }
      // Lock the edit row before checking state, including on first edit.
      const client=await db.connect()
      try {
        await client.query('BEGIN')
        await client.query('INSERT INTO public.archive_edits(id) VALUES ($1) ON CONFLICT DO NOTHING',[id])
        await client.query('SELECT id FROM public.archive_edits WHERE id=$1 FOR UPDATE',[id])
        const result=await client.query(`UPDATE public.archive_edits SET ${change}
          WHERE id=$1 AND EXISTS(SELECT FROM public.archive_catalog WHERE id=$1 AND ${condition})`,values)
        await client.query(result.rowCount?'COMMIT':'ROLLBACK')
        return reply(result.rowCount?200:409)
      } catch(error) {
        await client.query('ROLLBACK')
        throw error
      } finally {client.release()}
    } finally {if(upload) uploading=false}
  }
}
