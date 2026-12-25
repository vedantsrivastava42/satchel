import '@fontsource-variable/schibsted-grotesk'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { startConnections } from './transfer/connections'
import './styles/index.css'

if ('serviceWorker' in navigator) void navigator.serviceWorker.register('/sw.js')
void startConnections()
createRoot(document.getElementById('root')!).render(<App />)
