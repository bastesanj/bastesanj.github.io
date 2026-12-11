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
  for (const logo of ['mci.png', 'irancell.svg', 'rightel.svg', 'shatel.svg', 'aptel.png', 'samantel.png']) {
    expect((await request.get(`/operators/${logo}`)).ok()).toBe(true);
  }
  expect(errors).toEqual([]);
});

test('catalog filters, comparison and missing source state', async ({ page }) => {
  await page.goto('/packages/');
  await page.getByRole('combobox', { name: 'اپراتور', exact: true }).selectOption('irancell');
  await page.getByLabel('جست‌وجو').fill('۵۰');
  await expect(page.locator('tbody tr:visible').first()).toBeVisible();
  expect(await page.locator('tbody tr:visible:not([data-operator=irancell])').count()).toBe(0);
  await page.getByLabel('جست‌وجو').fill('عبارت ناموجود بسته‌سنج');
  await expect(page.getByText('بسته‌ای با این فیلترها پیدا نشد.')).toBeVisible();
  await page.goto('/compare/');
  await page.getByRole('combobox', { name: 'بسته اول' }).selectOption({ index: 1 });
  await page.getByRole('combobox', { name: 'بسته دوم' }).selectOption({ index: 2 });
  await expect(page.getByRole('rowheader', { name: 'قیمت نهایی' })).toBeVisible();
  await page.goto('/operator/rightel/');
  await expect(page.getByRole('heading', { name: 'قیمت بسته اینترنت رایتل' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'صفحه رسمی بسته‌ها' })).toHaveAttribute('href', /rightel\.ir/);
  await expect(page.getByRole('heading', { name: 'قبل از خرید، پیشنهادهای اختصاصی خطت را ببین' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'استفاده از کد' })).toHaveAttribute('href', /rightel\.ir/);
});

test('quiz restores state, plans purchases, warns, exports and shares results', async ({ page, context }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/quiz/');
  await page.getByRole('radio', { name: 'همراه اول', exact: true }).check();
  await next(page);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'سیم‌کارتت از چه نوعی است؟' })).toBeVisible();
  await page.getByRole('button', { name: 'قبلی' }).click();
  await expect(page.getByRole('radio', { name: 'همراه اول', exact: true })).toBeChecked();
  await next(page);
  await page.getByRole('radio', { name: 'اعتباری', exact: true }).check();
  await next(page);
  await page.getByRole('radio', { name: /^حدود ۲۰ گیگ/ }).check();
  await next(page);
  await page.getByRole('radio', { name: 'یک ماه', exact: true }).check();
  await next(page);
  await page.getByRole('radio', { name: /^تقریباً هیچ/ }).check();
  await next(page);
  await expect(page.getByRole('radio', { name: /^پیشنهاد متعادل بسته‌سنج/ })).toBeChecked();
  await page.getByRole('button', { name: 'دیدن برنامه خرید' }).click();
  await expect(page.getByRole('heading', { name: 'برنامه خرید تو' })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('heading', { name: 'چه بخری و کی' })).toBeVisible();
  await expect(page.getByRole('heading', { name: /^قدم صفر/ })).toBeVisible();
  await expect(page.getByRole('link', { name: 'دیدن پیشنهادهای خطم' }).first()).toHaveAttribute('href', /mci\.ir/);
  await expect(page.getByRole('link', { name: /خرید از سایت همراه اول/ }).first()).toBeVisible();
  await expect(page.getByRole('heading', { name: 'این بسته‌ها را برای مصرفت نخر' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'یا هر بار همان یک بسته را بخر' })).toBeVisible();
  const calendar = page.waitForEvent('download');
  await page.getByRole('button', { name: 'یادآوری تقویم' }).click();
  expect((await calendar).suggestedFilename()).toBe('bastesanj-plan.ics');
  const image = page.waitForEvent('download');
  await page.getByRole('button', { name: 'کارت تصویری' }).click();
  expect((await image).suggestedFilename()).toBe('bastesanj-result.png');
  await page.getByRole('button', { name: 'کپی پیوند' }).click();
  await expect(page.getByText('پیوند نتیجه کپی شد.')).toBeVisible();
  const url = await page.evaluate(() => navigator.clipboard.readText());
  expect(url).toContain('/quiz/#result=');
  await page.goto(url);
  await expect(page.getByRole('heading', { name: 'برنامه خریدی که برایت فرستاده‌اند' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('quiz compares every operator, including Shatel, Aptel and Samantel', async ({ page }) => {
  await page.goto('/quiz/');
  await page.getByRole('radio', { name: /^فرقی نمی‌کند/ }).check();
  await next(page);
  await page.getByRole('radio', { name: 'اعتباری', exact: true }).check();
  await next(page);
  await page.getByRole('radio', { name: /^حدود ۱۰ گیگ/ }).check();
  await next(page);
  await page.getByRole('radio', { name: 'سه ماه', exact: true }).check();
  await next(page);
  await page.getByRole('radio', { name: /^یک‌چهارم/ }).check();
  await next(page);
  await page.getByRole('button', { name: 'دیدن برنامه خرید' }).click();
  const table = page.getByRole('region', { name: 'مقایسه اپراتورها', exact: true });
  await expect(table).toBeVisible({ timeout: 30_000 });
  for (const name of ['همراه اول', 'ایرانسل', 'رایتل', 'شاتل موبایل', 'آپتل', 'سامانتل']) await expect(table.getByText(name)).toBeVisible();
  await table.getByRole('row', { name: /شاتل موبایل/ }).getByRole('button').click();
  await expect(page.getByRole('heading', { name: /برای شاتل موبایل$/ })).toBeVisible();
});

test('usage estimate passes a volume and budget finds a real plan', async ({ page }) => {
  await page.goto('/tools/');
  await page.getByLabel(/تماشای ویدئو/).fill('60');
  await expect(page.getByText('۳۳ گیگابایت در ۳۰ روز')).toBeVisible();
  await expect(page.getByRole('link', { name: 'ادامه با این مصرف' })).toHaveAttribute('href', '/quiz/?gb=33');
  await page.getByLabel('بودجه ماهانه (تومان)').fill('۲۵۰۰۰۰');
  await page.getByRole('button', { name: 'چقدر اینترنت می‌شود خرید؟' }).click();
  await expect(page.getByText(/^حدود .* گیگ در ماه$/).first()).toBeVisible({ timeout: 30_000 });
});

test('installs as a web app and keeps visited pages working offline', async ({ page, context, request, isMobile }) => {
  const manifest = await (await request.get('/manifest.webmanifest')).json();
  expect(manifest).toMatchObject({ short_name: 'بسته‌سنج', start_url: '/', display: 'standalone' });
  for (const icon of manifest.icons) expect((await request.get(icon.src)).ok()).toBe(true);
  expect((await request.get('/sw.js')).ok()).toBe(true);

  await page.goto('/install/');
  await expect(page.getByRole('heading', { name: 'نصب بسته‌سنج روی گوشی' })).toBeVisible();
  // Phones get the header button and their own steps opened; desktop browsers show the button only once they offer to install.
  await expect(page.getByRole('link', { name: 'نصب اپ بسته‌سنج' })).toBeVisible({ visible: isMobile });
  await expect(page.locator(isMobile ? '#install-android' : '#install-desktop')).toHaveAttribute('open', '');

  await page.goto('/quiz/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect.poll(() => page.evaluate(async () => {
    const requests = await Promise.all((await caches.keys()).map(async name => (await caches.open(name)).keys()));
    const paths = requests.flat().map(item => new URL(item.url).pathname);
    return paths.includes('/quiz/') && paths.some(path => path.includes('/worker-'));
  }), { timeout: 15_000 }).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'چه بسته‌ای به‌صرفه‌تره؟' })).toBeVisible();
  await page.goto('/history/');
  await expect(page.getByRole('heading', { name: 'به اینترنت وصل نیستی' })).toBeVisible();
  await context.setOffline(false);
});

test('footer stays at the bottom of the screen on a short page', async ({ page }) => {
  await page.setViewportSize({ width: page.viewportSize()!.width, height: 2000 });
  await page.goto('/report/');
  const footer = await page.locator('body > footer').boundingBox();
  expect(Math.round(footer!.y + footer!.height)).toBe(2000);
});
