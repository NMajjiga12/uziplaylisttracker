import {Admin} from './Admin.jsx'
import { sortTracks } from '../order.js'
import React, { useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { isTrackPage } from '../soundcloud.js'
import { storedLength } from './storage.js'
import { Accounts } from './Accounts.jsx'
import {Brand, Tape, Icon} from './Artwork.jsx'
import './App.css'

const pageSize = 50
const tabs = ['Current playlist', 'Removed', 'All tracks']
const source='https://soundcloud.com/luvshrimpie/sets/bufminl3qogq'
const dateFormat=new Intl.DateTimeFormat(undefined,{day:'numeric',month:'short',year:'numeric'})
const date = value => value && Number.isFinite(Date.parse(value)) ? dateFormat.format(new Date(value)) : 'Unknown'
function duration(ms) {
  if (!Number(ms)) return 'N/A'
  const seconds = Math.round(ms / 1000)
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')
}

function Player({ track, close }) {
  const [failed, setFailed] = useState(false)
  return <footer>
    <strong>{track.title}</strong>
    {failed ? <span role="alert">Playback failed. Check the imported MP3.</span> :
      <audio autoPlay controls src={'/api/audio/' + track.id} onError={() => setFailed(true)} />}
    <button onClick={close} aria-label="Close player"><Icon name="close"/></button>
  </footer>
}

function Storage({rows,dialog}) {
  const run = useRef(null)
  const [result, setResult] = useState(null)
  useEffect(() => () => run.current?.abort(), [])

  async function verify() {
    if (run.current) return run.current.abort()
    const controller = new AbortController()
    run.current = controller
    const ids = [...new Set(rows.filter(row => row.available).map(row => row.id))]
    const failed = []
    let index = 0, verified = 0, bytes = 0
    const update = () => setResult({total:ids.length, verified, bytes, failed:[...failed],
      active:!!run.current, stopped:controller.signal.aborted})
    update()
    async function next() {
      while (index < ids.length && !controller.signal.aborted && failed.length < 5) {
        const id = ids[index++]
        try {
          const length = await storedLength(id, AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]))
          bytes += length
          verified++
        } catch {
          if (!controller.signal.aborted) failed.push(id)
        }
        update()
      }
    }
    await Promise.all([next(), next()])
    run.current = null
    update()
  }
  return <dialog ref={dialog} aria-labelledby="report-title" onClose={()=>run.current?.abort()}>
    <header><h2 id="report-title">Database report</h2>
      <button aria-label="Close report" onClick={()=>dialog.current.close()}><Icon name="close"/></button>
    </header>
    <p>{rows.filter(row=>row.available).length} of {rows.length} tracks have stored audio, including removed tracks.</p>
    <a href="/api/database" target="_blank" rel="noopener noreferrer">Counts and latest additions (JSON)</a>
    <button onClick={verify} disabled={!rows.length && !result?.active}>
      {result?.active ? 'Stop check' : 'Check stored sizes'}
    </button>
    {result && <output>
      {result.stopped ? 'Stopped. ' : ''}{result.verified} of {result.total} nonempty files confirmed
      {' · '}{(result.bytes / 1048576).toFixed(1)} MiB
      {!!result.failed.length && ' · Could not verify IDs ' + result.failed.join(', ')}
    </output>}
  </dialog>
}

function App({expired, signOut, admin, initialEditing=false}) {
  const [editing,setEditing]=useState(initialEditing)
  const [managed,setManaged]=useState(null)
  const [rows, setRows] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  const [tab, setTab] = useState(0)
  const [term, setTerm] = useState('')
  const [audio, setAudio] = useState('')
  const [sort, setSort] = useState('playlist')
  const dialog=useRef(null)
  const fetching=useRef(false)
  const [page, setPage] = useState(0)
  const [playing, setPlaying] = useState(null)

  async function refresh(force=false) {
    if (fetching.current && force!==true) return
    const token=Symbol()
    fetching.current=token
    setBusy(true)
    try {
      const response = await fetch('/api/songs', { signal: AbortSignal.timeout(15000) })
      if (response.status === 401 && expired) return expired()
      if (!response.ok) throw new Error()
      const catalog=await response.json()
      if (fetching.current!==token) return
      setRows(catalog)
      setError(false)
    } catch { if(fetching.current===token) {setRows([]); setPlaying(null); setError(true)} }
    finally { if(fetching.current===token) {fetching.current=false; setBusy(false)} }
  }
  useEffect(() => {
    refresh()
    const timer = setInterval(() => { if (!document.hidden) refresh() }, 60000)
    return () => clearInterval(timer)
  }, [])

  const current = rows?.filter(row=>row.position!=null).length || 0
  const counts = [current, rows?.filter(row=>row.removed_at).length || 0, rows?.length]
  const filtered = useMemo(() => {
    const query = term.trim().toLowerCase()
    const results=(rows || []).filter(row =>
      (tab === 2 || (tab===1 ? row.removed_at : row.position!=null)) &&
      (!audio || Boolean(row.available) === (audio==='stored')) &&
      [row.title, row.uploader, row.id].some(value => String(value ?? '').toLowerCase().includes(query)))
    return sortTracks(results,sort)
  }, [rows, term, tab, audio, sort])
  const last = Math.max(0, Math.ceil(filtered.length / pageSize) - 1)
  const active = Math.min(page,last)
  const start = active * pageSize
  const checked = rows?.reduce((latest,row)=>row.checked_at>latest ? row.checked_at : latest,'')
  const hasFilters = term || audio
  function reset() {
    setTerm('')
    setAudio('')
    setSort('playlist')
    setPage(0)
  }
  return <div className="dashboard">
    <aside className="sidebar">
      <Brand/>
      <nav aria-label="Library">
        <small>Library</small>
        {tabs.map((name, i) => <button key={name} aria-pressed={tab===i}
          onClick={()=>{setTab(i);setPage(0)}}>
          <Icon name={['current','removed','all'][i]}/>{name}<b>{rows && counts[i]}</b>
        </button>)}
      </nav>
      <div className="tools">
        <small>Tools</small>
        <button disabled={!rows || error} onClick={()=>dialog.current.showModal()}>
          <Icon name="report"/>Database report
        </button>
        <a target="_blank" rel="noopener noreferrer" href={source}><Icon name="external"/>Source playlist</a>
      </div>
      <Tape/>
    </aside>
    <main>
      <header className="bar">
        <span>Library <Icon name="next"/> <strong>{tabs[tab]}</strong></span>
        {checked && <time dateTime={checked}>Synced {new Date(checked).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'})}</time>}
        {signOut || <a href="/cdn-cgi/access/logout" title="End your Cloudflare Access sessions">Sign out</a>}
      </header>
      <div className="workspace">
        <header className="heading">
          <div><h1>Lil Uzi Vert</h1><a href={source} target="_blank" rel="noopener noreferrer">SoundCloud / luvshrimpie <Icon name="external"/></a></div>
          <button className="primary" disabled={busy} onClick={refresh}><Icon name="refresh"/>{busy?'Refreshing':'Refresh library'}</button>
        </header>
        {admin && <Admin editing={editing} setEditing={setEditing} track={managed}
          close={()=>setManaged(null)} changed={async(id,action)=>{
            if (playing?.id===id) setPlaying(null)
            if (action==='add' || action==='restore') {reset();setTab(2);setTerm(id)}
            await refresh(true)
          }}/>}
        <section className="filters" aria-label="Filters">
          <label>Search tracks
            <span className="search"><Icon name="search"/>
              <input type="search" placeholder="Title, uploader or track ID" value={term}
                onChange={e=>{setTerm(e.target.value);setPage(0)}}/>
            </span>
          </label>
          <label>Stored audio
            <select value={audio} onChange={e=>{setAudio(e.target.value);setPage(0)}}>
              <option value="">All tracks</option><option value="stored">With audio</option><option value="missing">Missing audio</option>
            </select>
          </label>
          <button className="reset" disabled={!hasFilters && sort==='playlist'} onClick={reset}>Reset</button>
        </section>
        {rows && !error && <Storage rows={rows} dialog={dialog}/>}
        <section className="catalog" aria-label="Track list" aria-busy={busy}>
          <header className="listbar">
            <h2>Track list</h2>
            <span aria-live="polite">{rows && (filtered.length ? (start+1)+'–'+Math.min(start+pageSize,filtered.length)+' of '+filtered.length : '0 tracks')}</span>
            <label>Sort by
              <select value={sort} onChange={e=>{setSort(e.target.value);setPage(0)}}>
                <option value="playlist">Playlist order</option><option value="date">Newest added</option>
                <option value="title">Track title</option><option value="duration">Longest first</option>
              </select>
            </label>
            {last>0 && <Pagination active={active} last={last} setPage={setPage}/>}
          </header>
          <table>
            <thead><tr><th>#</th><th>Track / ID</th><th>Uploader</th><th>Length</th><th>{tab===1 && sort!=='date'?'Removed':'First seen'}</th><th>Actions</th></tr></thead>
            <tbody>
              {!rows && Array.from({length:8},(_,i)=><tr key={i}>{Array.from({length:6},(_,j)=><td key={j}><div className="skeleton"/></td>)}</tr>)}
              {filtered.slice(start,start+pageSize).map(row=>{
                const selected=playing?.id===row.id
                return <tr key={row.id} aria-current={selected}>
                  <td>{row.manual?'N/A':row.position ?? 'Out'}</td>
                  <td><div className="track">
                    <button className="play" disabled={!row.available}
                      title={!row.available?'No stored audio':selected?'Stop':'Play'}
                      aria-label={(!row.available?'No stored audio for ':selected?'Stop ':'Play ')+row.title}
                      onClick={()=>setPlaying(selected?null:row)}>
                      <svg viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d={selected?'M3 3h10v10H3z':'M4 2l10 6-10 6z'}/></svg>
                    </button>
                    <div><strong title={row.title}>{row.title?.replace(/\p{Cf}/gu,'').trim() || 'Untitled'}</strong><code>{row.id}</code></div>
                  </div></td>
                  <td title={row.uploader}>{row.uploader || 'Unknown'}</td>
                  <td>{row.duration?duration(row.duration):'N/A'}</td>
                  <td>{date(tab===1 && sort!=='date'?row.removed_at:row.first_seen)}</td>
                  <td><div className="actions">
                    {editing ? <button className="manage" onClick={()=>setManaged(row)}>Manage</button> : <>
                    {row.available ? <a aria-label={'Save MP3 of '+row.title} title="Save MP3" download={row.id+'.mp3'}
                      href={'/api/audio/'+row.id+'/download'}><Icon name="download"/></a> : <span>No audio</span>}
                    {isTrackPage(row.permalink) && <a href={row.permalink} target="_blank" rel="noopener noreferrer"
                      title="Open SoundCloud" aria-label={'Open '+row.title+' on SoundCloud'}><Icon name="external"/></a>}
                    </>}
                  </div></td>
                </tr>
              })}
            </tbody>
          </table>
          {error && <p role="alert">Couldn’t refresh the library. Check your connection and retry.</p>}
          {!error && rows && !filtered.length && <p>{!rows.length?'Library empty.':hasFilters?'No tracks match these filters.':'No tracks in this view.'}</p>}
          {last>0 && <Pagination active={active} last={last} setPage={i=>{setPage(i);window.scrollTo(0,0)}}/>}
        </section>
      </div>
      {playing && <Player key={playing.id} track={playing} close={()=>setPlaying(null)}/>}
    </main>
  </div>
}

function Pagination({active,last,setPage}) {
  const first=Math.max(0,Math.min(active-1,last-2))
  return <nav className="pages" aria-label="Track pages">
    <button aria-label="Previous page" disabled={!active} onClick={()=>setPage(active-1)}><Icon name="prev"/></button>
    {Array.from({length:Math.min(3,last+1)},(_,i)=>first+i).map(i=>
      <button key={i} aria-current={active===i?'page':undefined} onClick={()=>setPage(i)}>{i+1}</button>)}
    <button aria-label="Next page" disabled={active===last} onClick={()=>setPage(active+1)}><Icon name="next"/></button>
  </nav>
}

createRoot(document.getElementById('root')).render(<Accounts Library={App}/>)
