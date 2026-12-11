import { finalPrice, type Package, type Sim } from '../catalog';
import type { Profile } from './types';

/**
 * Usage classes. G is usage outside the special windows, N is 02:00–07:00 and
 * M is 07:00–12:00. A quota can serve a class only when its window covers the
 * whole class window, so partial windows are treated conservatively.
 */
export const CLASSES = ['G', 'N', 'M'] as const;
export type Klass = (typeof CLASSES)[number];
const WINDOW: Record<Exclude<Klass, 'G'>, [number, number]> = { N: [120, 420], M: [420, 720] };
export type Rates = Record<Klass, number>;

export type Slot = {
  /** Usable volume in MB of user demand, after the domestic discount. */
  capacity: number;
  /** Classes this quota can serve; all-hours quotas serve every class. */
  serves: Klass[];
  window: boolean;
};

export type Offer = {
  pkg: Package;
  price: number;
  days: number;
  slots: Slot[];
  /** Pure time-window packs (night/morning) are planned on their own track. */
  windowOnly: Exclude<Klass, 'G'> | null;
  /** Packages with a fair-use cap must not be re-bought before they expire. */
  exclusive: boolean;
  limit: number;
};

function covers(hours: [number, number], [from, to]: [number, number]) {
  const [start, end] = hours;
  if (start === end) return true;
  if (start < end) return start <= from && to <= end;
  // Windows that cross midnight, such as 23:00–07:00.
  return from >= start || to <= end;
}

export function rates(profile: Profile): Rates {
  const daily = profile.monthlyGb * 1024 / 30;
  const night = Math.min(Math.max(profile.nightShare, 0), 1);
  const morning = Math.min(Math.max(profile.morningShare, 0), 1 - night);
  return { G: daily * (1 - night - morning), N: daily * night, M: daily * morning };
}

/** Converts a catalog package into the shape the planner simulates. */
export function toOffer(pkg: Package, sim: Sim, domesticShare: number): Offer | null {
  const price = finalPrice(pkg);
  if (price === null || price <= 0 || !pkg.durationDays || !pkg.simTypes.includes(sim)) return null;
  if (pkg.kind === 'metered') return null;
  const slots: Slot[] = [];
  for (const quota of pkg.quotas) {
    if (quota.mb <= 0 || quota.traffic !== 'any') continue;
    const factor = (1 - domesticShare) + domesticShare * quota.domesticPermille / 1000;
    const capacity = quota.mb / Math.max(factor, 0.05);
    if (!quota.hours) {
      slots.push({ capacity, serves: [...CLASSES], window: false });
      continue;
    }
    const serves = (['N', 'M'] as const).filter(klass => covers(quota.hours!, WINDOW[klass]));
    if (serves.length) slots.push({ capacity, serves, window: true });
  }
  if (!slots.length) return null;
  const windowed = slots.every(slot => slot.window);
  const windowOnly = windowed ? (slots.some(slot => slot.serves.includes('N')) ? 'N' : 'M') : null;
  // Unknown repeat rules are treated as repeatable, as they are for public packages everywhere.
  const repeatable = pkg.rules.repeatable !== false;
  const limit = !repeatable ? 1 : pkg.rules.maxPurchases ?? Infinity;
  return {
    pkg, price, days: pkg.durationDays, slots, windowOnly, limit,
    exclusive: pkg.fairUse !== null || pkg.kind === 'unlimited',
  };
}

export type Life = {
  /** Days until the purchase stops covering the demand (or until `stop`). */
  days: number;
  /** MB of user demand served during that time. */
  used: number;
  /** Usable volume still left at that moment. */
  left: number;
  /** True when the validity ran out before the volume. */
  expired: boolean;
};

/**
 * Simulates buying a set of offers together with nothing else active. Window
 * quotas are used first for their own classes, then all-hours quotas. The
 * purchase is over as soon as any class with demand cannot be served. `stop`
 * cuts the simulation short, for example at the end of the planning period.
 */
export function lifetime(slots: Slot[], validity: number, demand: Rates, stop = Infinity): Life {
  const left = slots.map(slot => slot.capacity);
  const remaining = () => left.reduce((sum, value) => sum + Math.max(0, value), 0);
  const end = Math.min(validity, stop);
  const active = CLASSES.filter(klass => demand[klass] > 1e-9);
  if (!active.length) return { days: end, used: 0, left: remaining(), expired: end >= validity };
  let time = 0;
  let used = 0;
  for (let round = 0; round < 16; round++) {
    const draw = new Array(slots.length).fill(0);
    for (const klass of active) {
      let pick = -1;
      for (let i = 0; i < slots.length; i++) {
        if (left[i] <= 1e-6 || !slots[i].serves.includes(klass)) continue;
        if (pick === -1 || (slots[i].window && !slots[pick].window)) pick = i;
      }
      if (pick === -1) return { days: time, used, left: remaining(), expired: false };
      draw[pick] += demand[klass];
    }
    let step = end - time;
    for (let i = 0; i < slots.length; i++) if (draw[i] > 0) step = Math.min(step, left[i] / draw[i]);
    for (let i = 0; i < slots.length; i++) left[i] -= draw[i] * step;
    used += draw.reduce((sum, value) => sum + value, 0) * step;
    time += step;
    // A pack whose volume runs out exactly when it expires covers its whole validity.
    if (time >= end - 1e-6) return { days: end, used, left: remaining(), expired: end >= validity };
  }
  return { days: time, used, left: remaining(), expired: false };
}
