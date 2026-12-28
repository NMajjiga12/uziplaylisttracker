import React, { useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { isTrackPage } from '../soundcloud.js'
import { storedLength } from './storage.js'
import { Accounts } from './Accounts.jsx'
import './App.css'

const pageSize = 50
const tabs = ['Current', 'Removed', 'All tracks']
const date = value => new Date(value).toLocaleDateString(undefined, { day:'numeric', month:'short', year:'numeric' })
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
    <button onClick={close}>Close</button>
  </footer>
}

function Storage({rows}) {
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
  return <details className="storage">
    <summary>Database report</summary>
    <a href="/api/database" target="_blank" rel="noopener noreferrer">Counts and latest additions (JSON)</a>
    <button onClick={verify} disabled={!rows.length && !result?.active}>
      {result?.active ? 'Stop check' : 'Check stored sizes'}
    </button>
    {result && <output>
      {result.stopped ? 'Stopped. ' : ''}{result.verified} of {result.total} nonempty files confirmed
      {' · '}{(result.bytes / 1048576).toFixed(1)} MiB
      {!!result.failed.length && ' · Could not verify IDs ' + result.failed.join(', ')}
    </output>}
  </details>
}

function App({localUser, expired, signOut, settings}) {
  const [rows, setRows] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  const [tab, setTab] = useState(0)
  const [term, setTerm] = useState('')
  const [local, setLocal] = useState(false)
  const [downloadable, setDownloadable] = useState(false)
  const [page, setPage] = useState(0)
  const [playing, setPlaying] = useState(null)

  async function refresh() {
    setBusy(true)
    try {
      const response = await fetch('/api/songs', { signal: AbortSignal.timeout(15000) })
      if (response.status === 401 && expired) return expired()
      if (!response.ok) throw new Error()
      setRows(await response.json())
      setError(false)
    } catch { setRows([]); setPlaying(null); setError(true) }
    finally { setBusy(false) }
  }
  useEffect(() => {
    refresh()
    const timer = setInterval(() => { if (!document.hidden) refresh() }, 60000)
    return () => clearInterval(timer)
  }, [])

  const current = rows?.filter(row => row.position).length || 0
  const counts = [current, (rows?.length || 0) - current, rows?.length]
  const filtered = useMemo(() => {
    const query = term.trim().toLowerCase()
    return (rows || []).filter(row =>
      (tab === 2 || Boolean(row.removed_at) === (tab === 1)) &&
      (!local || row.available) &&
      (!downloadable || row.downloadable) &&
      [row.title, row.uploader, row.id].some(value => value?.toLowerCase().includes(query)))
  }, [rows, term, tab, local, downloadable])
  const last = Math.max(0, Math.ceil(filtered.length / pageSize) - 1)
  const start = Math.min(page, last) * pageSize
  const checked = rows?.[0]?.checked_at
  return <main>
    <header>
      <svg viewBox="0 0 86 54" aria-hidden="true">
        <path fill="currentColor" fillRule="evenodd" d="M0 0H86V54H0Z M7 7H79V37H7Z M15 54L19 42H67L71 54Z"/>
        <path stroke="currentColor" strokeWidth="5" fill="none" d="M23 14H63A8 8 0 0 1 63 30H23A8 8 0 0 1 23 14Z"/>
        <circle cx="23" cy="22" r="4" fill="currentColor"/><circle cx="63" cy="22" r="4" fill="currentColor"/>
      </svg>
      <div><small>SoundCloud / luvshrimpie</small><h1>Lil Uzi Vert</h1></div>
      <aside>{checked && <span>Synced {new Date(checked).toLocaleString()}</span>}
        <button disabled={busy} onClick={refresh}>Refresh library</button>
        {signOut || <a href="/cdn-cgi/access/logout" title="End your Cloudflare Access sessions">Sign out</a>}
      </aside>
    </header>
    {settings}
    <nav aria-label="Library">
      {tabs.map((name, i) => <button key={name} aria-pressed={tab === i}
        onClick={() => { setTab(i); setPage(0) }}>{name} <b>{rows && counts[i]}</b></button>)}
    </nav>
    <section aria-label="Filters">
      <input type="search" aria-label="Search tracks" placeholder="Search title, uploader or ID"
        value={term} onChange={e => { setTerm(e.target.value); setPage(0) }} />
      <label><input type="checkbox" checked={local} onChange={e => { setLocal(e.target.checked); setPage(0) }} /> With audio</label>
      <label><input type="checkbox" name="downloadable" checked={downloadable}
        onChange={e => { setDownloadable(e.target.checked); setPage(0) }} /> Downloads enabled on SoundCloud</label>
      <span aria-live="polite">{rows && filtered.length + (filtered.length === 1 ? ' track' : ' tracks')}</span>
    </section>
    {rows && !error && (!localUser || localUser.admin) && <Storage rows={rows}/>}
    {error && <p role="alert">Couldn’t refresh the library. Reload to renew your Cloudflare sign-in or check your connection.</p>}
    <table>
      <thead><tr><th>#</th><th>Track / ID</th><th>Uploader</th><th>Time</th><th>{tab === 1 ? 'Removed' : 'First seen'}</th><th>Audio</th></tr></thead>
      <tbody>
        {!rows && !error && Array.from({length:7}, (_, i) => <tr key={i}><td colSpan="6"><div className="skeleton"/></td></tr>)}
        {filtered.slice(start, start + pageSize).map(row => <tr key={row.id} aria-current={playing?.id === row.id}>
          <td>{row.position ?? 'Out'}</td>
          <td><strong>{row.title}</strong><code>{row.id}
            {isTrackPage(row.permalink) && <a className="source" href={row.permalink} target="_blank"
              rel="noopener noreferrer" aria-label={'Open ' + row.title + ' on SoundCloud'}>Open SoundCloud</a>}
          </code></td>
          <td>{row.uploader || 'Unknown'}</td>
          <td>{duration(row.duration)}</td>
          <td>{date(tab === 1 ? row.removed_at : row.first_seen)}</td>
          <td>{row.available ? <>
            <button onClick={() => setPlaying(playing?.id === row.id ? null : row)}>
              {playing?.id === row.id ? 'Stop' : 'Play'}</button>
            <a download={row.id + '.mp3'} href={'/api/audio/' + row.id + '/download'}>Save MP3</a>
          </> : 'No audio'}</td>
        </tr>)}
      </tbody>
    </table>
    {!error && rows && !filtered.length && <p>{!rows.length ? 'Library empty.' :
      term || local || downloadable ? 'No tracks match these filters.' : 'No tracks in this view.'}</p>}
    {last > 0 && <section>
      <button disabled={!start} onClick={() => setPage(start / pageSize - 1)}>Previous</button>
      Page {start / pageSize + 1} of {last + 1}
      <button disabled={page >= last} onClick={() => setPage(page + 1)}>Next</button>
    </section>}
    {playing && <Player key={playing.id} track={playing} close={() => setPlaying(null)} />}
  </main>
}

createRoot(document.getElementById('root')).render(<Accounts Library={App}/>)
