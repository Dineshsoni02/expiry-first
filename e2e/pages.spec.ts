import { AxeBuilder } from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { addToBill, expect, expiresIn, test } from './shop.ts';

const SIZES = [
  { width: 1280, height: 800 },
  { width: 390, height: 844 },
];

/** Every page with the sample data, and how to bring it into a state worth checking. */
const PAGES: [name: string, address: string, prepare?: (page: Page) => Promise<unknown>][] = [
  ['Today', '/'],
  [
    'Billing',
    '/billing',
    async (page) => {
      await addToBill(page, 'Paracetamol 650 mg', 5);
      await page.getByRole('button', { name: /^Take other batches/ }).click();
      await page.getByRole('combobox', { name: 'Medicine' }).fill('a');
      await page.getByRole('option').first().waitFor();
    },
  ],
  ['Bills', '/bills'],
  ['Bill', '/bills', (page) => page.getByRole('main').getByRole('link').first().click()],
  ['Stock', '/stock?show=three-months'],
  [
    'Batch with the dialog to correct it',
    '/stock?show=expired',
    async (page) => {
      await page.getByRole('main').getByRole('link', { name: 'Montelukast' }).click();
      await page.getByRole('button', { name: 'Correct this batch' }).click();
    },
  ],
  [
    'Receiving',
    '/stock/receive',
    async (page) => {
      await page.getByLabel('CSV file with a delivery').setInputFiles('examples/delivery.csv');
      await page.getByText('3 rows have to be corrected first.').waitFor();
    },
  ],
  ['Returns', '/returns'],
  [
    'Suppliers with the dialog to add one',
    '/suppliers',
    (page) => page.getByRole('button', { name: 'Add a supplier' }).click(),
  ],
  ['Unknown address', '/nowhere'],
];

test('every page fits its screen and passes the axe checks, wide and narrow', async ({ page, shop }) => {
  test.slow();
  await shop.loadSample();
  const complaints: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') complaints.push(message.text());
  });
  page.on('pageerror', (error) => complaints.push(error.message));

  for (const viewport of SIZES) {
    await page.setViewportSize(viewport);
    for (const [name, address, prepare] of PAGES) {
      await test.step(`${name} at ${viewport.width} pixels`, async () => {
        await page.goto(address);
        await page.evaluate(() => {
          sessionStorage.clear();
        });
        await page.reload();
        await page.getByRole('heading', { level: 1 }).waitFor();
        await prepare?.(page);
        await page.waitForLoadState('networkidle');

        const { violations } = await new AxeBuilder({ page }).analyze();
        const found = violations.map(({ id, nodes }) => `${id}: ${nodes.map((node) => node.html).join(' ')}`);
        expect.soft(found, name).toEqual([]);
        const tooWide = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        expect.soft(tooWide, `${name} scrolls sideways`).toBe(0);
      });
    }
  }
  expect(complaints).toEqual([]);
});

test('a page that cannot be loaded says why and can be tried again', async ({ page, shop }) => {
  await shop.receive({ expiry: expiresIn(0) });
  const error = { code: 'no_database', message: 'The database cannot be reached.' };
  await page.route('**/api/overview', (route) => route.fulfill({ status: 503, json: { error } }));
  await page.goto('/');
  await expect(page.getByRole('alert')).toContainText(error.message);

  await page.unroute('**/api/overview');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByText('Sell 1 batch first')).toBeVisible();
});
