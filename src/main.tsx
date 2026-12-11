import { createRoot } from 'react-dom/client';
import './lib/i18n';
import './index.css';
import App from './App.tsx';

// Tier 1 Google Maps Platform Demo Key Quota Detection
declare global {
  interface Window {
    gm_authFailure?: () => void;
  }
}

window.gm_authFailure = () => {
  window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
};

const originalConsoleError = console.error.bind(console);
console.error = (...args: unknown[]) => {
  const combined = args
    .map((arg) => (typeof arg === 'string' ? arg : arg instanceof Error ? arg.message : ''))
    .join(' ');
  if (combined.includes('OverQuotaMapError') || combined.includes('QuotaExceededError')) {
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
  }
  originalConsoleError(...args);
};

createRoot(document.getElementById('root')!).render(<App />);
