import { lifetime, type Klass, type Offer, type Rates } from './model';

/** One or two offers bought at the same moment, followed until they run out. */
export type Bundle = {
  offers: Offer[];
  price: number;
  /** Days the bundle keeps covering the demand. */
  days: number;
  steps: number;
  key: string;
  /** How many times each limited offer is used by this bundle. */
  uses: number[];
};

const MAX_STATES = 32;

/** Bundles worth considering for the main track, with dominated ones removed. */
export function makeBundles(offers: Offer[], demand: Rates, dt: number): Bundle[] {
  const groups: Offer[][] = offers.map(offer => [offer]);
  for (let i = 0; i < offers.length; i++) {
    for (let j = i + 1; j < offers.length; j++) {
      const [a, b] = [offers[i], offers[j]];
      if (a.days !== b.days || a.exclusive || b.exclusive) continue;
      if (a.pkg.rules.overlap === 'none' || b.pkg.rules.overlap === 'none') continue;
      groups.push([a, b]);
    }
  }
  const limited = offers.filter(offer => Number.isFinite(offer.limit));
  const items: Bundle[] = [];
  for (const group of groups) {
    const validity = group[0].days;
    const life = lifetime(group.flatMap(offer => offer.slots), validity, demand);
    if (group.some(offer => offer.exclusive) && !life.expired) continue;
    const steps = Math.floor(life.days / dt + 1e-6);
    if (steps < 1) continue;
    items.push({
      offers: group, price: group.reduce((sum, offer) => sum + offer.price, 0),
      days: steps * dt, steps, key: group.map(offer => offer.pkg.id).join('+'),
      uses: limited.map(offer => group.filter(item => item === offer).length),
    });
  }
  // Keep only bundles that are not beaten by a cheaper bundle lasting at least as long.
  items.sort((a, b) => b.steps - a.steps || a.price - b.price || a.offers.length - b.offers.length);
  // Limited offers never knock out unlimited ones, because they can run out.
  const kept: Bundle[] = [];
  let cheapest = Infinity;
  for (const item of items) {
    if (item.price >= cheapest - 1e-9) continue;
    kept.push(item);
    if (item.uses.every(use => !use)) cheapest = item.price;
  }
  return kept;
}

export type Solution = { cost: number; objective: number; picks: Bundle[] };
export type Shape = 'exact' | 'routine';
/** A routine-shaped plan is preferred while it costs at most 1% more (objective included). */
const ROUTINE_SLACK = 1.01;

/**
 * Exact dynamic program over a time grid. V[s] is the cheapest way to cover
 * the demand from step s to the end when nothing is active at step s; each
 * purchase occasion also costs `lambda`, which trades money for convenience.
 *
 * With shape 'routine' the answer is one bundle bought repeatedly followed by
 * the best way to cover the remaining days, unless the exact optimum is
 * clearly better. Routines are easier to follow than plans that mix several
 * near-equivalent bundles only to fit the period exactly.
 */
export function solve(bundles: Bundle[], total: number, lambda: number, limits: number[], shape: Shape = 'exact'): Solution | null {
  if (!bundles.length) return null;
  const radix = limits.map(limit => Math.min(limit, 8) + 1);
  const states = radix.reduce((product, value) => product * value, 1);
  if (states > MAX_STATES) throw new RangeError('Too many limited offers');
  const place = radix.map((_, i) => radix.slice(0, i).reduce((product, value) => product * value, 1));
  const delta = bundles.map(bundle => bundle.uses.reduce((sum, use, i) => sum + use * place[i], 0));
  const fits = (bundle: Bundle, state: number) => bundle.uses.every((use, i) =>
    !use || Math.floor(state / place[i]) % radix[i] + use < radix[i]);
  const value = new Float64Array((total + 1) * states).fill(Infinity);
  const choice = new Int32Array((total + 1) * states).fill(-1);
  for (let m = 0; m < states; m++) value[total * states + m] = 0;
  for (let s = total - 1; s >= 0; s--) {
    for (let m = 0; m < states; m++) {
      let best = Infinity;
      let pick = -1;
      for (let b = 0; b < bundles.length; b++) {
        const bundle = bundles[b];
        if (delta[b] && !fits(bundle, m)) continue;
        const next = Math.min(total, s + bundle.steps);
        const candidate = bundle.price + lambda + value[next * states + m + delta[b]];
        if (candidate < best - 1e-6) {
          best = candidate;
          pick = b;
        }
      }
      value[s * states + m] = best;
      choice[s * states + m] = pick;
    }
  }
  if (!Number.isFinite(value[0])) return null;
  const trace = (from: number, picks: Bundle[]) => {
    let s = from;
    let m = 0;
    while (s < total) {
      const b = choice[s * states + m];
      if (b < 0) return null;
      picks.push(bundles[b]);
      s = Math.min(total, s + bundles[b].steps);
      m += delta[b];
    }
    return picks;
  };
  const finish = (picks: Bundle[] | null, objective: number): Solution | null =>
    picks && { cost: picks.reduce((sum, bundle) => sum + bundle.price, 0), objective, picks };
  const exact = finish(trace(0, []), value[0]);
  if (shape === 'exact' || !exact) return exact;
  let best: { b: number; k: number; start: number; objective: number } | null = null;
  for (let b = 0; b < bundles.length; b++) {
    if (delta[b]) continue;
    const { steps, price } = bundles[b];
    const whole = Math.floor(total / steps);
    for (const k of [whole - 1, whole, whole + 1]) {
      if (k < 1 || (k - 1) * steps >= total) continue;
      const start = Math.min(total, k * steps);
      const objective = k * (price + lambda) + value[start * states];
      if (!best || objective < best.objective - 1e-6) best = { b, k, start, objective };
    }
  }
  if (!best || best.objective > exact.objective * ROUTINE_SLACK + 1e-6) return exact;
  return finish(trace(best.start, Array.from({ length: best.k }, () => bundles[best!.b])), best.objective) ?? exact;
}

export type Track = { offer: Offer; klass: Exclude<Klass, 'G'>; every: number; count: number; cost: number };

/** A night or morning pack bought again whenever it runs out, next to the main plan. */
export function windowTrack(offer: Offer, klass: Exclude<Klass, 'G'>, rate: number, horizon: number, dt: number): Track | null {
  if (rate <= 0 || !offer.slots.some(slot => slot.serves.includes(klass))) return null;
  const demand: Rates = { G: 0, N: 0, M: 0 };
  demand[klass] = rate;
  const life = lifetime(offer.slots, offer.days, demand);
  if (offer.exclusive && !life.expired) return null;
  const every = Math.floor(life.days / dt + 1e-6) * dt;
  if (every < 1) return null;
  const count = Math.ceil(horizon / every - 1e-9);
  if (count > offer.limit) return null;
  return { offer, klass, every, count, cost: count * offer.price };
}
