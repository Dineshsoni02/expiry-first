import type { Route } from '@playwright/test';
import { addToBill, expect, test } from './shop.ts';

const PARACETAMOL = 'Paracetamol 500 mg';

test.beforeEach(async ({ page, shop }) => {
  await shop.receive({ quantity: '10' });
  await page.goto('/billing');
  await addToBill(page, PARACETAMOL, 3);
});

test('a double click saves one bill', async ({ page, shop }) => {
  // Slow enough for the second click to come while the first is on its way.
  await page.route('**/api/bills', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 400));
    await route.continue();
  });

  await page.getByRole('button', { name: 'Save bill' }).dblclick();

  await expect(page.getByRole('heading', { name: /is saved$/ })).toBeVisible();
  expect(await shop.store.bills.countDocuments()).toBe(1);
  expect(await shop.stockOf('P1')).toBe(7);
});

const LOST: Record<string, (route: Route) => Promise<unknown>> = {
  'the answer': async (route) => {
    await route.fetch();
    await route.abort('connectionreset');
  },
  'the request': (route) => route.abort('connectionrefused'),
};

for (const [lost, lose] of Object.entries(LOST)) {
  test(`when ${lost} is lost, asking again saves the bill once, even after a reload`, async ({
    page,
    shop,
  }) => {
    await page.route('**/api/bills', lose, { times: 1 });
    await page.getByRole('button', { name: 'Save bill' }).click();
    await expect(page.getByRole('heading', { name: 'No answer from the server' })).toBeVisible();

    await page.reload();
    // The bill stays as it was sent until the server has said what became of it.
    await expect(page.getByRole('textbox', { name: `Packs of ${PARACETAMOL}` })).toBeDisabled();
    await expect(page.getByRole('main')).toContainText('Take 3 from');
    await expect(page.getByRole('button', { name: 'Save bill' })).toBeDisabled();
    await page.getByRole('button', { name: 'Ask again' }).click();

    await expect(page.getByRole('heading', { name: /is saved$/ })).toBeVisible();
    expect(await shop.store.bills.countDocuments()).toBe(1);
    expect(await shop.stockOf('P1')).toBe(7);
  });
}

test('over plain http in the shop network it saves as well', async ({ page, shop }) => {
  await page.goto('http://shop.local:4100/billing');
  // Browsers leave out some functions on such addresses, among them crypto.randomUUID().
  expect(await page.evaluate(() => window.isSecureContext)).toBe(false);
  await addToBill(page, PARACETAMOL, 1);
  await page.keyboard.press('Control+Enter');
  await expect(page.getByRole('heading', { name: /is saved$/ })).toBeVisible();
  expect(await shop.stockOf('P1')).toBe(9);
});
