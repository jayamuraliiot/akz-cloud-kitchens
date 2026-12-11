import React from 'react';
import { Button } from './ui/primitives';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    let message = error.message || 'An unexpected error occurred.';
    try {
      const parsed = JSON.parse(message);
      if (parsed && parsed.error && parsed.operationType) {
        message = `Permission or data error during ${parsed.operationType} on ${parsed.path || 'database'}: ${parsed.error}`;
      }
    } catch {
      // Plain error string
    }
    return { hasError: true, message };
  }

  componentDidCatch(error: Error) {
    console.error('AKZ UI ErrorBoundary caught error:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F4FAFF] flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-xl border border-stone-200 bg-white p-6 space-y-4">
            <h2 className="font-editorial text-xl font-semibold text-stone-900">
              Something went wrong
            </h2>
            <p className="text-sm text-stone-600 leading-relaxed">{this.state.message}</p>
            <div className="flex gap-3">
              <Button onClick={() => this.setState({ hasError: false, message: '' })}>
                Try Again
              </Button>
              <Button variant="outline" onClick={() => window.location.assign('/')}>
                Return Home
              </Button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
