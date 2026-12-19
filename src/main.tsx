import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/bangers'
import '@fontsource/press-start-2p'
import '@fontsource/vt323'
import '@fontsource/dm-serif-display'
import '@fontsource/bungee-shade'
import '@fontsource/bungee'
import './index.css'
import App from './App.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
