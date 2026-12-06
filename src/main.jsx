import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './styles.css';
import './temas.css';
import './fiel.css';
import './vida.css';
import { registrarServiceWorker } from './lib/push.js';

registrarServiceWorker();

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
