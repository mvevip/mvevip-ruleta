import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { AdminProvider } from './context/AdminContext';
import { registerServiceWorker } from './lib/pwa';
import './index.css';
import EnvBanner from './EnvBanner';

registerServiceWorker();

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <AdminProvider>
      <App />
    </AdminProvider>
    <EnvBanner />
  </React.StrictMode>
);
