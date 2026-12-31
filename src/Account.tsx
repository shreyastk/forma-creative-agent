import { useState } from 'react'
import { LockKeyhole } from 'lucide-react'
export type Owner = { name?: string; registered: boolean }
export type Cache = Pick<Storage, 'getItem' | 'setItem'> & { flush?: () => Promise<void> }
export const showcase = import.meta.env.MODE === 'showcase'
export async function accountStatus(): Promise<Owner> {
  const res = await fetch('/api/account/status')
  if (!res.ok) throw Error('Account unavailable')
  return res.json()
}
export async function workspace(demo: boolean): Promise<Cache> {
  const headers = { 'X-Forma': demo ? 'demo' : 'live', 'Content-Type': 'application/json' }
  const response = await fetch('/api/workspace', { headers })
  if (!response.ok) throw Error('Session expired')
  const values = await response.json()
  const field = (key: string) => (key.includes('skills') ? 'skills' : 'chats')
  let queue = Promise.resolve()
  let pendingError = false
  return {
    async flush() {
      await queue
      if (pendingError)
        throw Error('Save failed. Check your session or available space, then retry.')
    },
    getItem(key) {
      return values[field(key)] ?? null
    },
    setItem(key, value) {
      const name = field(key)
      values[name] = value
      queue = queue
        .then(async () => {
          const res = await fetch('/api/workspace', {
            method: 'POST',
            headers,
            body: JSON.stringify({ [name]: value }),
            keepalive: value.length < 12000,
            signal: AbortSignal.timeout(15000),
          })
          if (!res.ok) throw Error()
          pendingError = false
        })
        .catch(() => {
          pendingError = true
          window.dispatchEvent(new Event('forma:save-error'))
        })
    },
  }
}
export function Account({ owner, demo }: { owner: Owner; demo: boolean }) {
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState(false)
  const action = owner.name ? 'logout' : owner.registered ? 'login' : 'register'
  return (
    <form
      className="account-form"
      onSubmit={async (e) => {
        e.preventDefault()
        if (busy) return
        const values = Object.fromEntries(new FormData(e.currentTarget))
        setBusy(true)
        setProblem('')
        try {
          const res = await fetch('/api/account/' + action, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Forma': demo ? 'demo' : 'live' },
            body: JSON.stringify(values),
          })
          if (!res.ok) throw Error((await res.json()).error || 'Unable to sign in.')
          history.replaceState(null, '', location.pathname)
          location.reload()
        } catch (e) {
          setProblem(e instanceof Error ? e.message : 'Unable to sign in.')
          setBusy(false)
        }
      }}
    >
      {owner.name ? (
        <p>
          Signed in as <b>{owner.name}</b>. Your saved chats and skills stay on this computer when
          you sign out.
        </p>
      ) : (
        <>
          <p>
            {owner.registered
              ? 'Sign in to your private local studio.'
              : 'Create the owner account for this installation to save private chats and manage live generation.'}{' '}
            Guest samples stay separate.
          </p>
          <label>
            Username
            <input name="name" required minLength={2} maxLength={40} autoComplete="username" />
          </label>
          <label>
            Password
            <input
              name="password"
              type="password"
              required
              minLength={12}
              maxLength={180}
              autoComplete={owner.registered ? 'current-password' : 'new-password'}
              placeholder="At least 12 characters"
            />
          </label>
        </>
      )}
      {problem && <p role="alert">{problem}</p>}
      <button disabled={busy} className="primary">
        <LockKeyhole size={15} />
        {owner.name ? 'Sign out' : owner.registered ? 'Sign in' : 'Create local account'}
      </button>
    </form>
  )
}
