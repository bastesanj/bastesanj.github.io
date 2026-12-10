import type { Package, Quota } from '../catalog';
import type { Request } from './types';

export const DAY = 1440;
export type Slot = { start: number; end: number; mb: number; domestic: boolean };
export const permits = (quota: Quota, minute: number, domestic: boolean) => {
  if (quota.traffic === (domestic ? 'international' : 'domestic')) return false;
  if (!quota.hours) return true;
  const local = Math.floor(minute % DAY);
  const [start, end] = quota.hours;
  return start < end ? local >= start && local < end : local >= start || local < end;
};

export function makeDemand(request: Request, packages: Package[]) {
  const start = Date.parse(`${request.startDate}T00:00:00+03:30`);
  const windows = [...new Set([0, 120, 360, 420, 720, 1020, DAY,
    ...packages.flatMap(item => item.quotas.flatMap(quota => quota.hours ?? []))])].sort((a, b) => a - b);
  const weights = windows.slice(0, -1).map((from, i) => {
    const to = windows[i + 1];
    const length = to - from;
    switch (request.usage) {
      case 'morning': return from >= 360 && to <= 720 ? length / 360 : 0;
      case 'evening': return from >= 720 ? length / 720 : 0;
      case 'night': return from >= 120 && to <= 420 ? length / 300 : 0;
      case 'scheduled': return length / DAY * (1 - request.shiftPercent / 100)
        + (from >= 120 && to <= 420 ? length / 300 * request.shiftPercent / 100 : 0);
      default: return length / DAY;
    }
  });
  const total = Math.ceil(request.monthlyGb * 1024 * request.days / 30);
  const slots: Slot[] = [];
  let cumulative = 0;
  let assigned = 0;
  let assignedDomestic = 0;
  for (let day = 0; day < request.days; day++) {
    weights.forEach((weight, i) => {
      if (!weight) return;
      cumulative += weight * total / request.days;
      const units = Math.round(cumulative);
      const domesticUnits = Math.round(units * request.domesticPercent / 100);
      const from = day * DAY + windows[i];
      const to = day * DAY + windows[i + 1];
      const domestic = domesticUnits - assignedDomestic;
      const international = units - assigned - domestic;
      const split = units === assigned ? from : from + (to - from) * international / (units - assigned);
      if (international > 0) slots.push({ start: from, end: split, mb: international, domestic: false });
      if (domestic > 0) slots.push({ start: split, end: to, mb: domestic, domestic: true });
      assigned = units;
      assignedDomestic = domesticUnits;
    });
  }
  return { start, total, slots };
}

export function validRequest(request: Request) {
  const date = new Date(`${request.startDate}T00:00:00Z`);
  return /^\d{4}-\d{2}-\d{2}$/.test(request.startDate)
    && Number.isFinite(+date) && date.toISOString().startsWith(request.startDate)
    && request.lines.length >= 1 && request.lines.length <= 3
    && new Set(request.lines.map(line => line.operator)).size === request.lines.length
    && request.lines.every(line => ['mci', 'irancell', 'rightel'].includes(line.operator)
      && ['prepaid', 'postpaid', 'data'].includes(line.sim))
    && Number.isInteger(request.days) && request.days >= 1 && request.days <= 365
    && Number.isFinite(request.monthlyGb) && request.monthlyGb >= 0.1 && request.monthlyGb <= 10000
    && ['uniform', 'morning', 'evening', 'night', 'scheduled'].includes(request.usage)
    && [request.shiftPercent, request.domesticPercent].every(value => Number.isInteger(value) && value >= 0 && value <= 100)
    && (request.budgetToman === undefined || Number.isSafeInteger(request.budgetToman)
      && request.budgetToman >= 1 && request.budgetToman <= 100_000_000);
}
