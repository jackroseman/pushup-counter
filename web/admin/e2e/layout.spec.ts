import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { BROKEN, DENIED, SUPABASE, mockBackend } from './mock';
import type { Replies } from './mock';

// Layout is asserted with geometry, not pixel baselines: fonts differ between machines. The screenshots
// are saved as artifacts for a human to look at. Numbers in them come from mocked replies.
const SCREENSHOT_DIR = process.env['SCREENSHOT_DIR'] ?? 'test-results/screenshots';

const SECTION_TITLES = ['Overview', 'Daily active users', 'Set sync health', 'Retention', 'Challenges', 'Notifications', 'Free-tier usage'];
const ALL_DENIED: Replies = { overview: DENIED, daily: DENIED, sync_health: DENIED, retention: DENIED, challenges: DENIED, notifications: DENIED };

async function openDashboard(page: Page) {
  await page.goto('/admin/');
  await expect(page.getByRole('heading', { level: 2 })).toHaveCount(SECTION_TITLES.length);
  await expect(page.getByRole('status')).toHaveCount(0);
}

test.describe('signed out', () => {
  test('shows the sign-in screen with the staging badge and nothing else', async ({ page }, info) => {
    await mockBackend(page, { signedIn: false });
    await page.goto('/admin/');
    await expect(page.getByRole('button', { name: 'Sign in with Apple' })).toBeVisible();
    await expect(page.getByRole('banner').getByText('STAGING')).toBeVisible();
    await expect(page.getByRole('region')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Sign out' })).toHaveCount(0);
    await expect(page).toHaveTitle('Rep Royale Admin');
    const { scroll, inner } = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, inner: window.innerWidth }));
    expect(scroll).toBeLessThanOrEqual(inner);
    const box = await page.getByRole('button', { name: 'Sign in with Apple' }).boundingBox();
    expect(box?.height).toBeGreaterThanOrEqual(44);
    await page.screenshot({ path: `${SCREENSHOT_DIR}/admin-signed-out-${info.project.name}.png`, fullPage: true });
  });

  test('tapping Sign in with Apple goes to Supabase Auth with the Apple provider and a PKCE challenge', async ({ page }) => {
    const seen = await mockBackend(page, { signedIn: false });
    await page.goto('/admin/');
    await page.getByRole('button', { name: 'Sign in with Apple' }).click();
    await expect.poll(() => seen.authorize.length).toBe(1);
    const url = seen.authorize[0];
    expect(url?.searchParams.get('provider')).toBe('apple');
    expect(url?.searchParams.get('redirect_to')).toBe('http://localhost:4173/admin');
    expect(url?.searchParams.get('code_challenge')).toBeTruthy();
    expect(url?.searchParams.get('code_challenge_method')).toBe('s256');
  });

  test('coming back from a cancelled sign-in says so, then forgets it', async ({ page }) => {
    await mockBackend(page, { signedIn: false });
    await page.goto('/admin/?error=access_denied&error_description=user_cancelled_authorize');
    await expect(page.getByRole('alert')).toHaveText("Couldn't sign in. Try again.");
    await expect(page).toHaveURL('http://localhost:4173/admin/');
    await page.reload();
    await expect(page.getByRole('alert')).toHaveCount(0);
  });
});

test.describe('signed in as an admin', () => {
  test('shows the sections in order with the backend numbers', async ({ page }, info) => {
    await mockBackend(page, { signedIn: true });
    await openDashboard(page);
    await expect(page.getByRole('heading', { level: 2 })).toHaveText(SECTION_TITLES);
    await expect(page.getByRole('banner').getByText('STAGING')).toBeVisible();
    await expect(page.getByRole('region', { name: 'Overview' }).getByText('1,234')).toBeVisible();
    await expect(page.getByRole('region', { name: 'Retention' }).getByText('41% (41 of 100)')).toBeVisible();
    await expect(page.getByRole('region', { name: 'Free-tier usage' }).getByText('Not connected yet')).toBeVisible();
    await page.screenshot({ path: `${SCREENSHOT_DIR}/admin-metrics-${info.project.name}.png`, fullPage: true });
  });

  test('never scrolls sideways', async ({ page }) => {
    await mockBackend(page, { signedIn: true });
    await openDashboard(page);
    const { scroll, inner } = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, inner: window.innerWidth }));
    expect(scroll).toBeLessThanOrEqual(inner);
  });

  test('every control is at least 44px tall', async ({ page }) => {
    await mockBackend(page, { signedIn: true });
    await openDashboard(page);
    const heights = await page.locator('button').evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height));
    expect(heights).toHaveLength(4); // three range pills and Sign out
    for (const h of heights) expect(h).toBeGreaterThanOrEqual(44);
  });

  test('the top bar stays pinned while the page scrolls', async ({ page }) => {
    await mockBackend(page, { signedIn: true });
    await openDashboard(page);
    await page.evaluate(() => { window.scrollTo(0, document.documentElement.scrollHeight); });
    expect((await page.getByRole('banner').boundingBox())?.y).toBe(0);
  });

  test('cards stack on a phone and sit in columns on a wide screen', async ({ page }) => {
    await mockBackend(page, { signedIn: true });
    await openDashboard(page);
    const boxes = await page.locator('section.card').evaluateAll((els) => els.map((el) => { const r = el.getBoundingClientRect(); return { x: Math.round(r.x), w: Math.round(r.width) }; }));
    const viewport = page.viewportSize()?.width ?? 0;
    if (viewport < 720) {
      expect(new Set(boxes.map((b) => b.x)).size).toBe(1);
      expect(boxes.every((b) => b.w === viewport - 32)).toBe(true);
    } else {
      expect(new Set(boxes.map((b) => b.x)).size).toBe(3);
    }
  });

  test('calls only admin functions, as the admin schema, and only talks to localhost and the staging project', async ({ page }) => {
    const seen = await mockBackend(page, { signedIn: true });
    await openDashboard(page);
    expect(seen.rpc.map((c) => c.fn).sort()).toEqual(['challenges', 'daily', 'notifications', 'overview', 'retention', 'sync_health']);
    expect(seen.rpc.every((c) => c.profile === 'admin' && c.authorization === 'Bearer mock-access-token')).toBe(true);
    expect([...seen.hosts].sort()).toEqual(['localhost:4173', new URL(SUPABASE).host]);
  });

  test('changing the range asks the backend again for that range', async ({ page }) => {
    const seen = await mockBackend(page, { signedIn: true });
    await openDashboard(page);
    await page.getByRole('radio', { name: '7 days' }).click();
    await expect(page.getByRole('radio', { name: '7 days' })).toHaveAttribute('aria-checked', 'true');
    await expect.poll(() => seen.rpc.filter((c) => c.days === 7).map((c) => c.fn).sort()).toEqual(['challenges', 'daily', 'overview', 'sync_health']);
  });

  test('one failing section does not take the page down', async ({ page }, info) => {
    await mockBackend(page, { signedIn: true, replies: { challenges: BROKEN } });
    await openDashboard(page);
    await expect(page.getByRole('region', { name: 'Challenges' }).getByRole('alert')).toHaveText("Couldn't load this. Try again.");
    await expect(page.getByRole('region', { name: 'Overview' }).getByText('1,234')).toBeVisible();
    await page.screenshot({ path: `${SCREENSHOT_DIR}/admin-section-error-${info.project.name}.png`, fullPage: true });
  });

  test('sign out goes back to the sign-in screen', async ({ page }) => {
    await mockBackend(page, { signedIn: true });
    await openDashboard(page);
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page.getByRole('button', { name: 'Sign in with Apple' })).toBeVisible();
    await expect(page.getByRole('region')).toHaveCount(0);
  });
});

test.describe('signed in, not an admin', () => {
  test('shows No access with no numbers and a way out', async ({ page }, info) => {
    await mockBackend(page, { signedIn: true, replies: ALL_DENIED });
    await page.goto('/admin/');
    await expect(page.getByRole('heading', { name: 'No access' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
    await expect(page.getByRole('region')).toHaveCount(0);
    expect(await page.locator('body').innerText()).not.toMatch(/\d/);
    await page.screenshot({ path: `${SCREENSHOT_DIR}/admin-no-access-${info.project.name}.png`, fullPage: true });
  });
});
