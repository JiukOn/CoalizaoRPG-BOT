import { Component, type ErrorInfo, type ReactNode } from 'react'

interface State {
  error: Error | null
}

export default class ErrorBoundary extends Component<{ children?: ReactNode }, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: unknown): State {
    return { error: error instanceof Error ? error : new Error(String(error)) }
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    console.error('[Tela]', error, info.componentStack)
  }

  render() {
    const { error } = this.state
    if (!error) return this.props.children
    return (
      <div role="alert" style={{ display: 'grid', justifyItems: 'start', gap: 12, padding: 24 }}>
        <strong>Esta parte da tela encontrou um problema.</strong>
        <span className="text-muted">{error.message}</span>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => this.setState({ error: null })}>Tentar de novo</button>
      </div>
    )
  }
}
