import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { captureRecoveryLink } from './lib/recovery'

// A password-reset link comes back as "#access_token=...", which HashRouter would read as a page name.
// Catch it and rewrite the address BEFORE the router starts. Does nothing for an ordinary address.
captureRecoveryLink()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
