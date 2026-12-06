import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import SlateMark from '../components/SlateMark'
import { PASSWORD_MIN, useAuth } from '../lib/authContext'
import { cameFromRecoveryLink, recoveryError, recoveryTokens } from '../lib/recovery'
import { supabase } from '../lib/supabase'

type Stage = 'checking' | 'ready' | 'bad-link' | 'done'

/**
 * Where a "reset your password" link lands. `captureRecoveryLink()` in main.tsx has already pulled the tokens out of
 * the address and sent the browser here, so this page only has to sign the person in with them and take a new password.
 * It is a PUBLIC route: the person is signed out when they arrive.
 */
export default function ResetPassword() {
  const navigate = useNavigate()
  const { setNewPassword } = useAuth()
  // Read during the first render rather than in the effect, so there is no extra render before the page settles.
  const tokens = recoveryTokens()
  const [stage, setStage] = useState<Stage>(tokens ? 'checking' : 'bad-link')
  const [problem, setProblem] = useState(() =>
    tokens ? '' : recoveryError() || (cameFromRecoveryLink() ? '' : 'This page only opens from a password reset email.'),
  )
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!tokens) return
    let active = true

    // The tokens ARE the proof of identity. Turning them into a session is what lets updateUser change the password.
    supabase.auth
      .setSession({ access_token: tokens.accessToken, refresh_token: tokens.refreshToken })
      .then(({ error }) => {
        if (!active) return
        if (error) {
          setProblem('That reset link has expired. Ask for a new one.')
          setStage('bad-link')
          return
        }
        setStage('ready')
      })
      .catch(() => {
        if (active) {
          setProblem('Could not reach the server. Check your connection and open the link again.')
          setStage('bad-link')
        }
      })

    return () => {
      active = false
    }
  }, [tokens])

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    if (password.length < PASSWORD_MIN) {
      setProblem(`Choose a password of at least ${PASSWORD_MIN} characters.`)
      return
    }
    if (password !== confirm) {
      setProblem('The two passwords are not the same.')
      return
    }
    setBusy(true)
    setProblem('')
    const failure = await setNewPassword(password)
    setBusy(false)
    if (failure) {
      setProblem(failure)
      return
    }
    setPassword('')
    setConfirm('')
    setStage('done')
  }

  return (
    <div className="box-border flex min-h-[var(--app-min-h)] items-center justify-center bg-[linear-gradient(150deg,#D3E3F8_0%,#E2E1F6_52%,#DDEEEA_100%)] p-6 font-sans text-ink">
      <form
        onSubmit={submit}
        noValidate
        className="white box-border flex w-full max-w-[440px] flex-col gap-[18px] rounded-[34px] px-[34px] py-8"
      >
        <div className="flex items-center gap-3">
          <SlateMark size={46} />
          <span className="flex flex-col leading-[1.1]">
            <span className="text-2xl font-extrabold tracking-[-0.02em]">Slate</span>
            <span className="mt-[3px] text-[11px] font-semibold text-muted">Work and performance</span>
          </span>
        </div>

        {stage === 'checking' && (
          <p role="status" className="m-0 text-sm font-semibold text-muted">
            Checking your link…
          </p>
        )}

        {stage === 'bad-link' && (
          <>
            <div>
              <h1 className="m-0 text-[25px] font-extrabold tracking-[-0.01em]">This link cannot be used</h1>
              <p className="mb-0 mt-2 text-sm leading-[1.6] text-muted">
                {problem || 'Reset links can only be used once, and they stop working after a while.'}
              </p>
            </div>
            <Link to="/login" className="pillbtn dark h-[54px] text-[15px] no-underline">
              Back to sign in
            </Link>
          </>
        )}

        {stage === 'done' && (
          <>
            <div>
              <h1 className="m-0 text-[25px] font-extrabold tracking-[-0.01em]">Password changed</h1>
              <p role="status" className="mb-0 mt-2 text-sm leading-[1.6] text-muted">
                You are signed in on this device. Use the new password next time.
              </p>
            </div>
            <button type="button" className="pillbtn dark h-[54px] text-[15px]" onClick={() => navigate('/', { replace: true })}>
              Go to Slate
            </button>
          </>
        )}

        {stage === 'ready' && (
          <>
            <div>
              <h1 className="m-0 text-[25px] font-extrabold tracking-[-0.01em]">Choose a new password</h1>
              <p className="mb-0 mt-2 text-sm leading-[1.6] text-muted">
                This link signed you in. Pick a new password and you are done.
              </p>
            </div>

            {problem && (
              <div
                role="alert"
                className="rounded-[18px] bg-red-pastel px-[18px] py-4 text-[13.5px] font-semibold leading-[1.5] text-red-dark"
              >
                {problem}
              </div>
            )}

            <label className="lbl">
              New password
              <input
                className="fld"
                type="password"
                autoComplete="new-password"
                placeholder={`At least ${PASSWORD_MIN} characters`}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </label>
            <label className="lbl">
              Confirm new password
              <input
                className="fld"
                type="password"
                autoComplete="new-password"
                placeholder="Type it again"
                value={confirm}
                onChange={(event) => setConfirm(event.target.value)}
              />
            </label>

            <button type="submit" className="pillbtn dark h-[54px] text-[15px]" disabled={busy} aria-busy={busy}>
              {busy ? 'Saving…' : 'Save new password'}
            </button>
          </>
        )}
      </form>
    </div>
  )
}
