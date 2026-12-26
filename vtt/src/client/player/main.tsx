import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import ErrorBoundary from '../ui/ErrorBoundary.tsx'
import { watchErrors } from '../errorLog.ts'
import '../styles/index.css'
import '../styles/layout.css'
import { restoreAppearance } from '../appearance.ts'
import PlayerApp from './PlayerApp.tsx'

watchErrors()
restoreAppearance()

const container = document.getElementById('root')
if (container) createRoot(container).render(<StrictMode><ErrorBoundary><PlayerApp /></ErrorBoundary></StrictMode>)
