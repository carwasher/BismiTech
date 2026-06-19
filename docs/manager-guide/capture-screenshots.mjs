import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';

const outDir = path.resolve('docs/manager-guide/images');
await mkdir(outDir, { recursive: true });

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 950 }, deviceScaleFactor: 1 });

async function shot(name, url, options = {}) {
  await page.goto(url, { waitUntil: 'networkidle', timeout: 45000 });
  if (options.after) {
    await options.after();
  }
  await page.screenshot({ path: path.join(outDir, name), fullPage: options.fullPage ?? false });
}

await shot('01-storefront-home.png', 'http://127.0.0.1:5174/');

await shot('02-storefront-menu.png', 'http://127.0.0.1:5174/#menu', {
  after: async () => {
    await page.waitForTimeout(1000);
  },
});

await shot('03-storefront-cart.png', 'http://127.0.0.1:5174/', {
  after: async () => {
    const addButton = page.locator('button', { hasText: 'В корзину' }).first();
    if (await addButton.count()) {
      await addButton.click();
      await page.waitForTimeout(300);
    }
    const cartButton = page.locator('button', { hasText: 'Корзина' }).first();
    if (await cartButton.count()) {
      await cartButton.click();
      await page.waitForTimeout(600);
    }
  },
});

await shot('04-admin-login.png', 'http://localhost:3000/admin/');

await page.goto('http://localhost:3000/admin/', { waitUntil: 'networkidle', timeout: 45000 });
await page.locator('input[name="username"], input[formcontrolname="username"], input[type="text"]').first().fill('superadmin');
await page.locator('input[name="password"], input[formcontrolname="password"], input[type="password"]').first().fill('superadmin');
await page.locator('button[type="submit"], button').filter({ hasText: /login|войти|sign in/i }).first().click();
await page.waitForLoadState('networkidle', { timeout: 45000 });
await page.waitForTimeout(1500);
await page.screenshot({ path: path.join(outDir, '05-admin-dashboard.png'), fullPage: false });

await page.goto('http://localhost:3000/admin/orders', { waitUntil: 'networkidle', timeout: 45000 });
await page.waitForTimeout(1500);
await page.screenshot({ path: path.join(outDir, '06-admin-orders.png'), fullPage: false });

const orderLinks = page.locator('a[href*="/orders/"], table a, vdr-data-table a');
const orderLinkCount = await orderLinks.count();
const orderLink = orderLinkCount > 1 ? orderLinks.nth(1) : orderLinks.first();
if (orderLinkCount) {
  await orderLink.click();
  await page.waitForLoadState('networkidle', { timeout: 45000 });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(outDir, '07-admin-order-detail.png'), fullPage: false });
}

await page.goto('http://localhost:3000/dashboard/catering-operations', { waitUntil: 'networkidle', timeout: 45000 });
await page.waitForTimeout(1500);
await page.screenshot({ path: path.join(outDir, '08-catering-operations.png'), fullPage: false });

await page.goto('http://localhost:3000/mailbox', { waitUntil: 'networkidle', timeout: 45000 });
await page.waitForTimeout(1000);
await page.screenshot({ path: path.join(outDir, '09-mailbox.png'), fullPage: false });

await browser.close();
