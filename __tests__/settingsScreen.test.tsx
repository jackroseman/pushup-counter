import React from 'react';
import { act, create, ReactTestRenderer } from 'react-test-renderer';

import { SettingsScreen } from '../src/screens/SettingsScreen';

const noop = () => {};

function render(signedIn: boolean) {
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(
      <SettingsScreen
        goalValue="50 a day"
        onGoal={noop}
        repSound={false}
        onRepSound={noop}
        notificationsValue="On"
        onNotifications={noop}
        reminderValue="6:00 PM"
        onReminder={noop}
        quietHoursValue="9 PM – 8 AM"
        onQuietHours={noop}
        pings={null}
        account={
          signedIn
            ? {
                profileValue: '@jack',
                onProfile: noop,
                backupValue: 'All',
                backupAttention: false,
                onBackup: noop,
                onSignOut: noop,
                onDelete: noop,
              }
            : null
        }
        message={null}
        version="1.3.2"
        onPrivacyPolicy={noop}
        onSupport={noop}
        onContactSupport={noop}
      />,
    );
  });
  return renderer;
}

describe('Settings Rep sound', () => {
  it('shows the Rep sound switch', () => {
    const renderer = render(true);
    const titles = renderer.root.findAllByProps({ icon: 'speaker' }).map((n) => n.props.title);
    expect(titles).toContain('Rep sound');
    act(() => {
      renderer.unmount();
    });
  });
});

describe('Settings Support links', () => {
  it('shows Privacy Policy, Support, and Contact support whether or not the person is signed in', () => {
    for (const signedIn of [true, false]) {
      const renderer = render(signedIn);
      const titles = renderer.root.findAllByProps({ chevron: true }).map((n) => n.props.title);
      expect(titles).toEqual(expect.arrayContaining(['Privacy Policy', 'Support', 'Contact support']));
      act(() => {
        renderer.unmount();
      });
    }
  });
});
