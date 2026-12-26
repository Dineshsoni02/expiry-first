import type { Browser, Page } from '@playwright/test';
import { addToBill, expect, expiresIn, test } from './shop.ts';

const PARACETAMOL = 'Paracetamol 500 mg';

async function openCounter(browser: Browser, packs: number): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto('/billing');
  await addToBill(page, PARACETAMOL, packs);
  return page;
}

test('two counters want the last packs: one gets them, the other is told', async ({ browser, shop }) => {
  await shop.receive({ quantity: '2' });
  const left = await openCounter(browser, 2);
  const right = await openCounter(browser, 2);

  await Promise.all([left.keyboard.press('Control+Enter'), right.keyboard.press('Control+Enter')]);

  const outcomeOf = async (page: Page) => {
    const saved = page.getByRole('heading', { name: /is saved$/ });
    const refused = page.getByText('No pack of this medicine can be sold any more.');
    await expect(saved.or(refused)).toBeVisible();
    return (await saved.isVisible()) ? 'saved' : 'refused';
  };
  expect([await outcomeOf(left), await outcomeOf(right)].sort()).toEqual(['refused', 'saved']);
  expect(await shop.store.bills.countDocuments()).toBe(1);
  expect(await shop.stockOf('P1')).toBe(0);
});

test('when another counter took the batch, the staff see which one to take instead', async ({
  browser,
  shop,
}) => {
  await shop.receive(
    { batchNumber: 'EARLY', expiry: expiresIn(1), quantity: '2' },
    { batchNumber: 'LATE', expiry: expiresIn(9), quantity: '5' },
  );
  const slow = await openCounter(browser, 2);
  const fast = await openCounter(browser, 2);
  await fast.keyboard.press('Control+Enter');
  await expect(fast.getByRole('heading', { name: /is saved$/ })).toBeVisible();

  await expect(slow.getByRole('main')).toContainText(/Take 2 from.*EARLY/);
  await slow.getByRole('button', { name: 'Save bill' }).click();
  await expect(slow.getByText('Take the batches that are shown now.')).toBeVisible();
  await expect(slow.getByRole('main')).toContainText(/Take 2 from.*LATE/);
  await expect(slow.getByRole('textbox', { name: `Packs of ${PARACETAMOL}` })).toBeFocused();
  expect(await shop.stockOf('LATE')).toBe(5);

  await slow.keyboard.press('Control+Enter');
  await expect(slow.getByRole('heading', { name: /is saved$/ })).toBeVisible();
  expect([await shop.stockOf('EARLY'), await shop.stockOf('LATE')]).toEqual([0, 3]);
});

test('when another counter corrected the batch, the dialog says so and goes on with the new count', async ({
  browser,
  shop,
}) => {
  await shop.receive({ batchNumber: 'OLD', expiry: expiresIn(-4), quantity: '5' });
  const startWritingOff = async () => {
    const page = await (await browser.newContext()).newPage();
    await page.goto('/returns');
    await page.getByRole('button', { name: 'Write off batch OLD' }).click();
    return page.getByRole('dialog', { name: 'Write off this batch' });
  };
  const slow = await startWritingOff();
  const fast = await startWritingOff();
  await fast.getByLabel('Packs there now').fill('3');
  await fast.getByRole('button', { name: 'Save' }).click();
  await expect(fast).toBeHidden();

  await slow.getByRole('button', { name: 'Save' }).click();
  await expect(slow.getByRole('alert')).toContainText('now has 3 in stock instead of 5');
  await expect(slow.getByText('3 on record')).toBeVisible();
  await slow.getByRole('button', { name: 'Save' }).click();
  await expect(slow).toBeHidden();
  expect(await shop.stockOf('OLD')).toBe(0);
});
