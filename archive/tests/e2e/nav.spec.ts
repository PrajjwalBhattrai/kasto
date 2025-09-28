import { test, expect } from '@playwright/test';

// Archived: tests/e2e/nav.spec.ts
test.describe('Navigation smoke', () => {
  test('visit base and navigate to shop, contact, login', async ({ page, baseURL }) => {
    await page.goto(baseURL || '/');
  // Homepage should have brand title
  await expect(page.getByRole('heading', { name: /KASTO?KOOL/i })).toBeVisible();

  // Navigate to Shop via header link
  await page.click('a[href="/shop"], a:has-text("Shop")');
  await expect(page).toHaveURL(/.*\/shop/);
  // Shop page has a heading 'Shop Collection' or similar
  await expect(page.getByRole('heading', { name: /Shop/i })).toBeVisible();

  // Navigate to Contact
  await page.click('a[href="/contact"], a:has-text("Contact"), a:has-text("Get in Touch")');
  await expect(page).toHaveURL(/.*\/contact/);
  await expect(page.getByRole('heading', { name: /GET IN|Contact/i })).toBeVisible();

  // Navigate to Login (use direct goto to avoid header/menu flakiness)
  await page.goto((baseURL || '') + '/login');
  await expect(page).toHaveURL(/.*\/login/);
  // Check for the email input (more reliable than button label)
  await expect(page.locator('input[type="email"]')).toBeVisible();
  });
});
