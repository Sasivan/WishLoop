import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { createSafeLogger, safeSerializeError } from '../utils/safeLogger.ts';
import { toUserFacingError } from '../utils/safeErrors.ts';

const boundaryLogger = createSafeLogger('error-boundary');

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    message: '',
  };

  public static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: toUserFacingError(
        error,
        'An unexpected error interrupted this session. Reload to recover your workspace.'
      ),
    };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    boundaryLogger.error('ErrorBoundary caught render error', {
      operation: 'react.errorBoundary',
      errorCode: 'render_error',
      error: safeSerializeError(error),
      hasComponentStack: Boolean(errorInfo?.componentStack),
    });
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-stone-50 dark:bg-zinc-950 p-6">
          <div className="max-w-md w-full bg-white dark:bg-zinc-900 border border-stone-200 dark:border-zinc-800 rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-3 text-rose-600 dark:text-rose-400">
              <AlertTriangle className="w-5 h-5 shrink-0" />
              <h2 className="text-base font-semibold">Something interrupted this session</h2>
            </div>
            <p className="text-sm text-stone-600 dark:text-zinc-400 leading-relaxed break-words">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-stone-900 text-white hover:bg-stone-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              Reload WishLoop
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
