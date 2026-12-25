import { Component } from 'react'

export default class ErrorBoundary extends Component {
  state = { error: null }

  static getDerivedStateFromError(error) {
    return { error }
  }

  componentDidCatch(error, info) {
    console.error('[ErrorBoundary]', error, info?.componentStack)
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <div role="alert" style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 12, alignItems: 'flex-start' }}>
        <strong>Esta parte da tela encontrou um problema.</strong>
        <span className="text-muted" style={{ fontSize: '0.85rem' }}>{String(this.state.error?.message || this.state.error)}</span>
        <button className="btn btn-secondary btn-sm" onClick={() => this.setState({ error: null })}>Tentar de novo</button>
      </div>
    )
  }
}
