import { Component, type ErrorInfo, type ReactNode } from "react";

/** Last line of defence: a render error shows a calm card with a reload, never a blank page. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("KwanPass page error", error.message, info.componentStack);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <section className="panel stack" role="alert" data-testid="error-boundary">
        <h2>Something went wrong on this page</h2>
        <p>Your card and money are safe: nothing is charged by a page error. Reload to try again.</p>
        <button className="button xl wide" type="button" onClick={() => window.location.reload()}>Reload</button>
      </section>
    );
  }
}
