import { describe, expect, it } from 'vitest';
import catalog from '../data/catalog.json';
import type { Operator, Package } from '../src/lib/catalog';
import { lifetime, rates, toOffer } from '../src/lib/planner/model';
import { makeBundles, solve } from '../src/lib/planner/solve';
import {
  budgetPlans, choices, dominated, EASY_PREMIUM, plan, usageForBudget, validProfile, warnings,
} from '../src/lib/planner/index';
import type { Plan, Profile } from '../src/lib/planner/types';

const real = (catalog.packages as Package[]).filter(item => item.status === 'active' && item.kind !== 'promo' && item.kind !== 'metered');
const GB = 1024;

function pkg(id: string, gb: number, days: number, price: number, extra: Partial<Package> = {}): Package {
  return {
    id: `mci-${id}`, name: id, operator: 'mci', kind: 'regular', status: 'active', durationDays: days,
    priceToman: price, taxStatus: 'included', taxBasisPoints: null, simTypes: ['prepaid', 'postpaid'],
    quotas: [{ mb: gb * GB, hours: null, traffic: 'any', domesticPermille: 1000 }], fairUse: null,
    rules: { repeatable: true, maxPurchases: null, reservable: null, overlap: 'all', renewal: 'manual', priority: 10 },
    conditions: [], sourceUrl: 'https://mci.ir/internet-plans', buyUrl: null, ussd: null, verifiedAt: '2026-01-01T00:00:00Z',
    ...extra,
  };
}

function profile(extra: Partial<Profile> = {}): Profile {
  return { operators: ['mci'], sims: {}, monthlyGb: 10, days: 30, nightShare: 0, morningShare: 0, domesticShare: 0, ...extra };
}

const served = (item: Plan) => item.purchases.reduce((sum, purchase) => sum + purchase.usedMb, 0);
const all = (result: ReturnType<typeof plan>) => result.operators.flatMap(op => [op.cheap, op.balanced, op.easy]).filter((item): item is Plan => !!item);

describe('lifetime simulation', () => {
  it('ends a purchase when its volume or validity runs out', () => {
    const offer = toOffer(pkg('a', 3, 30, 1000), 'prepaid', 0)!;
    expect(lifetime(offer.slots, 30, rates(profile({ monthlyGb: 6 }))).days).toBeCloseTo(15);
    expect(lifetime(offer.slots, 30, rates(profile({ monthlyGb: 1 }))).expired).toBe(true);
  });

  it('uses window volume first and stops when all-hours volume is gone', () => {
    const combo = toOffer(pkg('combo', 2, 30, 1000, {
      quotas: [
        { mb: 2 * GB, hours: null, traffic: 'any', domesticPermille: 1000 },
        { mb: 4 * GB, hours: [120, 420], traffic: 'any', domesticPermille: 1000 },
      ],
    }), 'prepaid', 0)!;
    // 6 GB a month, half of it at night: day usage alone finishes 2 GB in 20 days.
    const life = lifetime(combo.slots, 30, rates(profile({ monthlyGb: 6, nightShare: 0.5 })));
    expect(life.days).toBeCloseTo(20);
  });

  it('counts half-price domestic traffic as extra volume', () => {
    const offer = toOffer(pkg('d', 10, 30, 1000, {
      quotas: [{ mb: 10 * GB, hours: null, traffic: 'any', domesticPermille: 500 }],
    }), 'prepaid', 0.5)!;
    expect(offer.slots[0].capacity).toBeCloseTo(10 * GB / 0.75);
  });
});

describe('dynamic program', () => {
  it('matches a brute-force search on a small catalog', () => {
    const items = [pkg('s', 1, 3, 9000), pkg('m', 4, 7, 30000), pkg('l', 9, 30, 70000), pkg('x', 20, 30, 120000)];
    const offers = items.map(item => toOffer(item, 'prepaid', 0)!);
    const demand = rates(profile({ monthlyGb: 18 }));
    const dt = 1 / 8;
    const total = 30 / dt;
    const bundles = makeBundles(offers, demand, dt);
    const best = solve(bundles, total, 0, [])!;
    let brute = Infinity;
    const walk = (step: number, cost: number) => {
      if (cost >= brute) return;
      if (step >= total) { brute = cost; return; }
      for (const bundle of bundles) walk(step + bundle.steps, cost + bundle.price);
    };
    walk(0, 0);
    expect(best.cost).toBe(brute);
  });

  it('respects non-repeatable offers', () => {
    const items = [pkg('cheap-once', 10, 30, 10000, { rules: { ...pkg('x', 1, 1, 1).rules, repeatable: false } }), pkg('normal', 10, 30, 90000)];
    const result = plan(items, profile({ monthlyGb: 10, days: 90 }));
    const uses = result.operators[0].cheap!.purchases.filter(item => item.pkgs.some(p => p.id === 'mci-cheap-once')).length;
    expect(uses).toBe(1);
    expect(result.operators[0].cheap!.cost).toBe(10000 + 2 * 90000);
  });
});

describe('plans for real catalog data', () => {
  it('never suggests huge packages for light usage', () => {
    const result = plan(real, profile({ monthlyGb: 2, days: 365 }));
    for (const item of all(result)) {
      for (const purchase of item.purchases) {
        expect(purchase.pkgs.reduce((sum, p) => sum + p.quotas.reduce((s, q) => s + q.mb, 0), 0)).toBeLessThanOrEqual(10 * GB);
      }
    }
  });

  it('covers the whole demand and keeps the plan order sensible', () => {
    for (const operator of ['mci', 'irancell', 'rightel', 'shatel', 'aptel', 'samantel'] as Operator[]) {
      for (const monthlyGb of [3, 12, 40, 120]) {
        for (const days of [7, 30, 90, 365]) {
          const result = plan(real, profile({ operators: [operator], monthlyGb, days }));
          const op = result.operators[0];
          if (!op.cheap) continue;
          for (const item of all(result)) expect(served(item)).toBeGreaterThanOrEqual(result.demandMb * 0.995);
          expect(op.cheap.cost).toBeLessThanOrEqual(op.balanced!.cost);
          if (op.easy) {
            expect(op.easy.occasions).toBeLessThan(op.balanced!.occasions);
            expect(op.easy.cost).toBeLessThanOrEqual(op.cheap.cost * (1 + EASY_PREMIUM) + 1);
          }
        }
      }
    }
  });

  it('does not recommend many purchases when a simpler plan costs about the same', () => {
    const result = plan(real, profile({ operators: ['irancell'], monthlyGb: 30, days: 90 }));
    const [first] = choices(result.operators[0]);
    expect(first.plan.occasions).toBeLessThanOrEqual(3);
  });

  it('gets cheaper or equal as usage drops', () => {
    let previous = 0;
    for (const monthlyGb of [1, 3, 6, 10, 20, 35, 60, 100]) {
      const cost = plan(real, profile({ monthlyGb })).operators[0].cheap!.cost;
      expect(cost).toBeGreaterThanOrEqual(previous);
      previous = cost;
    }
  });

  it('adds a night pack only when night usage justifies it', () => {
    const night = plan(real, profile({ monthlyGb: 100, nightShare: 0.3 })).operators[0].cheap!;
    expect(night.steps.some(step => step.role === 'window')).toBe(true);
    const none = plan(real, profile({ monthlyGb: 100 })).operators[0].cheap!;
    expect(none.steps.some(step => step.role === 'window')).toBe(false);
  });

  it('does not stack a fair-use pack beyond its cap', () => {
    const result = plan(real, profile({ monthlyGb: 400, nightShare: 0.9 })).operators[0];
    for (const item of [result.cheap, result.balanced, result.easy]) {
      for (const purchase of item?.purchases ?? []) {
        if (purchase.pkgs.some(p => p.kind === 'unlimited')) expect(purchase.limitedBy).toBe('time');
      }
    }
  });

  it('runs fast enough for the browser', () => {
    const started = performance.now();
    plan(real, profile({ operators: ['mci', 'irancell', 'rightel'], monthlyGb: 50, days: 365, nightShare: 0.25, morningShare: 0.25 }));
    expect(performance.now() - started).toBeLessThan(3000);
  });
});

describe('package verdicts', () => {
  it('flags packages beaten outright by another one', () => {
    const items = [pkg('worse', 5, 30, 60000), pkg('better', 6, 30, 55000), pkg('combo', 5, 30, 70000, { name: 'بسته با ۱۰۰ دقیقه مکالمه' })];
    const beaten = dominated(items);
    expect(beaten.get('mci-worse')?.id).toBe('mci-better');
    expect(beaten.has('mci-combo')).toBe(false);
    const result = plan(items, profile({ monthlyGb: 5 }));
    expect(warnings(result.operators[0], { days: 30, monthlyGb: 5 }).map(row => row.pkg.id)).toContain('mci-worse');
  });

  it('warns about expensive packages a person might pick for their usage', () => {
    const result = plan(real, profile({ monthlyGb: 20 }));
    const warned = warnings(result.operators[0], { days: 30, monthlyGb: 20 });
    expect(warned.map(row => row.pkg.id)).toContain('mci-502146');
    // The 30 GB monthly pack is not a disaster, but it is clearly not the best value.
    expect(result.operators[0].ranking.find(row => row.pkg.id === 'mci-502157')?.verdict).toMatch(/fair|avoid/);
    for (const row of warned) expect(row.verdict).toBe('avoid');
    // Nobody using 3 GB a month is tempted by a 50 GB pack, so it is not listed.
    const light = plan(real, profile({ monthlyGb: 3 }));
    expect(warnings(light.operators[0], { days: 30, monthlyGb: 3 }).map(row => row.pkg.id)).not.toContain('mci-502146');
  });
});

describe('budget and validation', () => {
  it('finds the largest usage a monthly budget covers', () => {
    const gb = usageForBudget(real, profile(), 'mci', 250000)!;
    expect(gb).toBeGreaterThan(5);
    expect(plan(real, profile({ monthlyGb: gb })).operators[0].cheap!.monthly).toBeLessThanOrEqual(250000);
    expect(plan(real, profile({ monthlyGb: gb + 1 })).operators[0].cheap!.monthly).toBeGreaterThan(250000);
    const rows = budgetPlans(real, profile({ operators: ['mci', 'irancell'] }), 250000);
    expect(rows).toHaveLength(2);
    expect(rows[0].plan!.monthly).toBeLessThanOrEqual(250000);
  });

  it('rejects invalid profiles', () => {
    expect(validProfile(profile())).toBe(true);
    expect(validProfile(profile({ monthlyGb: 0 }))).toBe(false);
    expect(validProfile(profile({ days: 0 }))).toBe(false);
    expect(validProfile(profile({ nightShare: 0.7, morningShare: 0.5 }))).toBe(false);
    expect(validProfile(profile({ operators: ['other' as Operator] }))).toBe(false);
    expect(() => plan(real, profile({ monthlyGb: -1 }))).toThrow(RangeError);
  });
});
