import { describe, expect, it } from 'vitest';
import { finalPrice, type Package, type Quota } from '../src/lib/catalog';
import { bestUnderBudget, optimize } from '../src/lib/optimizer';
import type { Request } from '../src/lib/optimizer/types';
import { calendarText } from '../src/lib/share';
import { isoDay } from '../src/lib/format';

const quota = (gb: number, hours: Quota['hours'] = null, domesticPermille = 1000): Quota =>
  ({ mb: Math.round(gb * 1024), hours, traffic: 'any', domesticPermille });
const pack = (id: string, gb: number, days: number, price: number, patch: Partial<Package> = {}): Package => ({
  id, durationDays: days, name: id, operator: 'mci', status: 'active', kind: 'regular',
  priceToman: price, taxStatus: 'included', taxBasisPoints: null, simTypes: ['prepaid'],
  quotas: [quota(gb)], fairUse: null, conditions: [], verifiedAt: '2026-12-10T10:00:00Z',
  sourceUrl: 'https://mci.ir', buyUrl: 'https://mci.ir', ussd: null,
  rules: { repeatable: true, maxPurchases: null, reservable: true, renewal: 'manual', overlap: 'none', priority: 10 },
  ...patch,
});
const profile: Request = {
  lines: [{ operator: 'mci', sim: 'prepaid' }], days: 90, monthlyGb: 100, startDate: '2026-12-11',
  usage: 'uniform', domesticPercent: 0, shiftPercent: 0, mixLines: false,
};
const best = (items: Package[], patch: Partial<Request> = {}) =>
  optimize(items, { ...profile, ...patch }).plans[0]?.plan;

describe('temporal purchase optimizer', () => {
  it('covers three months with monthly renewals and measures comparable savings', () => {
    const outcome = best([pack('ninety', 300, 90, 4_000_000), pack('monthly', 100, 30, 700_000)])!;
    expect(outcome.purchases.map(item => item.package.id)).toEqual(['monthly', 'monthly', 'monthly']);
    expect(outcome.purchases.map(item => isoDay(item.activatesAt))).toEqual(['2026-12-11', '2027-01-10', '2027-02-09']);
    expect(outcome.purchases.map(item => item.canReserve)).toEqual([false, true, true]);
    expect(outcome.costToman).toBe(2_100_000);
    expect(outcome.savings).toMatchObject({ amount: 1_900_000, percent: 47.5, baseline: 4_000_000 });
    expect(outcome.requiredMb).toBe(300 * 1024);
    expect(outcome.monthlyToman).toBe(700_000);
    expect(outcome.effectiveTomanPerGb).toBe(7000);
  });

  it('does not cover three months using a single 30-day pack, despite sufficient volume', () => {
    const plan = best([pack('short', 300, 30, 12_000)]);
    expect(plan?.purchases).toHaveLength(3);
    expect(plan?.unusedMb).toBeCloseTo(600 * 1024, 0);
  });

  it('enforces exhausted quotas, dated validity and a hard purchase limit', () => {
    const item = pack('limited', 300, 30, 12_000);
    item.rules.maxPurchases = 2;
    expect(best([item])).toBeUndefined();
    expect(best([item], { days: 60 })?.purchases).toHaveLength(2);
  });

  it('finds a mixed regular and nighttime schedule, and rejects a night-only plan for daytime use', () => {
    const general = pack('day', 15, 30, 100_000);
    general.rules.overlap = 'timed';
    const night = pack('night', 30, 30, 20_000, { kind: 'timed', quotas: [quota(30, [120, 420])] });
    night.rules.overlap = 'regular';
    const plan = best([general, night], { days: 30, monthlyGb: 25, usage: 'scheduled', shiftPercent: 65 });
    expect(plan?.purchases.map(item => item.package.id).sort()).toEqual(['day', 'night']);
    expect(best([night], { days: 30, monthlyGb: 25, usage: 'evening' })).toBeUndefined();
    expect(best([night], { days: 30, monthlyGb: 25, usage: 'night' })?.purchases).toHaveLength(1);
  });

  it('applies separate buckets and does not spend a nighttime bonus during evening', () => {
    const combo = pack('bonus', 50, 30, 100, {
      kind: 'combo', quotas: [quota(10), quota(40, [120, 420])],
    });
    combo.rules.overlap = 'all';
    expect(best([combo], { days: 30, monthlyGb: 25, usage: 'evening' })?.purchases).toHaveLength(3);
    expect(best([combo], { days: 30, monthlyGb: 25, usage: 'night' })?.purchases).toHaveLength(1);
  });

  it('uses fair-use capacity and holds the same line during the throttled window', () => {
    const item = pack('unlimited', 100, 30, 20, {
      kind: 'unlimited', quotas: [quota(100, [120, 420])], fairUse: { mb: 10 * 1024, after: 'throttle', speedKbps: null },
    });
    expect(best([item], { monthlyGb: 50, days: 30, usage: 'night' })).toBeUndefined();
    expect(best([item], { monthlyGb: 8, days: 30, usage: 'night' })?.includedMb).toBe(10240);
  });

  it('requires confirmation for personal offers and assumes a single purchase when repeatability is unknown', () => {
    const personal = pack('personal', 100, 30, 10_000, { kind: 'personal', status: 'personal' });
    personal.rules.repeatable = null;
    expect(best([personal], { days: 30 })).toBeUndefined();
    expect(best([personal], { days: 30, confirmedIds: ['personal'] })?.purchases).toHaveLength(1);
    expect(best([personal], { confirmedIds: ['personal'] })).toBeUndefined();
  });

  it('honors SIM eligibility and permits mixing only with consent', () => {
    const day = pack('daily', 30, 30, 120, { simTypes: ['postpaid'], quotas: [quota(30, [420, 120])] });
    const night = pack('nightly', 30, 30, 99, { operator: 'irancell', kind: 'timed', quotas: [quota(30, [120, 420])] });
    const patch: Partial<Request> = {
      monthlyGb: 25, days: 30, lines: [{ operator: 'mci', sim: 'postpaid' }, { operator: 'irancell', sim: 'prepaid' }],
    };
    expect(best([day, night], patch)).toBeUndefined();
    expect(best([day, night], { ...patch, mixLines: true })?.purchases.map(item => item.package.operator).sort()).toEqual(['irancell', 'mci']);
    expect(best([day], { days: 30, usage: 'evening' })).toBeUndefined();
  });

  it('discounts eligible domestic traffic without overstating waste', () => {
    const item = pack('domestic', 10, 30, 250, { quotas: [quota(10, null, 500)] });
    const plan = best([item], { monthlyGb: 20, days: 30, domesticPercent: 100 });
    expect(plan?.purchases).toHaveLength(1);
    expect(plan?.unusedMb).toBe(0);
    expect(plan?.effectiveTomanPerGb).toBe(13);
  });

  it('applies tax to a base fee and excludes prices whose tax is unknown', () => {
    expect(finalPrice({ priceToman: 999, taxStatus: 'excluded', taxBasisPoints: 1000 })).toBe(1099);
    const item = pack('taxed', 100, 30, 1000, { taxStatus: 'excluded', taxBasisPoints: 1000 });
    expect(best([item], { days: 30, budgetToman: 1099 })).toBeUndefined();
    expect(best([item], { days: 30, budgetToman: 1100 })?.costToman).toBe(1100);
    expect(best([{ ...item, taxStatus: 'unknown' }], { days: 30 })).toBeUndefined();
  });

  it('offers distinct cheaper and more convenient purchases, with a balanced middle option when one exists', () => {
    const response = optimize([
      pack('weekly', 25, 7, 100), pack('monthly', 100, 30, 850),
      pack('quarterly', 300, 90, 3000), pack('six-weeks', 150, 45, 1000),
    ], profile);
    expect(response.plans.map(item => item.kind)).toEqual(['economy', 'convenience', 'balanced']);
    expect(new Set(response.plans.map(item => item.plan.purchases.length)).size).toBe(3);
  });

  it('derives the upper purchasing-power bound from actual package prices', () => {
    const outcome = bestUnderBudget([pack('small-budget', 3, 30, 100)], {
      ...profile, days: 30, budgetToman: 100,
    });
    expect(outcome?.requiredMb).toBe(3072);
    expect(outcome?.costToman).toBe(100);
  });

  it('rejects impossible dates and emits a valid folded all-day ICS', () => {
    expect(() => best([], { startDate: '2026-02-30' })).toThrow(RangeError);
    const plan = best([pack('calendar', 100, 30, 500, { name: 'این بسته آزمایشی با عنوان فارسی بلند برای بررسی تا کردن خط تقویم است' })], { days: 30 })!;
    const ics = calendarText(plan, Date.UTC(2026, 11, 10));
    expect(ics).toContain('DTSTART;VALUE=DATE:20261211\r\n');
    expect(ics).toContain('\r\n ');
    expect(ics).toContain('DTSTAMP:20261210T000000Z\r\n');
    expect(ics).toContain('BEGIN:VALARM');
  });
});
