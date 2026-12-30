import React from 'react';

interface ErrorBoundaryState {
  error: Error | null;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  handleResetAndReload = () => {
    try {
      window.localStorage.removeItem('nt-proximity-settings-v1');
      window.localStorage.removeItem('nt-proximity-ui-v1');
      window.localStorage.removeItem('nt-proximity-custom-text-v1');
      window.localStorage.removeItem('nt-proximity-custom-library-v1');
      window.history.replaceState(null, '', window.location.pathname);
    } catch {
      // Ignore storage/history restrictions
    }
    window.location.reload();
  };

  render() {
    if (this.state.error) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-[#FAF7F2] p-6 text-[#1F1C18]">
          <div
            role="alert"
            className="max-w-lg rounded-2xl border border-[#E5DDD0] bg-white p-6 shadow-sm"
          >
            <h1 className="font-serif-editorial text-xl font-semibold text-[#B84A39]">
              Something went wrong
            </h1>
            <p className="mt-2 text-sm text-[#6E655A]">{this.state.error.message}</p>
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="rounded-xl bg-[#B45309] px-4 py-2 text-xs font-semibold text-white hover:bg-[#92400E]"
              >
                Reload Page
              </button>
              <button
                type="button"
                onClick={this.handleResetAndReload}
                className="rounded-xl border border-[#DFD6C7] bg-[#FAF7F2] px-4 py-2 text-xs font-semibold text-[#4A4238] hover:border-[#B45309] hover:text-[#92400E]"
              >
                Reset Saved Settings & Reload
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
