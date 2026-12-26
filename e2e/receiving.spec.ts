import { expect, expiresIn, test } from './shop.ts';

test('a batch typed into the form, with a supplier that is added on the way', async ({ page, shop }) => {
  await page.goto('/stock/receive');
  const form = page.getByRole('form', { name: 'Add a batch' });
  await form.getByLabel('Medicine').fill('Zinc 20 mg');
  await form.getByRole('button', { name: 'Add a supplier' }).click();
  const dialog = page.getByRole('dialog', { name: 'Add a supplier' });
  await dialog.getByLabel('Name').fill('Example Agency');
  await dialog.getByLabel('Takes stock back from', { exact: true }).fill('30');
  await dialog.getByLabel('until', { exact: true }).fill('0');
  await page.keyboard.press('Enter');

  await expect(form.getByLabel('Supplier')).toHaveValue('Example Agency');
  // Saving the supplier must not submit the half-filled form behind the dialog.
  await expect(form.getByText('Write the batch number from the pack.')).toBeHidden();

  await form.getByLabel('Batch number').fill('Z1');
  await form.getByLabel('Expiry').fill(expiresIn(7));
  await form.getByLabel('Packs').fill('6');
  await form.getByLabel('Purchase price').fill('46.50');
  await form.getByLabel('MRP').fill('28.40');
  await page.keyboard.press('Enter');
  await expect(form.getByText('Are the two prices swapped?')).toBeVisible();
  await form.getByLabel('Purchase price').fill('28.40');
  await form.getByLabel('MRP').fill('46.50');
  await page.keyboard.press('Enter');

  await expect(page.getByText('Worth ₹170.40. Nothing is saved yet.')).toBeVisible();
  await expect(form.getByLabel('Medicine')).toBeFocused();
  await expect(form.getByLabel('Supplier')).toHaveValue('Example Agency');

  // A row that is being corrected keeps the delivery from being saved with the old values.
  await page.getByRole('button', { name: 'Edit row 1' }).click();
  await expect(page.getByRole('button', { name: 'Save 1 batch' })).toBeDisabled();
  await page.getByRole('form', { name: 'Correct row 1' }).getByLabel('Packs').fill('7');
  await page.getByRole('button', { name: 'Correct the row' }).click();
  await page.getByRole('button', { name: 'Save 1 batch' }).click();
  await expect(page.getByRole('heading', { name: 'The delivery is saved' })).toBeVisible();
  expect(await shop.stockOf('Z1')).toBe(7);
});
