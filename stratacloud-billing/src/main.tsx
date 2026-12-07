import {createRoot} from 'react-dom/client';
import App from './App';
import './index.css';

const browserFetch = window.fetch.bind(window);
window.fetch = (input, init = {}) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.pathname : input.url;
  if (url.startsWith('/api/')) {
    const headers = new Headers(init.headers);
    headers.set('X-Portal-Request', '1');
    init = { ...init, headers, credentials: 'same-origin' };
  }
  return browserFetch(input, init);
};

createRoot(document.getElementById('root')!).render(<App />);
