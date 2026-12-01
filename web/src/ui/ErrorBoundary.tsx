import { Component, type ErrorInfo, type ReactNode } from 'react';

import { Button } from './Button';
import { StatusMessage } from './StatusMessage';

type Properties = { children: ReactNode };
type State = { hasFailed: boolean };

/** Keeps a rendering bug from leaving a blank screen. */
export class ErrorBoundary extends Component<Properties, State> {
  state: State = { hasFailed: false };

  static getDerivedStateFromError(): State {
    return { hasFailed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Rendering failed', error, info.componentStack);
  }

  render() {
    if (!this.state.hasFailed) return this.props.children;
    return (
      <StatusMessage
        title="This page could not be displayed"
        tone="error"
        action={<Button onClick={() => window.location.assign('/')}>Reload the overview</Button>}
      >
        An unexpected problem stopped the page from rendering.
      </StatusMessage>
    );
  }
}
