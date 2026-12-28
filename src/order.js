function timestamp(row) {
  const value=Date.parse(row.first_seen)
  return Number.isFinite(value) ? value : -Infinity
}

export function newest(a,b) {
  return timestamp(b)-timestamp(a) || (b.position ?? -1)-(a.position ?? -1) ||
    String(b.id).localeCompare(String(a.id),'en',{numeric:true})
}

const titles=new Intl.Collator('en',{numeric:true,sensitivity:'base'})
const clean=row=>(row.title || '').replace(/\p{Cf}/gu,'').trim()
function byTitle(a,b) {
  const left=clean(a), right=clean(b)
  return Number(!left)-Number(!right) || titles.compare(left,right)
}

export function sortTracks(rows,sort) {
  if (sort==='date') return rows.sort(newest)
  if (sort==='title') return rows.sort(byTitle)
  if (sort==='duration') return rows.sort((a,b)=>(Number(b.duration)||0)-(Number(a.duration)||0))
  return rows // The catalog already supplies playlist order, then archived rows.
}
