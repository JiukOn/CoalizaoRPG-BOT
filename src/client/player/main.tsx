import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import ErrorBoundary from '@shared/components/ErrorBoundary.jsx'
import { initErrorLogger } from '@shared/utils/errorLogger.js'
import '@shared/styles/index.css'
import '@shared/styles/layout.css'
import { restoreAppearance } from '../appearance.ts'
import PlayerApp from './PlayerApp.tsx'

initErrorLogger()
restoreAppearance()

const container = document.getElementById('root')
if (container) createRoot(container).render(<StrictMode><ErrorBoundary><PlayerApp /></ErrorBoundary></StrictMode>)
