import { cleanup, configure } from '@testing-library/react';
import { afterEach, vi } from 'vitest';

// A page renders slowly in jsdom on a busy low-power machine; the 1 s default gave false failures.
configure({ asyncUtilTimeout: 5000 });

// jsdom has no layout engine, so it lacks the observer that sizes the chart.
vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

afterEach(() => {
  cleanup();
  window.history.replaceState(null, '', '/');
});
