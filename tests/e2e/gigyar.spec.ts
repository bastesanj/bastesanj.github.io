import { expect, test, type Page } from '@playwright/test';

async function next(page: Page) {
  await page.getByRole('button', { name: 'ادامه', exact: true }).click();
}

test('static RTL pages, price chart and API remain consistent', async ({ page, request }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.getByRole('heading', { name: 'نبض قیمت اینترنت' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    await page.evaluate(() => window.innerWidth),
  );
  await page.getByRole('button', { name: 'تغییر حالت روشن و تاریک' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

  const catalog = await request.get('/api/v1/packages.json');
  const data = await catalog.json();
  expect(catalog.ok()).toBe(true);
  expect(data.version).toBe(1);
  expect(data.packages.some((item: { operator: string }) => item.operator === 'irancell')).toBe(true);
  expect((await request.get('/sitemap-index.xml')).ok()).toBe(true);
  expect((await request.get('/robots.txt')).ok()).toBe(true);
  expect((await request.get('/social.png')).ok()).toBe(true);
  expect(errors).toEqual([]);
});

test('catalog filters, comparison and missing source state', async ({ page }) => {
  await page.goto('/packages/');
  await page.getByRole('combobox', { name: 'اپراتور', exact: true }).selectOption('irancell');
  await page.getByLabel('جست‌وجو').fill('۵۰');
  await expect(page.locator('tbody tr:visible').first()).toBeVisible();
  expect(await page.locator('tbody tr:visible:not([data-operator=irancell])').count()).toBe(0);
  await page.getByLabel('جست‌وجو').fill('عبارت ناموجود گیگ‌یار');
  await expect(page.getByText('بسته‌ای با این فیلترها پیدا نشد.')).toBeVisible();
  await page.goto('/compare/');
  await page.getByRole('combobox', { name: 'بسته اول' }).selectOption({ index: 1 });
  await page.getByRole('combobox', { name: 'بسته دوم' }).selectOption({ index: 2 });
  await expect(page.getByRole('rowheader', { name: 'قیمت نهایی' })).toBeVisible();
  await page.goto('/operator/rightel/');
  await expect(page.getByRole('heading', { name: 'قیمت بسته اینترنت رایتل' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'صفحه رسمی بسته‌ها' })).toHaveAttribute('href', /rightel\.ir/);
});

test('quiz restores state, runs optimizer, exports and shares results', async ({ page, context }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/quiz/');
  await page.getByRole('radio', { name: 'همراه اول', exact: true }).check();
  await next(page);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'سیم‌کارتت دائمیه یا اعتباری؟' })).toBeVisible();
  await page.getByRole('button', { name: 'قبلی' }).click();
  await expect(page.getByRole('radio', { name: 'همراه اول', exact: true })).toBeChecked();
  await next(page);
  await page.getByRole('radio', { name: 'اعتباری', exact: true }).check();
  await next(page);
  await page.getByRole('radio', { name: '۵ تا ۱۵ گیگ' }).check();
  await next(page);
  await page.getByRole('radio', { name: 'ماهانه', exact: true }).check();
  await next(page);
  await page.getByRole('radio', { name: 'تمام ساعات شبانه‌روز' }).check();
  await next(page);
  await page.getByRole('radio', { name: 'کمترین هزینه ممکن' }).check();
  await page.getByRole('button', { name: 'دیدن برنامه‌های خرید' }).click();
  await expect(page.getByRole('heading', { name: 'زمان‌بندی خرید و تمدید' })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('link', { name: 'خرید از همراه اول' }).first()).toBeVisible();
  const calendar = page.waitForEvent('download');
  await page.getByRole('button', { name: 'یادآوری تقویم' }).click();
  expect((await calendar).suggestedFilename()).toBe('gigyar-plan.ics');
  const image = page.waitForEvent('download');
  await page.getByRole('button', { name: 'کارت تصویری' }).click();
  expect((await image).suggestedFilename()).toBe('gigyar-result.png');
  await page.getByRole('button', { name: 'کپی پیوند' }).click();
  await expect(page.getByText('پیوند نتیجه کپی شد.')).toBeVisible();
  const url = await page.evaluate(() => navigator.clipboard.readText());
  expect(url).toContain('/quiz/#result=');
  await page.goto(url);
  await expect(page.getByRole('heading', { name: 'خلاصه برنامه خرید به اشتراک گذاشته‌شده' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('usage estimate passes a volume and budget finds a real plan', async ({ page }) => {
  await page.goto('/tools/');
  await page.getByLabel(/تماشای ویدئو/).fill('60');
  await expect(page.getByText('۳۳ گیگابایت در ۳۰ روز')).toBeVisible();
  await expect(page.getByRole('link', { name: 'ادامه با این مصرف' })).toHaveAttribute('href', '/quiz/?gb=33');
  await page.getByLabel('بودجه به تومان').fill('۲۵۰۰۰۰');
  await page.getByRole('button', { name: 'محاسبه قدرت خرید' }).click();
  await expect(page.getByText(/به هزینه .* پیدا شد/)).toBeVisible({ timeout: 30_000 });
});
