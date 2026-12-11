// Renders public/social.png, the preview shown when a page is shared on Telegram, X or WhatsApp
// and in search results. Run it again after changing the wording: node scripts/social-image.mjs
import { readFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';
import sharp from 'sharp';

const font = file => readFile(`node_modules/@fontsource-variable/vazirmatn/files/${file}`).then(data => data.toString('base64'));
const [arabic, latin, icon] = await Promise.all([
  font('vazirmatn-arabic-wght-normal.woff2'), font('vazirmatn-latin-wght-normal.woff2'), readFile('public/icon.svg', 'utf8'),
]);
const operators = ['همراه اول', 'ایرانسل', 'رایتل', 'شاتل موبایل', 'آپتل', 'سامانتل'];

const html = `<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><style>
@font-face { font-family: Vazirmatn; font-weight: 100 900; src: url(data:font/woff2;base64,${arabic}) format('woff2');
  unicode-range: U+0600-06FF, U+0750-077F, U+200C-200E, U+2010-2011, U+204F, U+FB50-FDFF, U+FE70-FEFF; }
@font-face { font-family: Vazirmatn; font-weight: 100 900; src: url(data:font/woff2;base64,${latin}) format('woff2');
  unicode-range: U+0000-00FF, U+2000-206F; }
* { margin: 0; box-sizing: border-box; }
body { width: 1200px; height: 630px; display: flex; align-items: center; gap: 70px; padding: 0 90px 0 80px;
  font-family: Vazirmatn; color: #f2fff7; background: radial-gradient(70% 90% at 100% 0%, #1c4a3a, #12352a 70%); }
.text { flex: 1; }
.brand { font-size: 34px; font-weight: 800; color: #a7e8c5; }
.brand span { font-weight: 600; opacity: .8; }
h1 { margin-block: 14px 22px; font-size: 92px; font-weight: 900; line-height: 1.22; }
p { font-size: 31px; font-weight: 600; color: #cdeedb; }
ul { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 26px; padding: 0; list-style: none; }
li { padding: 4px 16px; border-radius: 99px; background: rgb(255 255 255 / 9%); color: #e4f8ec; font-size: 24px; font-weight: 650; }
.icon { width: 250px; height: 250px; flex: none; filter: drop-shadow(0 24px 40px rgb(0 0 0 / 35%)); }
</style></head><body>
<div class="text">
  <div class="brand">بسته‌سنج · <span>BasteSanj</span></div>
  <h1>بسته اینترنت<br>ارزان‌تر بخر</h1>
  <p>قیمت روز همه اپراتورها و برنامه خرید برای مصرف تو</p>
  <ul>${operators.map(name => `<li>${name}</li>`).join('')}</ul>
</div>
<div class="icon">${icon.replace('<svg ', '<svg width="250" height="250" ')}</div>
</body></html>`;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.setContent(html);
await page.evaluate(() => document.fonts.ready);
const png = await page.screenshot({ type: 'png' });
await browser.close();
await sharp(png).png({ palette: true, quality: 95, compressionLevel: 9 }).toFile('public/social.png');
console.log('public/social.png');
