// components/ErrorBoundary.tsx
import React, { Component, ErrorInfo, ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
}

class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
  };

  public static getDerivedStateFromError(_: Error): State {
    return { hasError: true };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error("Uncaught error:", error, errorInfo);
  }

  private handleRetry = () => {
    this.setState({ hasError: false });
    // You might want to reload the page for a harder reset
    // window.location.reload(); 
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div className="flex flex-col items-center justify-center h-screen bg-[rgb(var(--background))] p-8 text-center">
            <div className="text-6xl mb-4">🤯</div>
            <h1 className="text-2xl font-bold text-[rgb(var(--foreground))]">Oops! Something went wrong.</h1>
            <p className="text-[rgb(var(--muted-foreground))] mt-2">
                We've encountered an unexpected error. Please try again.
            </p>
            <button 
                onClick={this.handleRetry} 
                className="mt-6 px-6 py-3 bg-[rgb(var(--primary))] text-[rgb(var(--primary-foreground))] rounded-lg font-semibold hover:bg-[rgb(var(--primary)/0.9)] transition-colors"
            >
                Try Again
            </button>
        </div>
      );
    }

    return this.props.children;
  }
}

export default ErrorBoundary;