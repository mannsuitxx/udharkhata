import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { WebsiteUpdates } from './components/WebsiteUpdates';
import './i18n';
import './index.css';
import App from './App';
import { platformRoute } from './lib/supabase';

const root = createRoot(document.getElementById('root')!);
if (platformRoute) {
  if ('serviceWorker' in navigator) {
    void navigator.serviceWorker
      .getRegistrations()
      .then((list) => Promise.all(list.map((r) => r.unregister())));
  }
  if (window.matchMedia('(display-mode: standalone)').matches) {
    root.render(
      <main className="p-8">
        Open https://udharkhata-production.up.railway.app/admin in a browser to manage shops.
      </main>,
    );
  } else import('./Platform').then(({ Platform }) => root.render(<Platform />));
} else
  root.render(
    <StrictMode>
      <App />
      <WebsiteUpdates />
    </StrictMode>,
  );
