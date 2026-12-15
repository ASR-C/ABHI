import { Component, type ErrorInfo, type ReactNode } from 'react';

type Props = { children: ReactNode };
type State = { hasError: boolean };

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Unhandled application error:', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen flex-col items-center justify-center bg-ivory px-6 text-center text-charcoal">
          <p className="eyebrow mb-3">Unexpected Error</p>
          <h1 className="font-serif text-3xl font-medium">Something went wrong</h1>
          <p className="mt-3 max-w-md text-sm leading-relaxed text-charcoal/70">
            Please refresh the page to continue. If the problem persists, contact us on WhatsApp at +91 98765 43210.
          </p>
          <div className="mt-8 flex gap-3">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="btn-primary"
            >
              Reload Page
            </button>
            <a href="/" className="btn-outline">
              Back to Home
            </a>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
