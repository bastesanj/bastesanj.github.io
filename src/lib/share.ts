import { fa, gb, isoDay, toman } from './format';
import type { Baseline, Plan } from './planner/types';

export type Share = { v: 1; cost: number; mb: number; days: number; count: number; saved: number | null; base: number | null };

/** Savings against the obvious monthly package, when the plan is cheaper. */
export function savings(plan: Plan, baseline: Baseline | null) {
  if (!baseline || baseline.cost <= plan.cost) return null;
  const amount = baseline.cost - plan.cost;
  return { amount, percent: Math.round(amount * 100 / baseline.cost), baseline };
}

export function snapshot(plan: Plan, baseline: Baseline | null): Share {
  const saved = savings(plan, baseline);
  return { v: 1, cost: plan.cost, mb: Math.round(plan.demandMb), days: plan.days, count: plan.occasions,
    saved: saved?.amount ?? null, base: saved ? saved.baseline.cost : null };
}

export function shareUrl(value: Share): string {
  return `${location.origin}/quiz/#result=${btoa(JSON.stringify(value))}`;
}

export function readShare(hash: string): Share | null {
  if (!/^#result=[A-Za-z0-9+/=]{1,400}$/.test(hash)) return null;
  try {
    const value: Share = JSON.parse(atob(hash.slice(8)));
    const bounded = (field: unknown, min: number, max: number) =>
      typeof field === 'number' && Number.isSafeInteger(field) && field >= min && field <= max;
    return value.v === 1 && bounded(value.cost, 0, 50_000_000_000)
      && bounded(value.mb, 1, 150_000_000) && bounded(value.days, 1, 365) && bounded(value.count, 1, 1_000_000)
      && ((value.saved === null && value.base === null)
      || (bounded(value.saved, 0, 50_000_000_000) && bounded(value.base, 1, 50_000_000_000)
        && value.cost + value.saved! === value.base)) ? value : null;
  } catch {
    return null;
  }
}

/** Day offsets in a plan are counted from 08:00 Tehran time on the start date. */
export const startTime = (start: string) => Date.parse(`${start}T08:00:00+03:30`);
export const dayTime = (start: string, offset: number) => startTime(start) + Math.floor(offset + 1e-9) * 86_400_000;

function download(blob: Blob, filename: string) {
  const href = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = href;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(href), 10_000);
}

const escapeIcs = (value: string) => value.replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1');
const isoIcs = (date: number) => new Date(date).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');

function foldIcs(line: string) {
  const utf8 = new TextEncoder();
  let fragment = '';
  let width = 0;
  const fragments: string[] = [];
  for (const character of line) {
    const bytes = utf8.encode(character).length;
    if (width + bytes > 75) {
      fragments.push(fragment);
      fragment = ' ';
      width = 1;
    }
    fragment += character;
    width += bytes;
  }
  return [...fragments, fragment].join('\r\n');
}

/** One calendar reminder per purchase occasion. */
export function calendarText(plan: Plan, start: string, generated = Date.now()) {
  const occasions = new Map<number, Plan['purchases']>();
  for (const purchase of plan.purchases) {
    const at = dayTime(start, purchase.start);
    occasions.set(at, [...occasions.get(at) ?? [], purchase]);
  }
  const events = [...occasions.entries()].flatMap(([at, purchases], index) => {
    const names = purchases.flatMap(item => item.pkgs.map(pkg => pkg.name)).join(' + ');
    const links = purchases.flatMap(item => item.pkgs.map(pkg => pkg.buyUrl ?? pkg.sourceUrl));
    const price = purchases.reduce((sum, item) => sum + item.price, 0);
    return [
      'BEGIN:VEVENT',
      `UID:${plan.operator}-${at}-${index}@bastesanj.github.io`,
      `DTSTAMP:${isoIcs(generated)}`,
      `DTSTART;VALUE=DATE:${isoDay(at).replace(/-/g, '')}`,
      `SUMMARY:${escapeIcs('خرید بسته اینترنت: ' + names)}`,
      `DESCRIPTION:${escapeIcs([toman(price), ...new Set(links)].join('\n'))}`,
      'BEGIN:VALARM', 'TRIGGER:-PT15H', 'ACTION:DISPLAY', 'DESCRIPTION:یادآوری خرید بسته اینترنت', 'END:VALARM',
      'END:VEVENT',
    ];
  });
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//BasteSanj//Purchase planner//FA',
    'CALSCALE:GREGORIAN', ...events, 'END:VCALENDAR'].map(foldIcs).join('\r\n') + '\r\n';
}

export function downloadCalendar(plan: Plan, start: string) {
  download(new Blob([calendarText(plan, start)], { type: 'text/calendar;charset=utf-8' }), 'bastesanj-plan.ics');
}

export async function downloadCard(plan: Plan, baseline: Baseline | null) {
  await document.fonts.load('800 52px "Vazirmatn Variable"');
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 720;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');
  ctx.fillStyle = '#12352a';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#234b39';
  ctx.roundRect(65, 90, 950, 520, 34);
  ctx.fill();
  ctx.direction = 'rtl';
  ctx.textAlign = 'right';
  ctx.font = '800 52px "Vazirmatn Variable", sans-serif';
  ctx.fillStyle = '#ddf9e8';
  ctx.fillText('بسته‌سنج', 949, 190);
  const saved = savings(plan, baseline);
  ctx.fillStyle = '#a5dcc0';
  ctx.font = '500 31px "Vazirmatn Variable", sans-serif';
  ctx.fillText(saved ? 'صرفه‌جویی برآوردی در خرید بسته اینترنت' : 'هزینه برآوردی برنامه خرید اینترنت', 949, 280);
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 62px "Vazirmatn Variable", sans-serif';
  ctx.fillText(toman(saved ? saved.amount : plan.cost), 949, 370);
  ctx.font = '500 32px "Vazirmatn Variable", sans-serif';
  ctx.fillText(`${gb(plan.demandMb)} در ${fa(plan.days)} روز، ${fa(plan.occasions)} بار خرید`, 949, 480);
  if (saved) ctx.fillText(`${fa(saved.percent)}٪ کمتر از خرید بسته ماهانه معمول`, 949, 540);
  ctx.textAlign = 'left';
  ctx.direction = 'ltr';
  ctx.fillStyle = '#b7e4ce';
  ctx.font = '500 25px sans-serif';
  ctx.fillText('bastesanj.github.io', 70, 666);
  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('Image export unavailable');
  download(blob, 'bastesanj-result.png');
}
