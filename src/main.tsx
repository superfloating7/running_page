import React, { lazy, Suspense } from 'react';
import ReactDOM from 'react-dom/client';
import { RouterProvider, createBrowserRouter } from 'react-router-dom';
import { HelmetProvider } from 'react-helmet-async';
import {
  initializeGoogleAnalytics,
  USE_GOOGLE_ANALYTICS,
} from './utils/analytics';
import '@/styles/journal.css';
import { withOptionalGAPageTracking } from './utils/trackRoute';

const Index = lazy(() => import('./pages'));
const HomePage = lazy(() => import('@/pages/total'));
const NotFound = lazy(() => import('./pages/404'));

const createRouteElement = (element: React.ReactElement) =>
  withOptionalGAPageTracking(
    <Suspense
      fallback={
        <main className="page-message" role="status">
          <div className="loading-mark" />
          <p>Loading archive…</p>
        </main>
      }
    >
      {element}
    </Suspense>
  );

const loadError = (
  <main className="page-message" role="alert">
    <h1>Unable to load.</h1>
    <p>Please refresh to try again.</p>
    <button
      type="button"
      className="primary-button"
      onClick={() => window.location.reload()}
    >
      Try again
    </button>
  </main>
);

if (USE_GOOGLE_ANALYTICS) {
  void initializeGoogleAnalytics();
}

const routes = createBrowserRouter(
  [
    {
      path: '/',
      element: createRouteElement(<Index />),
      errorElement: loadError,
    },
    {
      path: 'summary',
      element: createRouteElement(<HomePage />),
      errorElement: loadError,
    },
    {
      path: '*',
      element: createRouteElement(<NotFound />),
    },
  ],
  { basename: import.meta.env.BASE_URL }
);

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <HelmetProvider>
      <RouterProvider router={routes} />
    </HelmetProvider>
  </React.StrictMode>
);
