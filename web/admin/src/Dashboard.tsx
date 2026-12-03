import type { ReactNode } from 'react';
import { COPY } from './copy';
import { formatCell, formatCount, formatDay, formatDecimal, formatPercent, formatSeconds } from './format';
import type { Challenges, DailyRow, Notifications, Overview, Retention, SyncHealth } from './metrics';
import { RANGES, SECTIONS } from './sections';
import type { AdminEnvironment, Load, MetricKey, Metrics, RangeDays } from './sections';
import { Page, Spinner } from './Shell';

type DashboardProps = {
  readonly environment: AdminEnvironment;
  readonly metrics: Metrics;
  readonly range: RangeDays;
  readonly onRange: (next: RangeDays) => void;
  readonly onRetry: (key: MetricKey) => void;
  readonly onSignOut: () => void;
};

const WIDE: ReadonlySet<string> = new Set(['daily-active-users', 'set-sync-health', 'retention']);

/** Shows what it is given. It never computes a metric. */
export function Dashboard({ environment, metrics, range, onRange, onRetry, onSignOut }: DashboardProps) {
  const card = <T,>(id: (typeof SECTIONS)[number]['id'], load: Load<T>, key: MetricKey | null, render: (data: T) => ReactNode) => {
    const title = SECTIONS.find((s) => s.id === id)?.title ?? id;
    return (
      <section key={id} className={WIDE.has(id) ? 'card wide' : 'card'} aria-labelledby={`${id}-title`}>
        <h2 id={`${id}-title`}>{title}</h2>
        {load.kind === 'loading' ? <Loading /> : null}
        {load.kind === 'error' ? <Failed onRetry={key ? () => { onRetry(key); } : undefined} /> : null}
        {load.kind === 'ready' ? render(load.data) : null}
      </section>
    );
  };
  return (
    <Page environment={environment} onSignOut={onSignOut}>
      <h1 className="sr-only">{COPY.pageTitle}</h1>
      <RangeControl value={range} onChange={onRange} />
      <div className="grid">
        {card('overview', metrics.overview, 'overview', (d) => <OverviewTiles data={d} range={range} />)}
        {card('daily-active-users', metrics.daily, 'daily', (d) => <DailyChart rows={d} />)}
        {card('set-sync-health', metrics.syncHealth, 'syncHealth', (d) => <SyncTiles data={d} />)}
        {card('retention', metrics.retention, 'retention', (d) => <RetentionView data={d} />)}
        {card('challenges', metrics.challenges, 'challenges', (d) => <ChallengeTiles data={d} />)}
        {card('notifications', metrics.notifications, 'notifications', (d) => <NotificationTiles data={d} />)}
        <section key="free-tier-usage" className="card" aria-labelledby="free-tier-usage-title">
          <h2 id="free-tier-usage-title">Free-tier usage</h2>
          <p className="state">{COPY.usageNotConnected}</p>
        </section>
      </div>
    </Page>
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

function Loading() {
  return (
    <p className="state" role="status">
      <Spinner />
      {COPY.loading}
    </p>
  );
}

function Failed({ onRetry }: { readonly onRetry: (() => void) | undefined }) {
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
}

function Tiles({ items }: { readonly items: readonly (readonly [label: string, value: string])[] }) {
  return (
    <dl className="tiles">
      {items.map(([label, value]) => (
        <div key={label} className="tile">
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function OverviewTiles({ data, range }: { readonly data: Overview; readonly range: RangeDays }) {
  const last = `last ${String(range)} days`;
  return (
    <>
      <Tiles
        items={[
          ['Total users', formatCount(data.totalUsers)],
          [`New users, ${last}`, formatCount(data.newUsers)],
          ['Active today', formatCount(data.activeToday)],
          ['Active, 7 days', formatCount(data.activeWeek)],
          ['Active, 30 days', formatCount(data.activeMonth)],
          [`Sets, ${last}`, formatCount(data.sets)],
          [`Reps, ${last}`, formatCount(data.reps)],
          ['Sets today', formatCount(data.setsToday)],
          ['Reps today', formatCount(data.repsToday)],
        ]}
      />
      <p className="note">
        As of {formatDay(data.asOf)}. {COPY.timeZoneNote}
      </p>
    </>
  );
}

function DailyChart({ rows }: { readonly rows: readonly DailyRow[] }) {
  if (rows.length === 0) return <p className="state">{COPY.empty}</p>;
  const tallest = Math.max(1, ...rows.map((r) => r.activeUsers));
  const first = rows[0];
  const last = rows[rows.length - 1];
  const label = first && last ? `Daily active users, ${formatDay(first.day)} to ${formatDay(last.day)}` : 'Daily active users';
  return (
    <>
      <svg className="bars" viewBox={`0 0 ${String(rows.length)} 100`} preserveAspectRatio="none" role="img" aria-label={label}>
        {rows.map((r, i) => {
          const height = (r.activeUsers / tallest) * 100;
          return <rect key={r.day} x={i + 0.1} y={100 - height} width={0.8} height={height} />;
        })}
      </svg>
      <div className="scroll">
        <table>
          <caption className="sr-only">Most recent days</caption>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col">Active users</th>
              <th scope="col">Sets</th>
              <th scope="col">Reps</th>
              <th scope="col">New users</th>
            </tr>
          </thead>
          <tbody>
            {rows.slice(-7).reverse().map((r) => (
              <tr key={r.day}>
                <th scope="row">{formatDay(r.day)}</th>
                <td>{formatCount(r.activeUsers)}</td>
                <td>{formatCount(r.sets)}</td>
                <td>{formatCount(r.reps)}</td>
                <td>{formatCount(r.newUsers)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function SyncTiles({ data }: { readonly data: SyncHealth }) {
  return (
    <>
      <Tiles
        items={[
          ['Sets accepted', formatCount(data.accepted)],
          ['Arrived on first try', formatPercent(data.firstTryPercent)],
          ['Average attempts', formatDecimal(data.averageAttempts)],
          ['Median wait', formatSeconds(data.waitMedianSeconds)],
          ['Slowest wait', formatSeconds(data.waitSlowestSeconds)],
          ['Arrived over 1 hour late', formatCount(data.arrivedOver1h)],
          ['Sets refused', formatCount(data.rejected)],
          ['Refused, not dismissed', formatCount(data.rejectedOpen)],
        ]}
      />
      {data.rejectedByReason.length > 0 ? (
        <div className="scroll">
          <table>
            <caption>Refused sets by reason</caption>
            <thead>
              <tr>
                <th scope="col">Reason</th>
                <th scope="col">Sets</th>
              </tr>
            </thead>
            <tbody>
              {data.rejectedByReason.map((r) => (
                <tr key={r.reason}>
                  <th scope="row">{r.reason}</th>
                  <td>{formatCount(r.sets)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      {data.byAppVersion.length > 0 ? (
        <div className="scroll">
          <table>
            <caption>By app version</caption>
            <thead>
              <tr>
                <th scope="col">Version</th>
                <th scope="col">Accepted</th>
                <th scope="col">Refused</th>
              </tr>
            </thead>
            <tbody>
              {data.byAppVersion.map((r) => (
                <tr key={r.appVersion}>
                  <th scope="row">{r.appVersion}</th>
                  <td>{formatCount(r.accepted)}</td>
                  <td>{formatCount(r.rejected)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </>
  );
}

function RetentionView({ data }: { readonly data: Retention }) {
  const tile = (label: string, step: Retention['day1']): readonly [string, string] => [
    label,
    step.percent === null ? formatPercent(null) : `${formatPercent(step.percent)} (${formatCount(step.retained)} of ${formatCount(step.eligible)})`,
  ];
  return (
    <>
      <Tiles items={[tile('Day 1', data.day1), tile('Day 7', data.day7), tile('Day 30', data.day30)]} />
      {data.cohorts.length > 0 ? (
        <div className="scroll">
          <table>
            <caption>Most recent signup days. A dash means that day is not over yet.</caption>
            <thead>
              <tr>
                <th scope="col">Signed up</th>
                <th scope="col">People</th>
                <th scope="col">Day 1</th>
                <th scope="col">Day 7</th>
                <th scope="col">Day 30</th>
              </tr>
            </thead>
            <tbody>
              {data.cohorts.slice(-14).reverse().map((c) => (
                <tr key={c.signupDay}>
                  <th scope="row">{formatDay(c.signupDay)}</th>
                  <td>{formatCount(c.size)}</td>
                  <td>{formatCell(c.day1)}</td>
                  <td>{formatCell(c.day7)}</td>
                  <td>{formatCell(c.day30)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="state">{COPY.empty}</p>
      )}
    </>
  );
}

function ChallengeTiles({ data }: { readonly data: Challenges }) {
  return (
    <Tiles
      items={[
        ['Created', formatCount(data.created)],
        ['Completed', formatCount(data.completed)],
        ['Invites sent', formatCount(data.invitesSent)],
        ['Invites accepted', formatCount(data.invitesAccepted)],
        ['Acceptance rate', formatPercent(data.acceptancePercent)],
        ['Average people', formatDecimal(data.averageParticipants)],
      ]}
    />
  );
}

function NotificationTiles({ data }: { readonly data: Notifications }) {
  return (
    <Tiles
      items={[
        ['Notifications on', formatCount(data.pushOn)],
        ['Notifications off', formatCount(data.pushOff)],
        ['Share on', formatPercent(data.percentOn)],
        ['Total users', formatCount(data.totalUsers)],
      ]}
    />
  );
}

