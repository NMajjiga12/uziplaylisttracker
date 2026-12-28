import React, { useEffect, useState } from 'react'
import { Brand } from './Artwork.jsx'

async function account(path, body) {
  const response=await fetch('/api/'+path, {
    redirect:'error', cache:'no-store', signal:AbortSignal.timeout(15000),
    ...(body ? {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)} : {})
  })
  if (response.status===401 && path==='session') return null
  if (!response.ok) throw new Error(response.status===429 ? 'Wait ten minutes before trying again.' :
    response.status===401 ? 'Check the username and password.' : 'Unable to reach the library.')
  return response.json()
}

export function Accounts({Library}) {
  const [user,setUser]=useState(undefined)
  const [message,setMessage]=useState('')
  const [busy,setBusy]=useState(false)
  useEffect(()=>{account('session').then(setUser).catch(()=>setMessage('Unable to verify your session.'))},[])
  async function login(event) {
    event.preventDefault()
    const form=event.currentTarget
    const data=Object.fromEntries(new FormData(form))
    setBusy(true)
    setMessage('')
    try { setUser(await account('login',data)) }
    catch (error) {
      form.elements.password.value=''
      setMessage(error.name==='Error' ? error.message : 'Connection failed. Try again.')
    } finally { setBusy(false) }
  }
  const exit=()=>{setMessage('');setUser(null)}
  if (user===undefined) return <main aria-busy={!message}>{message ?
    <p role="alert">{message} <a href="/">Retry</a></p> : <div className="skeleton"/>}</main>
  if (!user) return <main className="login">
    <Brand/>
    <form className="account" method="post" onSubmit={login}>
      <h1>Sign in to the archive</h1>
      <label>Username<input name="username" autoComplete="username" autoCapitalize="none" required maxLength={40}/></label>
      <label>Password<input type="password" name="password" autoComplete="current-password" required maxLength={128}/></label>
      <button disabled={busy}>{busy?'Signing in…':'Sign in'}</button>
      <output role="status">{message}</output>
    </form>
  </main>
  if (!user.username) return <Library/>
  return <Library admin={user.admin} initialEditing={user.editing} expired={exit} signOut={<button onClick={()=>account('logout',{}).then(exit)
    .catch(()=>window.alert('Sign-out failed. Retry.'))}>Sign out</button>}/>
}
