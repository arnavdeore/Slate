/*
 * Catching a Supabase "reset your password" link.
 *
 * Supabase sends the person back to the site with everything in the ADDRESS FRAGMENT, like
 *   https://arnavdeore.github.io/Slate/#access_token=...&refresh_token=...&type=recovery
 * or, when the link has expired,
 *   https://arnavdeore.github.io/Slate/#error=access_denied&error_code=otp_expired&error_description=...
 *
 * The app uses HashRouter, so everything after `#` is normally a PAGE NAME. Left alone, the router would read
 * "access_token=..." as a page, find nothing and fall through to the catch-all, and the reset would be lost.
 * `supabase.ts` also sets `detectSessionInUrl: false` for the same reason, so the library will not pick it up either.
 *
 * So this file reads the fragment itself, keeps the tokens in memory (never in storage - they are credentials, and
 * `setSession` stores the real session properly), and rewrites the address to our own `#/reset-password` page.
 * `main.tsx` calls `captureRecoveryLink()` once, BEFORE React and the router start.
 */

type RecoveryTokens = { accessToken: string; refreshToken: string }

let pendingTokens: RecoveryTokens | null = null
let pendingError = ''
let sawRecoveryLink = false

/** True when the address we arrived on was a password-reset link, whether it worked or had expired. */
export function cameFromRecoveryLink(): boolean {
  return sawRecoveryLink
}

/**
 * The tokens from the link, or null. Deliberately PURE: it must be safe to call during a render and twice over,
 * because React's StrictMode runs a `useState` initialiser more than once in development. They live only in memory
 * for this page load, and `setSession` is what turns them into a real stored session.
 */
export function recoveryTokens(): RecoveryTokens | null {
  return pendingTokens
}

/** A message when the link itself failed (usually expired), or '' when it was fine. */
export function recoveryError(): string {
  return pendingError
}

/**
 * Reads a reset link out of the address bar and turns the address into `#/reset-password`.
 * Call once, before the router starts. Does nothing for an ordinary address.
 */
export function captureRecoveryLink(): void {
  try {
    const raw = window.location.hash
    if (!raw || raw.startsWith('#/')) return
    const params = new URLSearchParams(raw.slice(1))

    const error = params.get('error') ?? params.get('error_code')
    const type = params.get('type')
    const accessToken = params.get('access_token')
    const refreshToken = params.get('refresh_token')

    if (error) {
      // Only claim the address when it really is one of ours coming back.
      if (!params.has('error_description') && !params.has('error_code')) return
      sawRecoveryLink = true
      pendingError =
        params.get('error_code') === 'otp_expired'
          ? 'That reset link has expired. Ask for a new one below.'
          : 'That reset link is not valid any more. Ask for a new one below.'
    } else if (type === 'recovery' && accessToken && refreshToken) {
      sawRecoveryLink = true
      pendingTokens = { accessToken, refreshToken }
    } else {
      return
    }

    // Replace the address so the tokens do not sit in the browser history, and the router opens our page.
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}#/reset-password`)
  } catch {
    // A browser that refuses history or URL parsing must not stop the app from starting.
  }
}
