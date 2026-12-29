import { Component, ErrorInfo, ReactNode } from "react";
import { ObservatoryIcons, WaveLogo } from "./ObservatoryIcons";

interface Props {
  children: ReactNode;
  fallback?: ReactNode;
  boundaryName?: string;
  userId?: number;
}
interface State {
  hasError: boolean;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(`[ErrorBoundary${this.props.boundaryName ? `:${this.props.boundaryName}` : ""}]`, error, info.componentStack);

    try {
      const apiBase = ((import.meta as any).env?.VITE_API_URL || "").trim().replace(/\/+$/, "") || "/api";
      fetch(`${apiBase}/client-errors`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: error.message,
          stack: error.stack,
          componentStack: info.componentStack,
          boundary: this.props.boundaryName || null,
          url: window.location.href,
          userId: this.props.userId ?? null,
        }),
      }).catch(() => {});
    } catch {
      /* never let logging itself throw */
    }
  }

  handleReload = () => {
    this.setState({ hasError: false });
    window.location.reload();
  };

  render() {
    if (!this.state.hasError) return this.props.children;
    if (this.props.fallback) return this.props.fallback;

    return (
      <div className="wave-error-fallback" role="alert">
        <div className="wave-error-card">
          <div className="wave-error-mark">
            <WaveLogo size={36} />
            <ObservatoryIcons.AlertTriangle size={22} className="wave-error-icon" />
          </div>
          <h1>Something drifted out of sync</h1>
          <p>
            An unexpected UI error occurred. Your balances, positions, and session records remain safely persisted.
          </p>
          <button type="button" className="btn btn-primary" onClick={this.handleReload}>
            <ObservatoryIcons.RefreshCw size={15} />
            <span>Reload Workspace</span>
          </button>
        </div>
      </div>
    );
  }
}
