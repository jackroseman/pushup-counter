import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { createAdminApi } from './api';
import { signInFailedInUrl } from './authRedirect';
import './styles.css';

// Read a failed sign-in off the address, then clean it so a reload does not repeat the message.
const signInFailedOnArrival = signInFailedInUrl(window.location.search, window.location.hash);
if (signInFailedOnArrival) window.history.replaceState(null, '', window.location.pathname);

const api = __ADMIN_BACKEND__ ? createAdminApi(__ADMIN_BACKEND__, () => `${window.location.origin}/admin`) : null;

const root = document.getElementById('root');
if (!root) throw new Error('missing #root');
createRoot(root).render(
  <StrictMode>
    <App api={api} environment={__ADMIN_ENV__} signInFailedOnArrival={signInFailedOnArrival} />
  </StrictMode>,
);
