import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Dashboard } from './Dashboard';
import type { SectionStates } from './sections';
import './styles.css';

// Live data arrives with sign-in, in the next change. Until then every section says so honestly.
const NO_DATA_YET = {
  overview: { kind: 'empty' },
  'daily-active-users': { kind: 'empty' },
  'set-sync-health': { kind: 'empty' },
  retention: { kind: 'empty' },
  challenges: { kind: 'empty' },
  notifications: { kind: 'empty' },
  'free-tier-usage': { kind: 'empty' },
} as const satisfies SectionStates;

const root = document.getElementById('root');
if (!root) throw new Error('missing #root');
createRoot(root).render(
  <StrictMode>
    <Dashboard environment={__ADMIN_ENV__} sections={NO_DATA_YET} />
  </StrictMode>,
);
