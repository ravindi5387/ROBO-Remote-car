import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';
import './telemetry.css';
import './luxury-hero.css';
createRoot(document.getElementById('root')!).render(<React.StrictMode><App /></React.StrictMode>);
