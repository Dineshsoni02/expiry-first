import { addToBill, expect, expiresIn, test } from './shop.ts';

test('from a delivery over a split bill and its cancellation to a return', async ({ page, shop }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'There is no stock yet' })).toBeVisible();
  await page.getByRole('link', { name: 'Receive stock' }).click();

  // The file has a month that does not exist and a supplier that nobody has entered yet.
  await page.getByLabel('CSV file with a delivery').setInputFiles({
    name: 'delivery.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(
      [
        'Medicine,Batch,Expiry,Quantity,Purchase price,MRP,Supplier',
        `Paracetamol 500 mg,EARLY,${expiresIn(1)},2,18.40,25.00,Example Agency`,
        `Paracetamol 500 mg,LATE,${expiresIn(9)},10,19.00,26.00,Example Agency`,
        'Zinc 20 mg,Z1,13/2030,6,28.40,46.50,Example Agency',
      ].join('\n'),
    ),
  });
  await expect(page.getByText('3 rows have to be corrected first. Nothing is saved yet.')).toBeVisible();

  await page.getByRole('button', { name: 'Add Example Agency' }).click();
  const dialog = page.getByRole('dialog', { name: 'Add a supplier' });
  await expect(dialog.getByLabel('Name')).toHaveValue('Example Agency');
  await dialog.getByLabel('Takes stock back from', { exact: true }).fill('90');
  await dialog.getByLabel('until', { exact: true }).fill('60');
  await expect(dialog.getByText(/^A batch with expiry .* goes back from/)).toBeVisible();
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();

  await expect(page.getByText('1 row has to be corrected first. Nothing is saved yet.')).toBeVisible();
  await page.getByRole('button', { name: 'Edit row 3' }).click();
  await page.getByRole('textbox', { name: 'Expiry' }).fill(expiresIn(-1));
  await page.getByRole('button', { name: 'Correct the row' }).click();
  await expect(page.getByText('Expired. It will not be sold, only listed for return.')).toBeVisible();
  expect(await shop.stockOf('EARLY')).toBeUndefined();
  await page.getByRole('button', { name: 'Save 3 batches' }).click();
  await expect(page.getByText('3 batches with 18 packs worth ₹397.20 are in stock.')).toBeVisible();

  // The first expiry goes first, and the rest comes from the next batch.
  await page.getByRole('link', { name: 'Billing' }).click();
  await addToBill(page, 'Paracetamol 500 mg', 5);
  const line = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: 'Paracetamol' }) });
  await expect(line.getByRole('listitem')).toHaveText([/^Take 2 from.*EARLY/, /^Take 3 from.*LATE/]);
  await expect(page.getByRole('complementary', { name: 'Total' })).toContainText('₹128.00');
  await page.keyboard.press('Control+Enter');
  await expect(page.getByRole('heading', { name: /^Bill \d+ is saved$/ })).toBeVisible();
  expect(await shop.stockOf('EARLY')).toBe(0);
  expect(await shop.stockOf('LATE')).toBe(7);

  // An expired medicine is found, but it cannot be sold.
  await page.getByRole('combobox', { name: 'Medicine' }).fill('zinc');
  await expect(page.getByRole('option')).toContainText('Not in stock');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Zinc 20 mg' })).toBeHidden();

  await page.getByRole('link', { name: 'Open the bill' }).click();
  await page.getByRole('button', { name: 'Cancel this bill' }).click();
  await page.getByRole('button', { name: 'Cancel the bill' }).click();
  await expect(page.getByText('The packs went back into their batches.')).toBeVisible();
  await page.getByRole('link', { name: 'Paracetamol 500 mg' }).first().click();
  await expect(page.getByRole('cell', { name: 'Bill cancelled' })).toBeVisible();
  await expect(page.getByText('2 packs')).toBeVisible();

  // The expired batch and the one that expires next month are inside the window of 90 days before to 60 after.
  await page.getByRole('link', { name: 'Returns' }).click();
  await page.getByLabel('Zinc 20 mg').check();
  await page.getByRole('button', { name: 'Mark as returned' }).click();
  await expect(
    page.getByText('1 batch with 6 packs worth ₹170.40 went back to Example Agency.'),
  ).toBeVisible();
  await expect(page.getByLabel('Zinc 20 mg')).toBeHidden();
  await expect(page.getByLabel('Paracetamol 500 mg')).toBeVisible();

  await page.getByRole('link', { name: 'Today' }).click();
  const figures = page.getByRole('main').getByRole('listitem');
  await expect(figures.filter({ hasText: 'can go back to suppliers now' })).toContainText('₹37');
  await expect(figures.filter({ hasText: 'has expired on the shelf' })).toContainText('₹0');
  await expect(figures.filter({ hasText: 'of stock in the shop' })).toContainText('₹227');
});
