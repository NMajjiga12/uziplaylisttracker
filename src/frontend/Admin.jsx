import React, {useEffect, useRef, useState} from 'react'

const messages={
  401:'Session expired. Sign in again.',
  403:'Admin mode is off. Refresh the page and enable it again.',
  409:'This ID already exists or the track changed. Refresh and check removed entries.',
  413:'Choose an MP3 up to 24 MiB.',
  415:'Choose a valid MP3 file.',
  429:'An upload is already in progress. Try again shortly.'
}

async function request(path,body) {
  const upload=body instanceof File
  const response=await fetch('/api/admin/'+path,{
    method:body?'POST':'GET',
    headers:body?{'Content-Type':upload?'audio/mpeg':'application/json'}:{},
    body:upload?body:JSON.stringify(body),
    signal:AbortSignal.timeout(upload?90000:15000)
  })
  if (!response.ok) throw new Error(messages[response.status] || 'Request failed. Refresh the library and try again.')
  return response
}

export function Admin({editing,setEditing,track,close,changed}) {
  const [busy,setBusy]=useState(false)
  const [message,setMessage]=useState('')
  const [hidden,setHidden]=useState([])
  const dialog=useRef(null)
  const [panel,setPanel]=useState('')
  useEffect(()=>{
    if (track) {setMessage('');setPanel('track')}
  },[track])
  useEffect(()=>{if(panel) dialog.current.showModal()},[panel])

  async function run(work) {
    setMessage('')
    setBusy(true)
    try { await work() }
    catch(error) {setMessage(error.message)}
    finally {setBusy(false)}
  }
  function save(id,action,data={}) {
    run(async()=>{
      await request(id+'/'+action,data)
      dialog.current.close()
      await changed(id,action)
    })
  }
  function add(event) {
    event.preventDefault()
    const {id,title,uploader,seconds}=Object.fromEntries(new FormData(event.currentTarget))
    save(id,'add',{title,uploader,duration:Number(seconds)*1000})
  }
  function upload(event) {
    event.preventDefault()
    const file=event.currentTarget.elements.mp3.files[0]
    if (file.size>24*1024*1024) return setMessage(messages[413])
    save(track.id,'upload',file)
  }
  const status=message && <output role="alert">{message}</output>
  return <section className="admin" aria-label="Catalog administration">
    <button aria-pressed={editing} disabled={busy} onClick={()=>run(async()=>{
      const response=await request('mode',{editing:!editing})
      setEditing((await response.json()).editing)
    })}>Admin mode {editing?'on':'off'}</button>
    {editing && <>
      <button disabled={busy} onClick={()=>{setMessage('');setPanel('add')}}>Add track</button>
      <button disabled={busy} onClick={()=>run(async()=>{
        setHidden(await (await request('hidden')).json())
        setPanel('hidden')
      })}>Restore tracks</button>
    </>}
    {!panel && status}
    <dialog ref={dialog} onCancel={e=>{if(busy)e.preventDefault()}}
      onClose={()=>{setPanel('');close();setMessage('')}} aria-labelledby="admin-title">
      <header><h2 id="admin-title">{panel==='add'?'Add track':panel==='hidden'?'Restore tracks':'Manage track'}</h2>
        <button disabled={busy} onClick={()=>dialog.current.close()}>Close</button>
      </header>
      <fieldset disabled={busy}>
        {panel==='add' && <form onSubmit={add}>
          <label>SoundCloud track ID<input name="id" inputMode="numeric" pattern="[1-9][0-9]{0,17}" required/></label>
          <label>Title<input name="title" maxLength={200} required/></label>
          <label>Uploader<input name="uploader" maxLength={100}/></label>
          <label>Duration in seconds<input name="seconds" type="number" min="0" max="86400"/></label>
          <p>Saved in All tracks. Choose Manage there to attach an MP3.</p>
          <button className="primary">Add track</button>
        </form>}
        {panel==='hidden' && (hidden.length?hidden.map(row=><button key={row.id}
          onClick={()=>save(row.id,'restore')}>Restore {row.title} ({row.id})</button>):<p>No hidden tracks.</p>)}
        {panel==='track' && track && <>
          <strong>{track.title} <code>{track.id}</code></strong>
          {track.available ? <button onClick={()=>{if(window.confirm('Remove audio from this track? You can restore it later.')) save(track.id,'clear')}}>Remove MP3</button> :
            <form onSubmit={upload}>
              {track.muted && <button type="button" onClick={()=>save(track.id,'undo')}>Restore previous MP3</button>}
              <label>Authorized MP3 up to 24 MiB<input name="mp3" type="file" accept=".mp3,audio/mpeg" required/></label>
              {track.muted && <p>Uploading replaces any previous manual file.</p>}
              <button className="primary">Attach MP3</button>
            </form>}
          <button className="remove" onClick={()=>{if(window.confirm('Remove this entry and its audio from the archive? You can restore both later.')) save(track.id,'remove')}}>Remove track</button>
        </>}
      </fieldset>
      {busy?'Saving…':status}
    </dialog>
  </section>
}
