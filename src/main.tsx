import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './index.css'   // ✅ very important
import initCsrf from './utils/csrfInit'
import API_BASE from './utils/apiBase'

(async function bootstrap() {
  try {
    await initCsrf(API_BASE);
  } catch (e) {}
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  );
})();
