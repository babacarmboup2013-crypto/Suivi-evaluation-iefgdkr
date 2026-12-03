import React from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { AppProvider } from './context/AppContext'
import './lib/pwa'
import './styles.css'

createRoot(document.getElementById('root')).render(
  <AppProvider>
    <App />
  </AppProvider>
)

// Application installable : le service worker n'est activé qu'en production
// pour ne pas perturber le serveur de développement.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {})
  })
}
