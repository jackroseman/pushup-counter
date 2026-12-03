import React from 'react';
import { act, create } from 'react-test-renderer';

import { RangeChartCard, useChartSelection } from '../src/components/RangeChartCard';
import { rangeChart } from '../src/progress/allSets';

jest.mock('../src/ui', () => {
  const { Text, View } = require('react-native');
  return {
    Card: View,
    Icon: () => null,
    Segmented: () => null,
    Text,
    color: new Proxy({}, { get: (_t, k) => String(k) }),
    space: new Proxy({}, { get: () => 4 }),
    radius: new Proxy({}, { get: () => 2 }),
    type: new Proxy({}, { get: () => ({ fontSize: 15 }) }),
  };
});

const zone = 'America/New_York';
const now = Date.parse('2026-11-25T16:30:00-05:00');
const startedAt = Date.parse('2026-11-23T08:00:00-05:00');
const record = { id: 'a', startedAt, endedAt: startedAt + 1000, reps: [], calibratedTopDistance: null } as never;
const server = new Map([['a', 155]]);

const onSeeAll = jest.fn();

function Harness() {
  const selection = useChartSelection('week');
  const chart = rangeChart([record], 'week', now, zone, server);
  return <RangeChartCard chart={chart} range="week" onRange={() => {}} selection={selection} onSeeAll={onSeeAll} />;
}

const touch = (x: number) =>
  ({
    nativeEvent: { locationX: x, pageX: x, pageY: 0, touches: [{ identifier: 1, pageX: x, pageY: 0 }], changedTouches: [{ identifier: 1, pageX: x, pageY: 0 }], identifier: 1 },
    touchHistory: {
      indexOfSingleActiveTouch: 1,
      mostRecentTimeStamp: 1,
      numberActiveTouches: 1,
      touchBank: [undefined, { touchActive: true, startPageX: x, startPageY: 0, startTimeStamp: 1, currentPageX: x, currentPageY: 0, currentTimeStamp: 1, previousPageX: x, previousPageY: 0, previousTimeStamp: 1 }],
    },
  }) as never;

describe('RangeChartCard', () => {
  it('shows the range total, then the pressed bar, then the range again on a second tap', () => {
    let r!: ReturnType<typeof create>;
    act(() => {
      r = create(<Harness />);
    });
    const bars = () => r.root.findByProps({ accessibilityRole: 'adjustable' });
    const text = () => JSON.stringify(r.toJSON());
    act(() => bars().props.onLayout({ nativeEvent: { layout: { width: 70 } } }));
    expect(text()).toContain('This week');

    const press = (x: number) => {
      act(() => {
        bars().props.onResponderGrant(touch(x));
        bars().props.onResponderRelease(touch(x));
      });
    };
    press(5); // Monday: 7 bars across 70
    expect(text()).toContain('155');
    expect(text()).toContain('Monday');
    expect(bars().props.accessibilityValue.text).toBe('Monday, 155 push-ups');
    press(15); // Tuesday has no sets
    expect(text()).toContain('Tuesday');
    press(15); // tap the same bar again
    expect(text()).toContain('This week');
  });

  it('opens All sets on the selected range from the See all sets row', () => {
    let r!: ReturnType<typeof create>;
    act(() => {
      r = create(<Harness />);
    });
    act(() => r.root.findByProps({ accessibilityLabel: 'See all sets' }).props.onPress());
    expect(onSeeAll).toHaveBeenCalledWith('week');
  });

  const fills = (r: ReturnType<typeof create>) =>
    r.root
      .findAll((n) => typeof n.type === 'string' && n.props.pointerEvents === 'none')
      .map((col) => {
        const bar = col.findAll((n) => n.props.style && !Array.isArray(n.props.style) && n.props.style.backgroundColor)[0];
        return { color: bar.props.style.backgroundColor, opacity: bar.props.style.opacity };
      });

  it('draws every bar alike when nothing is selected, including today, and lights only the picked one', () => {
    let r!: ReturnType<typeof create>;
    act(() => {
      r = create(<Harness />);
    });
    expect(fills(r).every((f) => f.color !== 'label' && f.opacity === 1)).toBe(true);
    const bars = r.root.findByProps({ accessibilityRole: 'adjustable' });
    act(() => bars.props.onLayout({ nativeEvent: { layout: { width: 70 } } }));
    act(() => {
      bars.props.onResponderGrant(touch(5));
      bars.props.onResponderRelease(touch(5));
    });
    const picked = fills(r);
    expect(picked.filter((f) => f.color === 'label')).toHaveLength(1);
    expect(picked.filter((f) => f.opacity < 1)).toHaveLength(6);
  });

  it('shows no number while loading, and the plain error with a retry when it failed', () => {
    const retry = jest.fn();
    const render = (state: 'loading' | 'error') => {
      let r!: ReturnType<typeof create>;
      function Card() {
        const selection = useChartSelection('week');
        return <RangeChartCard chart={null} state={state} onRetry={retry} range="week" onRange={() => {}} selection={selection} />;
      }
      act(() => {
        r = create(<Card />);
      });
      return r;
    };
    const loading = JSON.stringify(render('loading').toJSON());
    expect(loading).not.toMatch(/push-ups|"This week"/);
    expect(loading).toContain('Loading');
    const failed = render('error');
    expect(JSON.stringify(failed.toJSON())).toContain("Couldn't load this. Try again.");
    act(() => failed.root.findByProps({ accessibilityLabel: "Couldn't load this. Try again." }).props.onPress());
    expect(retry).toHaveBeenCalled();
  });
});
