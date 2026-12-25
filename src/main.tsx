import '@fontsource-variable/schibsted-grotesk'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { start } from './net'
import './styles.css'

if ('serviceWorker' in navigator) void navigator.serviceWorker.register('/sw.js')
void start()
createRoot(document.getElementById('root')!).render(<App />)
