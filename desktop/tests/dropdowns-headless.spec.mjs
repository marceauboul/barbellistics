import { test, expect } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

// Every dropdown looks and opens like the Strength Progress exercise picker (js/local-select.js).
const appUrl = pathToFileURL(resolve('desktop/ui/app.html')).href;

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    // Hyrox shows only when the library mentions it; switch it on so it is checked too.
    const preferences = { onboarding_complete: true, crossfit_tab: 'on', hyrox_tab: 'on' };
    const noop = async () => ({});
    window.barbellisticsLocal = new Proxy({
      platform: 'darwin',
      getPreferences: async () => preferences,
      savePreferences: async value => Object.assign(preferences, value),
      loadWorkouts: async () => [],
      getStandards: async () => ({ strength_standards: [], age_multipliers: [] }),
      getWindowState: async () => ({ platform: 'darwin', focused: true, fullScreen: false, dark: false, appearance: 'light' }),
      getAIStatus: async () => ({ configured: false }),
      getProviderStatus: async () => [],
      getUpdateStatus: async () => ({ phase: 'idle' }),
      onWindowState: () => {}, onCommand: () => {}, onUpdateState: () => {},
    }, { get: (target, key) => target[key] || noop });
  });
  await page.setViewportSize({ width: 1380, height: 900 });
  await page.goto(appUrl);
  await expect.poll(() => page.evaluate(() => _historyFullyLoaded)).toBe(true);
  await page.getByRole('button', { name: 'Try sample data', exact: true }).click();
});

const look = el => {
  const style = getComputedStyle(el);
  return { height: style.height, radius: style.borderRadius, font: `${style.fontSize} ${style.fontWeight}`, border: style.borderTopWidth };
};

test('every visible dropdown on every tab is drawn like the exercise picker', async ({ page }) => {
  await page.evaluate(() => switchTab('progress'));
  const combo = await page.locator('.progress-exercise-bar .combo-box input').evaluate(el => {
    const style = getComputedStyle(el);
    return { height: style.height, radius: style.borderRadius, font: `${style.fontSize} ${style.fontWeight}`, border: style.borderTopWidth };
  });
  const arrow = await page.locator('.progress-exercise-bar .combo-arrow').evaluate(el => getComputedStyle(el).backgroundImage);
  expect(arrow).toContain('data:image/svg+xml');
  const tabs = await page.$$eval('[data-desktop-nav]', els => els.filter(el => !el.hidden && !el.disabled).map(el => el.dataset.desktopNav));
  const seen = new Set();
  const problems = [];
  for (const name of tabs) {
    await page.locator(`[data-desktop-nav="${name}"]`).click();
    const selects = await page.$$eval('select', (els, lookSource) => {
      const measure = new Function(`return (${lookSource})`)();
      return els.filter(el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; })
        .map(el => ({ id: el.id || el.getAttribute('aria-label') || el.className, appearance: getComputedStyle(el).appearance,
          arrow: getComputedStyle(el).backgroundImage, ...measure(el) }));
    }, look.toString());
    for (const select of selects) {
      seen.add(select.id);
      if (select.appearance !== 'none') problems.push(`${name}/${select.id}: system appearance`);
      if (select.arrow !== arrow) problems.push(`${name}/${select.id}: different arrow`);
      for (const key of ['height', 'radius', 'font', 'border']) if (select[key] !== combo[key]) problems.push(`${name}/${select.id}: ${key} ${select[key]} ≠ ${combo[key]}`);
    }
  }
  expect(problems).toEqual([]);
  // The toolbar time filter and the chart metric are among them.
  expect([...seen]).toEqual(expect.arrayContaining(['header-period-sel', 'progress-metric']));
});

test('the time filter opens the shared list, which changes the period and closes', async ({ page }) => {
  const period = page.locator('#header-period-sel');
  await period.click();
  const list = page.getByRole('listbox', { name: 'Training period' });
  await expect(list).toBeVisible();
  await expect(period).toHaveAttribute('aria-expanded', 'true');
  await expect(list.getByRole('option', { name: 'Last 28 days' })).toHaveAttribute('aria-selected', 'true');
  await expect(list.locator('.combo-item.active')).toHaveText('Last 28 days');
  expect(await list.evaluate(el => getComputedStyle(el).getPropertyValue('-webkit-app-region'))).toBe('no-drag');
  const [box, field] = await Promise.all([list.boundingBox(), period.boundingBox()]);
  expect(Math.abs(box.y - (field.y + field.height + 4))).toBeLessThanOrEqual(1);
  expect(box.width).toBeGreaterThanOrEqual(field.width - 1);
  await list.getByRole('option', { name: 'Last 7 days' }).click();
  await expect(list).toBeHidden();
  await expect(period).toHaveValue('7');
  await expect(page.locator('#athlete-overview')).toContainText('Last 7 days');
  await expect(period).toBeFocused();
  // A second click on the field closes the list again; a click elsewhere also closes it.
  await period.click();
  await expect(list).toBeVisible();
  await period.click();
  await expect(list).toBeHidden();
  await period.click();
  await page.mouse.click(700, 600);
  await expect(list).toBeHidden();
  await expect(period).toHaveValue('7');
});

test('the keyboard opens, moves through and picks from the list', async ({ page }) => {
  await page.evaluate(() => switchTab('progress'));
  const metric = page.locator('#progress-metric');
  await metric.focus();
  await page.keyboard.press('ArrowDown');
  const list = page.getByRole('listbox', { name: 'Metric' });
  await expect(list).toBeVisible();
  await expect(list.locator('.combo-item.active')).toHaveText('Est. 1RM');
  await page.keyboard.press('ArrowDown');
  await expect(metric).toHaveAttribute('aria-activedescendant', 'ds-select-item-1');
  await page.keyboard.press('Enter');
  await expect(list).toBeHidden();
  await expect(metric).toHaveValue('weight');
  // The select's own onchange ran: the chart now plots max weight.
  await expect.poll(() => page.evaluate(() => charts.progress.options.scales.y.title.text)).toMatch(/Max Weight/);
  await page.keyboard.press(' ');
  await page.keyboard.press('t');
  await expect(list.locator('.combo-item.active')).toHaveText('Total Reps');
  await page.keyboard.press('Escape');
  await expect(list).toBeHidden();
  await expect(metric).toHaveValue('weight');
  await expect(metric).toBeFocused();
});

test('Escape closes only the list inside the workout detail, and the list sits above it', async ({ page }) => {
  await page.evaluate(() => switchTab('workouts'));
  await page.locator('#workouts-list > *').first().click();
  const detail = page.locator('#wd-overlay');
  await expect(detail).toHaveClass(/open/);
  await detail.locator('.wd-effort-summary').click();
  const focus = detail.locator('#local-effort-focus');
  const before = await focus.inputValue();
  await focus.click();
  const list = page.locator('#ds-select-list');
  await expect(list).toBeVisible();
  // Scrolling the detail keeps the list open and attached to its field.
  await page.locator('#wd-overlay').evaluate(el => { const scroller = [el, ...el.querySelectorAll('*')].find(node => node.scrollHeight > node.clientHeight + 4 && getComputedStyle(node).overflowY !== 'visible'); if (scroller) scroller.scrollTop -= 6; });
  await expect(list).toBeVisible();
  // The list follows its field on the next frame after a scroll.
  await expect.poll(async () => {
    const [fieldBox, listBox] = [await focus.boundingBox(), await list.boundingBox()];
    return Math.min(Math.abs(listBox.y - (fieldBox.y + fieldBox.height + 4)), Math.abs(listBox.y + listBox.height + 4 - fieldBox.y));
  }).toBeLessThanOrEqual(1);
  // The list is drawn above the detail: the middle of its last option is the list itself.
  await expect.poll(() => list.evaluate(el => {
    const item = el.lastElementChild.getBoundingClientRect();
    const hit = document.elementFromPoint(item.left + item.width / 2, item.top + item.height / 2);
    return hit?.closest('#ds-select-list') === el ? 'list' : `${hit?.tagName}#${hit?.id}.${hit?.className} at ${Math.round(item.top)} of ${innerHeight}`;
  })).toBe('list');
  // The detail closes on Escape; with the list open, Escape closes only the list.
  await page.keyboard.press('Escape');
  await expect(list).toBeHidden();
  await expect(detail).toHaveClass(/open/);
  await expect(focus).toHaveValue(before);
  await page.keyboard.press('Escape');
  await expect(detail).not.toHaveClass(/open/);
});
