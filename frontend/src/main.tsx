import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './theme/variables.css';

const container = document.getElementById('root');
if (!container) {
  throw new Error('Root element #root tidak ditemukan.');
}

const root = createRoot(container);
root.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
