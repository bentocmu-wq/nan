import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import '@fontsource/mali/thai-400.css';
import '@fontsource/mali/thai-500.css';
import '@fontsource/mali/thai-600.css';
import '@fontsource/mali/thai-700.css';
import '@fontsource/mali/latin-400.css';
import '@fontsource/mali/latin-500.css';
import '@fontsource/mali/latin-600.css';
import '@fontsource/mali/latin-700.css';
import App from './App.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
