import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'
import { STORAGE_KEYS } from './lib/constants'

const bootTheme = (() => {
  const stored = window.localStorage.getItem(STORAGE_KEYS.theme)
  if (stored === 'dark' || stored === 'light') return stored
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
})()

document.documentElement.classList.toggle('dark', bootTheme === 'dark')
document.documentElement.classList.toggle('light', bootTheme === 'light')
document.documentElement.setAttribute('data-theme', bootTheme)
document.body.classList.toggle('dark', bootTheme === 'dark')
document.body.classList.toggle('light', bootTheme === 'light')
document.body.setAttribute('data-theme', bootTheme)

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js')
  })
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
