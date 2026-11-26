import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App.js";
import "./styles.css";

class PageBoundary extends React.Component<
  React.PropsWithChildren,
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="loading-page">
        <h1>This Page Couldn’t Load</h1>
        <p role="alert">Reload to open the latest version.</p>
        <button
          className="button primary"
          onClick={() => window.location.reload()}
        >
          Reload Page
        </button>
      </main>
    );
  }
}

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <PageBoundary>
      <App />
    </PageBoundary>
  </React.StrictMode>,
);
