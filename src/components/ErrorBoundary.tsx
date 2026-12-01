import React from 'react';
import { AlertTriangle, RefreshCw, X } from 'lucide-react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  fallbackTitle?: string;
  onClose?: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
  isChunkError: boolean;
}

export function isDynamicChunkLoadError(err: unknown): boolean {
  const msg =
    err instanceof Error
      ? `${err.name} ${err.message}`
      : typeof err === 'string'
      ? err
      : '';
  return /ChunkLoadError|Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Unable to preload CSS/i.test(
    msg
  );
}

export function attemptOncePerSessionReload(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const key = 'bx_chunk_reload_ts';
    const last = Number(sessionStorage.getItem(key) || '0');
    const now = Date.now();
    if (!Number.isFinite(last) || now - last > 15000) {
      sessionStorage.setItem(key, String(now));
      window.location.reload();
      return true;
    }
  } catch {
    // ignore storage restriction
  }
  return false;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  declare props: Readonly<ErrorBoundaryProps>;
  state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
    isChunkError: false
  };
  declare setState: (
    state:
      | ErrorBoundaryState
      | Partial<ErrorBoundaryState>
      | ((prevState: Readonly<ErrorBoundaryState>) => ErrorBoundaryState | Partial<ErrorBoundaryState> | null),
    callback?: () => void
  ) => void;

  constructor(props: ErrorBoundaryProps) {
    super(props);
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const isChunk = isDynamicChunkLoadError(error);
    const msg = error instanceof Error ? error.message : String(error || 'Unexpected error');
    return {
      hasError: true,
      errorMessage: msg,
      isChunkError: isChunk
    };
  }

  componentDidCatch(error: unknown, info: { componentStack?: string }): void {
    console.error('[BanglaXpress ErrorBoundary]', error, info?.componentStack);
    if (isDynamicChunkLoadError(error)) {
      attemptOncePerSessionReload();
    }
  }

  handleRetry = () => {
    this.setState({ hasError: false, errorMessage: '', isChunkError: false });
  };

  handleHardReload = () => {
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  render() {
    if (this.state.hasError) {
      const { fallbackTitle = 'Something went wrong', onClose } = this.props;
      return (
        <div
          className={
            onClose
              ? 'fixed inset-0 z-[80] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4'
              : 'min-h-screen bg-slate-50 flex items-center justify-center p-4'
          }
        >
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-md w-full p-6 space-y-4 text-center">
            <div className="w-12 h-12 rounded-2xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center mx-auto">
              <AlertTriangle className="w-6 h-6" />
            </div>

            <div className="space-y-1.5">
              <h2 className="text-base font-bold text-slate-900">{fallbackTitle}</h2>
              <p className="text-xs text-slate-600 leading-relaxed">
                {this.state.isChunkError
                  ? 'A newer version of BanglaXpress was deployed. Please reload the page to load the latest files.'
                  : 'An unexpected error occurred while opening this view. You can retry or return to the storefront.'}
              </p>
              {this.state.errorMessage && (
                <p className="text-[11px] font-mono text-rose-700 bg-rose-50 border border-rose-100 rounded-lg px-3 py-2 break-words text-left">
                  {this.state.errorMessage}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={this.handleHardReload}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition-colors cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Reload Page</span>
              </button>

              {!this.state.isChunkError && (
                <button
                  type="button"
                  onClick={this.handleRetry}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold transition-colors cursor-pointer"
                >
                  <span>Try Again</span>
                </button>
              )}

              {onClose && (
                <button
                  type="button"
                  onClick={() => {
                    this.handleRetry();
                    onClose();
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-bold transition-colors cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Close</span>
                </button>
              )}
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
