import '@fontsource/ibm-plex-sans/400.css';
import '@fontsource/ibm-plex-sans/500.css';
import '@fontsource/ibm-plex-sans/600.css';
import './styles/tokens.css';
import './styles/base.css';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';

import { ApiError, createReportApi } from './api/api-client';
import { createSnapshotFetch } from './api/snapshot';
import { App } from './App';
import { IS_DEMO } from './lib/build-mode';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      // Retry once for passing faults; a refused request will be refused again.
      retry: (failures, error) =>
        failures < 1 && !(error instanceof ApiError && error.status >= 400 && error.status < 500),
    },
  },
});
// BASE_URL is "/" on the local server and the repository path on GitHub Pages.
const baseUrl = import.meta.env.BASE_URL;
const api = createReportApi(IS_DEMO ? createSnapshotFetch(baseUrl) : undefined);

const root = document.getElementById('root');
if (!root) throw new Error('The page has no #root element.');

createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter basename={baseUrl}>
        <App api={api} />
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
