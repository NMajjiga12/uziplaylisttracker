const catalog = (source,edits) => `
  SELECT s.id::text AS id, s.first_seen, c.position, c.checked_at, r.removed_at,
    s.mp3 IS NOT NULL AS available, ${edits?'s.manual, s.muted,':''}
    COALESCE(s.metadata->>'title', s.id::text) AS title,
    COALESCE(s.metadata#>>'{user,username}', s.metadata->>'uploader', '') AS uploader,
    COALESCE(s.metadata->>'permalink_url',s.metadata->>'permalink',s.metadata->>'webpage_url') AS permalink,
    s.metadata->>'duration' AS duration,
    COALESCE(s.metadata->>'downloadable'='true',false) AS downloadable
  FROM ${source} s LEFT JOIN current_songs c ON c.id=s.id LEFT JOIN removed_songs r ON r.id=s.id
  ${edits?'WHERE NOT s.hidden':''}
  ORDER BY c.position NULLS LAST, r.removed_at DESC, s.id`

function bounds(range,size) {
  const match=/^bytes=(\d*)-(\d*)$/.exec(range)
  if (!match || !(match[1] || match[2])) return null
  const start=match[1] ? Number(match[1]) : Math.max(0,size-Number(match[2]))
  const end=match[1] && match[2] ? Math.min(size-1,Number(match[2])) : size-1
  return start<=end ? [start,end] : null
}

export function reader(db, edits=false) {
  const source=edits ? 'public.archive_catalog' : 'songs'
  const visible=edits ? ' AND NOT hidden' : ''
  const listing=catalog(source,edits)
  return async (path,range)=>{
    if (path==='/api/songs') {
      const {rows}=await db.query(listing)
      for (const row of rows) row.duration=Number(row.duration)||0
      return Response.json(rows)
    }
    const [,id,download]=/^\/api\/audio\/(\d+)(\/download)?$/.exec(path)
    const {rows:[file]}=await db.query(`SELECT octet_length(mp3) AS size FROM ${source} WHERE id=$1${visible}`,[id])
    if (!file?.size) return new Response(null,{status:404})
    const {size}=file
    const interval=range ? bounds(range,size) : [0,size-1]
    if (!interval) return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+size}})
    const [start,end]=interval
    const length=end-start+1
    const {rows:[row]}=await db.query(
      `SELECT substring(mp3 from $2::int for $3::int) AS data FROM ${source} WHERE id=$1${visible} AND octet_length(mp3)=$4`,
      [id,start+1,length,size])
    if (!row) return new Response(null,{status:409})
    const headers={'Accept-Ranges':'bytes','Content-Type':'audio/mpeg','Content-Length':String(length)}
    if (range) headers['Content-Range']='bytes '+start+'-'+end+'/'+size
    if (download) headers['Content-Disposition']='attachment; filename="'+id+'.mp3"'
    return new Response(row.data,{status:range?206:200,headers})
  }
}
