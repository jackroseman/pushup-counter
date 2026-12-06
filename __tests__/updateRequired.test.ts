import {
  OPEN_FAILED_MESSAGE,
  OPEN_FAILED_TITLE,
  UPDATE_BUTTON,
  UPDATE_MESSAGE,
  UPDATE_TITLE,
  createUpdateGate,
  fetchUpdateRequired,
  showUpdateRequired,
  updateUrl,
  type ShowAlert,
} from '../src/updates/updateRequired';
import site from '../src/config/site.json';

const flush = () => new Promise<void>((resolve) => setImmediate(resolve));

const links = { testFlight: 'https://testflight.example/join/abc', appStore: 'https://apps.example/app/id1' };

function rpcReturning(result: { data: unknown; error: unknown } | Error) {
  const calls: Array<{ fn: string; args: unknown }> = [];
  return {
    calls,
    client: {
      rpc: async (fn: string, args: unknown) => {
        calls.push({ fn, args });
        if (result instanceof Error) throw result;
        return result;
      },
    } as unknown as Parameters<typeof fetchUpdateRequired>[0],
  };
}

describe('fetchUpdateRequired', () => {
  it('sends the app version and shows what the database answers', async () => {
    const yes = rpcReturning({ data: true, error: null });
    expect(await fetchUpdateRequired(yes.client, '1.3.2')).toBe(true);
    expect(yes.calls).toEqual([{ fn: 'app_update_required', args: { p_app_version: '1.3.2' } }]);
    expect(await fetchUpdateRequired(rpcReturning({ data: false, error: null }).client, '1.3.3')).toBe(false);
  });

  it('fails open: an RPC error, a thrown error, an odd answer, or no backend never requires an update', async () => {
    expect(await fetchUpdateRequired(rpcReturning({ data: null, error: { message: 'boom' } }).client, '1.0.0')).toBe(false);
    expect(await fetchUpdateRequired(rpcReturning({ data: true, error: { message: 'boom' } }).client, '1.0.0')).toBe(false);
    expect(await fetchUpdateRequired(rpcReturning(new Error('Network request failed')).client, '1.0.0')).toBe(false);
    expect(await fetchUpdateRequired(rpcReturning({ data: 'true', error: null }).client, '1.0.0')).toBe(false);
    expect(await fetchUpdateRequired(null, '1.0.0')).toBe(false);
  });
});

describe('updateUrl', () => {
  it('opens the App Store only for an App Store install', () => {
    expect(updateUrl('production', links)).toBe(links.appStore);
  });

  it('opens TestFlight for TestFlight, review, development and unknown installs', () => {
    for (const environment of ['sandbox', 'xcode', null, undefined] as const) {
      expect(updateUrl(environment, links)).toBe(links.testFlight);
    }
  });

  it('opens TestFlight when no App Store link is set', () => {
    expect(updateUrl('production', { ...links, appStore: null })).toBe(links.testFlight);
  });

  it('ships with the public TestFlight link and the App Store listing URL', () => {
    expect(site.testflightJoinUrl).toMatch(/^https:\/\/testflight\.apple\.com\/join\//);
    expect(site.appStoreUrl).toBe('https://apps.apple.com/app/id6829467517');
    expect(updateUrl('production', { testFlight: site.testflightJoinUrl, appStore: site.appStoreUrl })).toBe(site.appStoreUrl);
  });
});

describe('showUpdateRequired', () => {
  function harness(opens: Array<boolean>) {
    const shown: Array<{ title: string; message: string; labels: string[]; cancelable: boolean; press: () => void }> = [];
    const alert: ShowAlert = (title, message, buttons, options) =>
      shown.push({ title, message, labels: buttons.map((b) => b.text), cancelable: options.cancelable, press: buttons[0].onPress });
    const left = jest.fn();
    const queue = [...opens];
    const openUpdatePage = jest.fn(async () => queue.shift() ?? false);
    showUpdateRequired({ alert, openUpdatePage, onLeft: left });
    return { shown, left, openUpdatePage };
  }

  it('is blocking: one Update button and it cannot be cancelled', () => {
    const { shown } = harness([true]);
    expect(shown).toHaveLength(1);
    expect(shown[0]).toMatchObject({ title: UPDATE_TITLE, message: UPDATE_MESSAGE, labels: [UPDATE_BUTTON], cancelable: false });
    expect(UPDATE_TITLE).toBe('Please update Rep Royale');
  });

  it('leaves the app when the update page opens, with nothing else shown', async () => {
    const { shown, left, openUpdatePage } = harness([true]);
    shown[0].press();
    await flush();
    expect(openUpdatePage).toHaveBeenCalledTimes(1);
    expect(left).toHaveBeenCalledTimes(1);
    expect(shown).toHaveLength(1);
  });

  it('says so when the page cannot open, then shows the required alert again, every time', async () => {
    const { shown, left } = harness([false, false, true]);
    shown[0].press();
    await flush();
    expect(shown).toHaveLength(2);
    expect(shown[1]).toMatchObject({ title: OPEN_FAILED_TITLE, message: OPEN_FAILED_MESSAGE, labels: ['OK'], cancelable: false });
    shown[1].press();
    expect(shown).toHaveLength(3);
    expect(shown[2]).toMatchObject({ title: UPDATE_TITLE, labels: [UPDATE_BUTTON], cancelable: false });
    shown[2].press();
    await flush();
    expect(shown).toHaveLength(4);
    shown[3].press();
    expect(shown).toHaveLength(5);
    shown[4].press();
    await flush();
    expect(left).toHaveBeenCalledTimes(1);
  });
});

describe('createUpdateGate', () => {
  function gateWith(answers: boolean[]) {
    let route: string | undefined = 'Today';
    const queue = [...answers];
    const shows: Array<() => void> = [];
    const gate = createUpdateGate({
      fetchRequired: async () => queue.shift() ?? false,
      currentRoute: () => route,
      show: (onLeft) => shows.push(onLeft),
    });
    return { gate, shows, goTo: (name: string | undefined) => { route = name; } };
  }

  it('shows the alert when an update is required and the person is on a tab', async () => {
    const { gate, shows } = gateWith([true]);
    await gate.check();
    expect(shows).toHaveLength(1);
  });

  it('shows nothing when no update is required', async () => {
    const { gate, shows } = gateWith([false]);
    await gate.check();
    gate.present();
    expect(shows).toHaveLength(0);
  });

  it('waits out a set, its countdown and the summary, then shows once the person is back on a tab', async () => {
    const { gate, shows, goTo } = gateWith([true]);
    goTo('Session');
    await gate.check();
    expect(shows).toHaveLength(0);
    goTo('Summary');
    gate.present();
    expect(shows).toHaveLength(0);
    goTo('Today');
    gate.present();
    expect(shows).toHaveLength(1);
  });

  it('waits until navigation is ready', async () => {
    const { gate, shows, goTo } = gateWith([true]);
    goTo(undefined);
    await gate.check();
    expect(shows).toHaveLength(0);
    goTo('Today');
    gate.present();
    expect(shows).toHaveLength(1);
  });

  it('does not stack a second alert while one is open', async () => {
    const { gate, shows } = gateWith([true, true]);
    await gate.check();
    gate.present();
    await gate.check();
    expect(shows).toHaveLength(1);
  });

  it('asks again after the person leaves for the store and comes back, and shows it again if still required', async () => {
    const { gate, shows } = gateWith([true, true]);
    await gate.check();
    shows[0]();
    await gate.check();
    expect(shows).toHaveLength(2);
  });

  it('a failed check lets the app run, even after an earlier check said an update was required', async () => {
    const { gate, shows, goTo } = gateWith([true, false]);
    goTo('Session');
    await gate.check();
    await gate.check();
    goTo('Today');
    gate.present();
    expect(shows).toHaveLength(0);
  });

  it('uses only the newest answer when checks overlap', async () => {
    let release: (v: boolean) => void = () => {};
    const slow = new Promise<boolean>((resolve) => { release = resolve; });
    const answers = [slow, Promise.resolve(false)];
    const shows: Array<() => void> = [];
    const gate = createUpdateGate({ fetchRequired: () => answers.shift() ?? Promise.resolve(false), currentRoute: () => 'Today', show: (l) => shows.push(l) });
    const first = gate.check();
    await gate.check();
    release(true);
    await first;
    expect(shows).toHaveLength(0);
  });
});
