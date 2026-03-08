"use client";

import React from "react";

interface Props {
  children: React.ReactNode;
  fallback?: React.ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends React.Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  render() {
    if (this.state.hasError) {
      if (this.props.fallback) return this.props.fallback;
      return (
        <div className="border border-red-200 bg-red-50 rounded p-6 m-6">
          <p className="font-mono font-semibold text-red-800 text-sm mb-1">
            Something went wrong
          </p>
          <p className="font-mono text-xs text-red-500 mb-4">
            {this.state.error?.message ?? "An unexpected error occurred."}
          </p>
          <button
            className="font-mono text-xs bg-white border border-red-300 text-red-700 px-3 py-1.5 rounded hover:bg-red-50"
            onClick={() => window.location.reload()}
          >
            Retry
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
