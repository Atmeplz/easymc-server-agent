import { Component } from 'react';

// Global error boundary: catches render errors in any child component
// and shows a recoverable fallback instead of a white screen.
export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error('[ErrorBoundary] Uncaught render error:', error, info);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="h-full flex flex-col items-center justify-center gap-4 p-6 text-center">
          <div className="text-4xl">😵</div>
          <h2 className="text-xl font-bold text-md-primary">页面出错了</h2>
          <p className="text-sm text-md-outline max-w-md break-words">
            {String(this.state.error?.message || this.state.error)}
          </p>
          <button
            onClick={() => this.setState({ error: null })}
            className="rounded-full bg-md-primary px-5 py-2 text-sm font-bold text-md-onPrimary shadow-sm hover:opacity-90 transition"
          >
            重试
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
