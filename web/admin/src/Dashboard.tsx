import { useState } from 'react';
import { COPY } from './copy';
import { RANGES, SECTIONS } from './sections';
import type { AdminEnvironment, RangeDays, SectionId, SectionState, SectionStates } from './sections';

type DashboardProps = {
  readonly environment: AdminEnvironment;
  readonly sections: SectionStates;
  readonly onRetry?: (section: SectionId) => void;
};

export function Dashboard({ environment, sections, onRetry }: DashboardProps) {
  const [range, setRange] = useState<RangeDays>(30);
  return (
    <>
      <TopBar environment={environment} />
      <main className="page">
        <h1 className="sr-only">{COPY.pageTitle}</h1>
        <RangeControl value={range} onChange={setRange} />
        <div className="grid">
          {SECTIONS.map(({ id, title }) => (
            <section key={id} className="card" aria-labelledby={`${id}-title`}>
              <h2 id={`${id}-title`}>{title}</h2>
              <SectionBody state={sections[id]} onRetry={onRetry ? () => { onRetry(id); } : undefined} />
            </section>
          ))}
        </div>
      </main>
    </>
  );
}

function TopBar({ environment }: { readonly environment: AdminEnvironment }) {
  return (
    <header className="topbar">
      <div className="topbar-inner">
        <span className="brand">
          <BrandMark />
          <span>{COPY.area}</span>
        </span>
        <span className={`badge badge-${environment}`}>{COPY.badge[environment]}</span>
      </div>
    </header>
  );
}

function RangeControl({ value, onChange }: { readonly value: RangeDays; readonly onChange: (next: RangeDays) => void }) {
  return (
    <div className="range" role="radiogroup" aria-label={COPY.range}>
      {RANGES.map((days) => (
        <button
          key={days}
          type="button"
          role="radio"
          aria-checked={days === value}
          className={days === value ? 'pill pill-on' : 'pill'}
          onClick={() => { onChange(days); }}
        >
          {days} {COPY.rangeUnit}
        </button>
      ))}
    </div>
  );
}

function SectionBody({ state, onRetry }: { readonly state: SectionState; readonly onRetry: (() => void) | undefined }) {
  switch (state.kind) {
    case 'loading':
      return (
        <p className="state" role="status">
          <span className="spinner" aria-hidden="true" />
          {COPY.loading}
        </p>
      );
    case 'empty':
      return <p className="state">{COPY.empty}</p>;
    case 'error':
      return (
        <div className="state">
          <p role="alert">{COPY.error}</p>
          {onRetry ? (
            <button type="button" className="pill" onClick={onRetry}>
              {COPY.retry}
            </button>
          ) : null}
        </div>
      );
    default: {
      const unreachable: never = state;
      return unreachable;
    }
  }
}

/** The Rep Royale app icon, as on the public pages. */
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
