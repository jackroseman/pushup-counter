import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { COPY } from './copy';
import { Dashboard } from './Dashboard';
import { SECTIONS } from './sections';
import type { SectionState, SectionStates } from './sections';

const all = (state: SectionState): SectionStates => ({
  overview: state,
  'daily-active-users': state,
  'set-sync-health': state,
  retention: state,
  challenges: state,
  notifications: state,
  'free-tier-usage': state,
});

describe('Dashboard shell', () => {
  it('lists the sections in the order the RFC fixes, each under its own heading', () => {
    render(<Dashboard environment="staging" sections={all({ kind: 'empty' })} />);
    const headings = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    expect(headings).toEqual([
      'Overview',
      'Daily active users',
      'Set sync health',
      'Retention',
      'Challenges',
      'Notifications',
      'Free-tier usage',
    ]);
    expect(headings).toEqual(SECTIONS.map((s) => s.title));
    expect(screen.getAllByRole('region')).toHaveLength(SECTIONS.length);
  });

  it('shows STAGING or PRODUCTION in the top bar', () => {
    const { rerender } = render(<Dashboard environment="staging" sections={all({ kind: 'empty' })} />);
    expect(within(screen.getByRole('banner')).getByText('STAGING')).toBeInTheDocument();
    expect(screen.queryByText('PRODUCTION')).not.toBeInTheDocument();
    rerender(<Dashboard environment="production" sections={all({ kind: 'empty' })} />);
    expect(within(screen.getByRole('banner')).getByText('PRODUCTION')).toBeInTheDocument();
    expect(screen.queryByText('STAGING')).not.toBeInTheDocument();
  });

  it('an empty section says "No data yet" and shows no numbers', () => {
    render(<Dashboard environment="staging" sections={all({ kind: 'empty' })} />);
    expect(screen.getAllByText(COPY.empty)).toHaveLength(SECTIONS.length);
    for (const region of screen.getAllByRole('region')) expect(region.textContent).not.toMatch(/\d/);
  });

  it('a loading section shows a spinner and "Loading"', () => {
    render(<Dashboard environment="staging" sections={all({ kind: 'loading' })} />);
    expect(screen.getAllByRole('status')).toHaveLength(SECTIONS.length);
    expect(screen.getAllByText(COPY.loading)).toHaveLength(SECTIONS.length);
    expect(screen.queryByText(COPY.empty)).not.toBeInTheDocument();
  });

  it('a failed section says so and offers Try again for that section only', async () => {
    const onRetry = vi.fn();
    render(<Dashboard environment="staging" sections={{ ...all({ kind: 'empty' }), retention: { kind: 'error' } }} onRetry={onRetry} />);
    expect(screen.getByRole('alert')).toHaveTextContent("Couldn't load this. Try again.");
    expect(screen.getAllByText(COPY.empty)).toHaveLength(SECTIONS.length - 1);
    await userEvent.click(screen.getByRole('button', { name: COPY.retry }));
    expect(onRetry).toHaveBeenCalledExactlyOnceWith('retention');
  });

  it('a failed section without a retry handler shows no dead button', () => {
    render(<Dashboard environment="staging" sections={all({ kind: 'error' })} />);
    expect(screen.queryByRole('button', { name: COPY.retry })).not.toBeInTheDocument();
  });

  it('the range control starts on 30 days and moves with the tap', async () => {
    render(<Dashboard environment="staging" sections={all({ kind: 'empty' })} />);
    const group = screen.getByRole('radiogroup', { name: COPY.range });
    const radios = within(group).getAllByRole('radio');
    expect(radios.map((r) => r.textContent)).toEqual(['7 days', '30 days', '90 days']);
    expect(radios.map((r) => r.getAttribute('aria-checked'))).toEqual(['false', 'true', 'false']);
    await userEvent.click(radios[2]!);
    expect(radios.map((r) => r.getAttribute('aria-checked'))).toEqual(['false', 'false', 'true']);
  });

  it('has no sign-out or sign-in control yet', () => {
    render(<Dashboard environment="staging" sections={all({ kind: 'empty' })} />);
    expect(screen.queryByText(/sign/i)).not.toBeInTheDocument();
  });
});
