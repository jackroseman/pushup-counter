import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

// Layout is asserted with geometry, not pixel baselines: fonts differ between machines. The screenshots
// are saved as artifacts for a human to look at.
const SCREENSHOT_DIR = process.env['SCREENSHOT_DIR'] ?? 'test-results/screenshots';

const SECTION_TITLES = ['Overview', 'Daily active users', 'Set sync health', 'Retention', 'Challenges', 'Notifications', 'Free-tier usage'];

async function open(page: Page) {
  await page.goto('/admin/');
  await expect(page.getByRole('heading', { level: 2 })).toHaveCount(SECTION_TITLES.length);
}

async function cardBoxes(page: Page) {
  const boxes = await page.locator('section.card').evaluateAll((els) =>
    els.map((el) => {
      const r = el.getBoundingClientRect();
      return { x: Math.round(r.x), y: Math.round(r.y + window.scrollY), w: Math.round(r.width) };
    }),
  );
  return boxes;
}

test('shows the sections in order with an honest empty state and a staging badge', async ({ page }) => {
  await open(page);
  await expect(page.getByRole('heading', { level: 2 })).toHaveText(SECTION_TITLES);
  await expect(page.getByText('No data yet')).toHaveCount(SECTION_TITLES.length);
  await expect(page.getByRole('banner').getByText('STAGING')).toBeVisible();
  await expect(page).toHaveTitle('Rep Royale Admin');
});

test('never scrolls sideways', async ({ page }) => {
  await open(page);
  const { scroll, inner } = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, inner: window.innerWidth }));
  expect(scroll).toBeLessThanOrEqual(inner);
});

test('every control is at least 44px tall', async ({ page }) => {
  await open(page);
  const heights = await page.getByRole('radio').evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height));
  expect(heights).toHaveLength(3);
  for (const h of heights) expect(h).toBeGreaterThanOrEqual(44);
});

test('the top bar stays pinned while the page scrolls', async ({ page }) => {
  await open(page);
  await page.evaluate(() => { window.scrollTo(0, document.documentElement.scrollHeight); });
  const bar = await page.getByRole('banner').boundingBox();
  expect(bar?.y).toBe(0);
});

test('cards stack on a phone and sit in columns on a wide screen', async ({ page }) => {
  await open(page);
  const boxes = await cardBoxes(page);
  const columns = new Set(boxes.map((b) => b.x)).size;
  const viewport = page.viewportSize()?.width ?? 0;
  if (viewport < 720) {
    expect(columns).toBe(1);
    expect(new Set(boxes.map((b) => b.w)).size).toBe(1);
    expect(boxes[0]?.w).toBe(viewport - 32);
  } else {
    expect(columns).toBe(3);
  }
});

test('the range control moves on tap', async ({ page }) => {
  await open(page);
  await page.getByRole('radio', { name: '7 days' }).click();
  await expect(page.getByRole('radio', { name: '7 days' })).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByRole('radio', { name: '30 days' })).toHaveAttribute('aria-checked', 'false');
});

test('screenshot', async ({ page }, info) => {
  await open(page);
  await page.screenshot({ path: `${SCREENSHOT_DIR}/admin-${info.project.name}.png`, fullPage: true });
});
