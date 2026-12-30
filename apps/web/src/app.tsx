import { BrowserRouter } from 'react-router';
import { ErrorBoundary } from './frame';
import { SessionProvider } from './lib/session';
import { AppRoutes } from './routes';

export function App() {
  return (
    <BrowserRouter>
      <ErrorBoundary>
        <SessionProvider>
          <AppRoutes />
        </SessionProvider>
      </ErrorBoundary>
    </BrowserRouter>
  );
}
