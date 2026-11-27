import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      errorMessage: error.message || 'An unexpected error occurred.',
    };
  }

  render() {
    if (this.state.hasError) {
      let friendly = 'An unexpected error interrupted your workspace. Please reload to continue.';
      try {
        const parsed = JSON.parse(this.state.errorMessage);
        if (parsed && parsed.operationType) {
          friendly =
            'A cloud sync or permission check interrupted this action. Please reload and ensure you are signed in with a verified Google account.';
        }
      } catch {
        // Keep generic friendly fallback without leaking internal stack or config details
      }

      return (
        <div className="min-h-screen flex items-center justify-center bg-[#F1F5F2] dark:bg-[#080B09] p-6">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#141715] border border-[#DCE3DE] dark:border-[#343B36] p-6 text-center shadow-lg">
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-red-500/10 text-red-500">
              <AlertTriangle className="h-6 w-6" />
            </div>
            <h1 className="text-lg font-semibold text-[#18211B] dark:text-[#F2F5F2]">
              Something interrupted TemPad
            </h1>
            <p className="mt-2 text-sm text-[#65716A] dark:text-[#A5ADA7] break-words">
              {friendly}
            </p>
            <button
              onClick={() => window.location.reload()}
              className="mt-5 inline-flex items-center gap-2 rounded-lg bg-[#299E49] dark:bg-[#62E66B] px-4 py-2 text-sm font-medium text-white dark:text-[#080B09] hover:opacity-90 transition"
            >
              <RefreshCw className="h-4 w-4" />
              Reload Workspace
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
