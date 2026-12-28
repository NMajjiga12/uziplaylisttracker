import React, { useEffect, useState } from 'react'

async function account(path, body) {
  const response = await fetch('/api/'+path, {
    redirect:'error', cache:'no-store', signal:AbortSignal.timeout(15000),
    ...(body ? {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)} : {})
  })
  if (response.status === 401 && path === 'session') return null
  if (!response.ok) throw new Error({
    401:'Check your username and password.', 403:'Access denied. Check your current password.',
    409:'That account already exists or has changed.', 429:'Too many attempts. Please wait and retry.'
  }[response.status] || 'Could not complete the request.')
  return response.json()
}

const username = <label>Username<input name="username" autoComplete="username" required
  pattern="[a-z0-9_\-]{3,40}" title="3 to 40 lowercase letters, numbers, underscores or hyphens"/></label>

function Password({current=false, name='password', label='Password'}) {
  return <label>{label}<input type="password" required name={name} minLength={15} maxLength={128}
    autoComplete={current ? 'current-password' : 'new-password'}/></label>
}

function Action({submit, children, label}) {
  const [pending,setPending] = useState(false)
  const [message,setMessage] = useState('')
  async function run(event) {
    event.preventDefault()
    const form=event.currentTarget
    setPending(true)
    setMessage('')
    try {
      await submit(Object.fromEntries(new FormData(form)))
      form.reset()
      setMessage('Saved.')
    } catch (error) {
      setMessage(error.name === 'Error' ? error.message : 'Connection failed. Try again.')
    } finally { setPending(false) }
  }
  return <form className="account" method="post" onSubmit={run}>
    {children}<button disabled={pending}>{label}</button>
    <output role="status">{message}</output>
  </form>
}

function Users() {
  const [users,setUsers]=useState([])
  const [error,setError]=useState('')
  const refresh=async()=>setUsers(await account('users'))
  useEffect(()=>{refresh().catch(()=>setError('Could not load users.'))},[])
  async function change(data) {
    if (data.action==='delete' && !window.confirm('Delete '+data.username+' and revoke all sessions?')) return
    await account('users',data)
    setError('')
    await refresh()
  }
  return <>
    <h3>Manage users</h3>
    <Action label="Create user" submit={data=>change({...data,action:'create'})}>
      {username}<Password label="Initial password (15+ characters)"/>
    </Action>
    {error && <p role="alert">{error}</p>}
    {users.map(user=><details key={user.username}>
      <summary>{user.username} · {user.enabled?'Active':'Disabled'}</summary>
      <Action label="Reset password" submit={data=>change({...data,username:user.username,action:'reset'})}>
        <Password label="New password (15+ characters)"/>
      </Action>
      <Action label="Apply" submit={data=>change({...data,username:user.username})}>
        <label>Account action<select name="action">
          <option value="revoke">Revoke sessions</option>
          {user.enabled?<option value="disable">Disable</option>:<option value="enable">Enable</option>}
          <option value="delete">Delete user</option>
        </select></label>
      </Action>
    </details>)}
  </>
}

export function Accounts({Library}) {
  const [user,setUser]=useState(undefined)
  const [failed,setFailed]=useState(false)
  useEffect(()=>{account('session').then(setUser).catch(()=>setFailed(true))},[])
  if (failed) return <main role="alert">Unable to verify your session. <a href="/">Retry sign-in</a></main>
  if (user===undefined) return <main aria-busy="true"><div className="skeleton"/></main>
  if (!user) return <main className="login">
    <small>Playlist archive</small><h1>Lil Uzi Vert</h1>
    <Action label="Sign in" submit={async data=>setUser(await account('login',data))}>
      {username}<Password current/>
    </Action>
  </main>
  if (!user.username) return <Library/>
  const exit=()=>setUser(null)
  return <Library localUser={user} expired={exit}
    signOut={<button onClick={()=>account('logout',{}).then(exit).catch(()=>window.alert('Sign-out failed. Retry.'))}>Sign out</button>}
    settings={<details className="settings">
      <summary>Account · {user.username}</summary>
      <Action label="Change password and sign out" submit={async data=>{await account('password',data);exit()}}>
        <Password name="current" current label="Current password"/>
        <Password label="New password (15+ characters)"/>
      </Action>
      {user.admin && <Users/>}
    </details>}/>
}
