import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';

const browserFetch = window.fetch.bind(window);
window.fetch = (input, init = {}) => {
  const rawUrl = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  let isSameOriginApi = false;
  try {
    const parsed = new URL(rawUrl, window.location.origin);
    isSameOriginApi =
      parsed.origin === window.location.origin &&
      (parsed.pathname === '/api' || parsed.pathname.startsWith('/api/'));
  } catch {
    isSameOriginApi = rawUrl.startsWith('/api/');
  }

  if (isSameOriginApi) {
    const baseHeaders = input instanceof Request ? input.headers : undefined;
    const headers = new Headers(init.headers ?? baseHeaders);
    headers.set('X-Portal-Request', '1');
    init = { ...init, headers, credentials: init.credentials ?? 'same-origin' };
  }
  return browserFetch(input, init);
};

createRoot(document.getElementById('root')!).render(<App />);
