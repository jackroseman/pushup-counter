import React from 'react';
import { act, create } from 'react-test-renderer';

import { DEFAULT_APP_SETTINGS } from '../src/backend/appSettings';
import type { Participant } from '../src/battles/model';
import type { PersonUi } from '../src/battles/personMenu';

const mockClient = { id: 'client' };
jest.mock('../src/backend/supabase', () => ({
  get supabase() {
    return mockClient;
  },
}));
jest.mock('../src/backend/BackendProvider', () => ({ useBackend: () => ({ appSettings: mockSettings }) }));
const mockSettings = DEFAULT_APP_SETTINGS;
jest.mock('../src/battles/api', () => ({
  api: {
    reportUser: jest.fn(),
    blockUser: jest.fn(),
    kickReportAlert: jest.fn(),
    kickNotify: jest.fn(),
  },
}));

import { api } from '../src/battles/api';
import { usePersonMenu } from '../src/screens/compete/usePersonMenu';

const mocked = api as unknown as Record<'reportUser' | 'blockUser' | 'kickReportAlert' | 'kickNotify', jest.Mock>;

function fakeUi(answers: Array<number | null>) {
  const shown: string[] = [];
  const ui: PersonUi = {
    async sheet(o) {
      shown.push(o.title);
      return answers.shift() ?? null;
    },
    async alert(title) {
      shown.push(title);
      return answers.shift() ?? 0;
    },
  };
  return { ui, shown };
}

function mount(ui: PersonUi) {
  let hook!: ReturnType<typeof usePersonMenu>;
  function Probe() {
    hook = usePersonMenu(ui);
    return null;
  }
  act(() => {
    create(<Probe />);
  });
  return () => hook;
}

const brett = { userId: 'u-brett', username: 'brett', displayName: 'Brett' };

beforeEach(() => {
  Object.values(mocked).forEach((m) => m.mockReset());
  mocked.reportUser.mockResolvedValue({ ok: true, data: null });
  mocked.blockUser.mockResolvedValue({ ok: true, data: null });
});

describe('usePersonMenu', () => {
  it('sends the person, the reason key and the entry point, then asks the alert function to run', async () => {
    const { ui, shown } = fakeUi([0, 1, 1]);
    const hook = mount(ui);
    await hook().open('challenge', brett, { challengeId: 'chal-1' });
    expect(mocked.reportUser).toHaveBeenCalledWith(mockClient, 'u-brett', 'harassment', 'challenge', 'chal-1');
    expect(mocked.kickReportAlert).toHaveBeenCalledWith(mockClient);
    expect(shown).toEqual(['Brett (@brett)', 'Report Brett', 'Report sent']);
  });

  it('does not ask for an email alert, and does not say Report sent, when the report fails', async () => {
    mocked.reportUser.mockResolvedValue({ ok: false, message: 'network error' });
    const { ui, shown } = fakeUi([0, 0, 0]);
    const hook = mount(ui);
    await hook().open('profile', brett);
    expect(mocked.kickReportAlert).not.toHaveBeenCalled();
    expect(shown).toEqual(['Brett (@brett)', 'Report Brett', "Couldn't send the report"]);
  });

  it('shows the limit alert for the daily limit error', async () => {
    mocked.reportUser.mockResolvedValue({ ok: false, message: 'too many reports today' });
    const { ui, shown } = fakeUi([0, 0]);
    const hook = mount(ui);
    await hook().open('profile', brett);
    expect(shown).toEqual(['Brett (@brett)', 'Report Brett', 'Report limit reached']);
    expect(mocked.reportUser).toHaveBeenCalledTimes(1);
  });

  it('Block after a report blocks only after the confirmation, then runs onBlocked', async () => {
    const onBlocked = jest.fn();
    const { ui, shown } = fakeUi([0, 0, 0, 1]);
    const hook = mount(ui);
    await hook().open('profile', brett, { onBlocked });
    expect(shown).toEqual(['Brett (@brett)', 'Report Brett', 'Report sent', 'Block Brett?']);
    expect(mocked.blockUser).toHaveBeenCalledWith(mockClient, 'u-brett');
    expect(mocked.kickNotify).toHaveBeenCalled();
    expect(onBlocked).toHaveBeenCalledTimes(1);
  });

  it('a declined Block confirmation blocks no one', async () => {
    const { ui } = fakeUi([0, 0, 0, 0]);
    const hook = mount(ui);
    await hook().open('profile', brett);
    expect(mocked.blockUser).not.toHaveBeenCalled();
  });
});

describe('challenge entry point', () => {
  const player = (userId: string, username: string, isMe = false): Participant => ({
    userId,
    username,
    displayName: null,
    status: 'accepted',
    isMe,
    attemptsUsed: 0,
    validReps: null,
    metricValue: null,
    avgDepthPct: null,
    tempoScore: null,
    rank: null,
    isWinner: false,
  });

  it('with one other player skips the picker', async () => {
    const { ui, shown } = fakeUi([null]);
    const hook = mount(ui);
    await hook().openForChallenge('chal-1', [player('me', 'sunny', true), player('u-brett', 'brett')]);
    expect(shown).toEqual(['@brett']);
  });

  it('with several players asks who first, never lists you, and reports with the challenge id', async () => {
    const labels: string[][] = [];
    const answers: Array<number | null> = [1, 0, 0, 1];
    const shown: string[] = [];
    const ui: PersonUi = {
      async sheet(o) {
        shown.push(o.title);
        labels.push(o.options.map((x) => x.label));
        return answers.shift() ?? null;
      },
      async alert(title) {
        shown.push(title);
        return answers.shift() ?? 0;
      },
    };
    const hook = mount(ui);
    await hook().openForChallenge('chal-1', [player('me', 'sunny', true), player('u-jack', 'jack'), player('u-brett', 'brett')]);
    expect(labels[0]).toEqual(['@jack', '@brett']);
    expect(shown.slice(0, 2)).toEqual(['Report or block a player', '@brett']);
    expect(mocked.reportUser).toHaveBeenCalledWith(mockClient, 'u-brett', 'offensive_name', 'challenge', 'chal-1');
  });

  it('does nothing when you are the only player', async () => {
    const { ui, shown } = fakeUi([]);
    const hook = mount(ui);
    await hook().openForChallenge('chal-1', [player('me', 'sunny', true)]);
    expect(shown).toEqual([]);
  });
});
