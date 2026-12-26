import { expect, test } from './shop.ts';

test('dialogs and new pages keep the place of the keyboard', async ({ page, shop }) => {
  await shop.receive({ medicine: 'Zinc 20 mg', batchNumber: 'Z1' });
  await page.goto('/suppliers');

  const add = page.getByRole('button', { name: 'Add a supplier' });
  await add.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByLabel('Name')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(add).toBeFocused();

  // The link that was followed is gone, so Tab has to go on from the new page and not from the top.
  await page.goto('/stock');
  await page.getByRole('link', { name: 'Zinc 20 mg' }).press('Enter');
  await expect(page.getByRole('heading', { level: 1, name: 'Zinc 20 mg' })).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Correct this batch' })).toBeFocused();
});

test('a new page starts at the top, or at the section that the link names', async ({ page, shop }) => {
  await shop.loadSample();
  await page.setViewportSize({ width: 1280, height: 500 });
  await page.goto('/stock');
  await page.getByRole('main').getByRole('link').last().click();
  await expect(page.getByRole('heading', { level: 1 })).toBeInViewport();

  // The second time the page is shown at once, from what was loaded before.
  for (const time of ['first', 'second']) {
    await page.getByRole('link', { name: 'Today' }).click();
    await page.getByRole('link', { name: 'Write off 2 batches' }).click();
    await expect(page.getByRole('heading', { name: 'Too late to return' }), time).toBeInViewport();
  }
});
