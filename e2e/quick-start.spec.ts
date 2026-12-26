import { addToBill, expect, test } from './shop.ts';

/** The README tells people to start with "npm run dev", where another server passes the requests on. */
test('the development server passes a bill on to the API', async ({ page, shop }) => {
  await shop.receive({ quantity: '4' });
  await page.goto('/billing');
  await addToBill(page, 'Paracetamol 500 mg', 1);
  await page.keyboard.press('Control+Enter');
  await expect(page.getByRole('heading', { name: /is saved$/ })).toBeVisible();
  expect(await shop.stockOf('P1')).toBe(3);
});
