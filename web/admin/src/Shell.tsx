import type { ReactNode } from 'react';
import { COPY } from './copy';
import type { AdminEnvironment } from './sections';

export function Spinner() {
  return <span className="spinner" aria-hidden="true" />;
}

/** The sticky top bar and the page around every screen. Sign out shows only when someone is signed in. */
export function Page({ environment, onSignOut, children }: { readonly environment: AdminEnvironment; readonly onSignOut?: (() => void) | undefined; readonly children: ReactNode }) {
  return (
    <>
      <header className="topbar">
        <div className="topbar-inner">
          <span className="brand">
            <BrandMark />
            <span>{COPY.area}</span>
          </span>
          <span className="topbar-end">
            <span className={`badge badge-${environment}`}>{COPY.badge[environment]}</span>
            {onSignOut ? (
              <button type="button" className="pill pill-quiet" onClick={onSignOut}>
                {COPY.signOut}
              </button>
            ) : null}
          </span>
        </div>
      </header>
      <main className="page">{children}</main>
    </>
  );
}

/** The app icon, as on the public pages. */
function BrandMark() {
  return (
    <svg width="32" height="32" viewBox="0 0 120 120" role="img" aria-label={COPY.brand}>
      <rect width="120" height="120" rx="27" fill="#000" />
      <rect x=".75" y=".75" width="118.5" height="118.5" rx="26.5" fill="none" stroke="rgba(255,255,255,.18)" strokeWidth="1.5" />
      <path d="M33 42l13 8 14-15 14 15 13-8" stroke="#fff" strokeWidth="3.2" fill="none" strokeLinejoin="round" strokeLinecap="round" />
      <text x="60" y="86" textAnchor="middle" fontFamily="-apple-system,Inter,system-ui,sans-serif" fontWeight="800" fontSize="36" letterSpacing="-1.5" fill="#fff">
        RR
      </text>
    </svg>
  );
}
