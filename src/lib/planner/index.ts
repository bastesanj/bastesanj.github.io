import { finalPrice, operators, totalMb, type Operator, type Package, type Sim } from '../catalog';
import { fa, gb, toman } from '../format';
import { CLASSES, lifetime, rates, toOffer, type Klass, type Offer, type Rates } from './model';
import { makeBundles, solve, windowTrack, type Bundle, type Shape, type Track } from './solve';
import type { Baseline, OperatorResult, Plan, Preference, Profile, Purchase, Ranked, Result, Step, Verdict } from './types';

export type * from './types';

const operatorIds = Object.keys(operators) as Operator[];
const simIds: Sim[] = ['prepaid', 'postpaid', 'data'];
/** At most this many non-repeatable offers are tracked exactly by the solver. */
const MAX_LIMITED = 3;
/** The easy plan may cost at most this much more than the cheapest plan. */
export const EASY_PREMIUM = 0.25;
export const MAX_MONTHLY_GB = 2000;
/** Tie-break for the cheapest plan: among equal costs, fewer purchases win. */
const CHEAP = 0.001;

export const resultLabels: Record<Preference, string> = {
  balanced: 'پیشنهاد بسته‌سنج', cheap: 'ارزان‌ترین', easy: 'کم‌دردسرترین',
};

export function validProfile(profile: Profile) {
  const { operators: ops, sims, monthlyGb, days, nightShare, morningShare, domesticShare, budget } = profile;
  return Array.isArray(ops) && ops.length > 0 && ops.every(op => operatorIds.includes(op)) && new Set(ops).size === ops.length
    && Object.entries(sims).every(([op, sim]) => operatorIds.includes(op as Operator) && simIds.includes(sim as Sim))
    && Number.isFinite(monthlyGb) && monthlyGb >= 0.1 && monthlyGb <= MAX_MONTHLY_GB
    && Number.isInteger(days) && days >= 1 && days <= 365
    && [nightShare, morningShare, domesticShare].every(share => Number.isFinite(share) && share >= 0 && share <= 1)
    && nightShare + morningShare <= 1 + 1e-9
    && (budget === undefined || (Number.isFinite(budget) && budget > 0));
}

/** Grid step in days. Purchases are planned on 3-hour (or 6-hour) boundaries. */
export const grid = (days: number) => days <= 120 ? 1 / 8 : 1 / 4;
/** Money one fewer purchase is worth in the recommended plan. */
export const hassle = (monthly: number) => Math.min(25000, Math.max(3000, monthly * 0.05));
const nonNull = <T,>(value: T | null | undefined): value is T => value !== null && value !== undefined;
/** Packages that also bundle calls or SMS are not judged on data alone. */
export const hasExtras = (pkg: Package) => /مکالمه|پیامک|دقیقه|ثابت/.test([pkg.name, ...pkg.conditions].join(' '));

type Context = {
  operator: Operator;
  sim: Sim;
  days: number;
  dt: number;
  total: number;
  demand: Rates;
  budget?: number;
  main: Offer[];
  windows: Offer[];
  limits: number[];
  tracks: Record<'N' | 'M', (Track | null)[]>;
  bundles: Map<string, Bundle[]>;
};

function context(packages: Package[], profile: Profile, operator: Operator): Context {
  const sim = profile.sims[operator] ?? 'prepaid';
  const demand = rates(profile);
  const dt = grid(profile.days);
  let offers = packages.filter(pkg => pkg.operator === operator && (pkg.status === 'active' || pkg.status === 'personal'))
    .map(pkg => toOffer(pkg, sim, profile.domesticShare)).filter(nonNull);
  const limited = offers.filter(offer => !offer.windowOnly && Number.isFinite(offer.limit));
  if (limited.length > MAX_LIMITED) {
    const value = (offer: Offer) => offer.price / offer.slots.reduce((sum, slot) => sum + slot.capacity, 0);
    const dropped = new Set(limited.sort((a, b) => value(a) - value(b)).slice(MAX_LIMITED));
    offers = offers.filter(offer => !dropped.has(offer));
  }
  const main = offers.filter(offer => !offer.windowOnly);
  const windows = offers.filter(offer => offer.windowOnly);
  const tracks = {
    N: [null, ...windows.map(offer => windowTrack(offer, 'N', demand.N, profile.days, dt)).filter(nonNull)],
    M: [null, ...windows.map(offer => windowTrack(offer, 'M', demand.M, profile.days, dt)).filter(nonNull)],
  };
  return {
    operator, sim, days: profile.days, dt, total: Math.ceil(profile.days / dt - 1e-9), demand, budget: profile.budget,
    main, windows, tracks, bundles: new Map(),
    limits: main.filter(offer => Number.isFinite(offer.limit)).map(offer => offer.limit),
  };
}

const mainDemand = (demand: Rates, night: boolean, morning: boolean): Rates =>
  ({ G: demand.G, N: night ? 0 : demand.N, M: morning ? 0 : demand.M });

type Choice = { picks: Bundle[]; tracks: Track[]; cost: number; objective: number };

/** Cheapest way to cover the period for a given price of one purchase occasion. */
function search(ctx: Context, lambda: number, shape: Shape = 'routine'): Choice | null {
  let best: Choice | null = null;
  for (const night of ctx.tracks.N) {
    for (const morning of ctx.tracks.M) {
      if (night && morning && night.offer === morning.offer) continue;
      const demand = mainDemand(ctx.demand, !!night, !!morning);
      const tracks = [night, morning].filter(nonNull);
      let main = { picks: [] as Bundle[], cost: 0, objective: 0 };
      if (demand.G + demand.N + demand.M > 1e-9) {
        const key = `${!!night}${!!morning}`;
        let bundles = ctx.bundles.get(key);
        if (!bundles) ctx.bundles.set(key, bundles = makeBundles(ctx.main, demand, ctx.dt));
        const solution = solve(bundles, ctx.total, lambda, ctx.limits, shape);
        if (!solution) continue;
        main = solution;
      }
      const cost = main.cost + tracks.reduce((sum, track) => sum + track.cost, 0);
      const objective = main.objective + tracks.reduce((sum, track) => sum + track.cost + lambda * track.count, 0);
      if (!best || objective < best.objective - 1e-6) best = { picks: main.picks, tracks, cost, objective };
    }
  }
  return best;
}

function purchase(offers: Offer[], start: number, every: number, demand: Rates, horizon: number, role: Purchase['role']): Purchase {
  const slots = offers.flatMap(offer => offer.slots);
  const validity = offers[0].days;
  const capacity = slots.reduce((sum, slot) => sum + slot.capacity, 0);
  const full = lifetime(slots, validity, demand);
  const last = start + every >= horizon - 1e-9;
  const served = lifetime(slots, validity, demand, Math.min(every, horizon - start));
  const rest = Math.max(0, capacity - served.used);
  const carries = last && start + validity > horizon + 1e-9 && served.days >= horizon - start - 1e-9;
  // Volume under a fair-use cap is not something you paid for and lost.
  const counted = offers.some(offer => offer.exclusive) ? 0 : rest;
  return {
    pkgs: offers.map(offer => offer.pkg), price: offers.reduce((sum, offer) => sum + offer.price, 0),
    start, end: start + every, expires: start + validity, role, usedMb: served.used,
    wastedMb: carries ? 0 : counted, leftoverMb: carries ? counted : 0, limitedBy: full.expired ? 'time' : 'volume',
  };
}

function build(ctx: Context, choice: Choice, monthlyGb: number): Plan {
  const night = choice.tracks.some(track => track.klass === 'N');
  const morning = choice.tracks.some(track => track.klass === 'M');
  const demand = mainDemand(ctx.demand, night, morning);
  // Identical purchases are grouped; the run covering the longest time goes first.
  const groups = new Map<string, Bundle[]>();
  for (const bundle of choice.picks) groups.set(bundle.key, [...groups.get(bundle.key) ?? [], bundle]);
  const runs = [...groups.values()].sort((a, b) => b.length * b[0].days - a.length * a[0].days || b[0].price - a[0].price);
  const purchases: Purchase[] = [];
  const steps: Step[] = [];
  let time = 0;
  for (const run of runs) {
    const first = time;
    for (const bundle of run) {
      purchases.push(purchase(bundle.offers, time, bundle.days, demand, ctx.days, 'main'));
      time += bundle.days;
    }
    steps.push({ pkgs: run[0].offers.map(offer => offer.pkg), count: run.length, every: run[0].days, firstDay: first,
      role: 'main', price: run[0].price, limitedBy: purchases[purchases.length - 1].limitedBy });
  }
  for (const track of choice.tracks) {
    const windowDemand: Rates = { G: 0, N: 0, M: 0 };
    windowDemand[track.klass] = ctx.demand[track.klass];
    for (let i = 0; i < track.count; i++) {
      purchases.push(purchase([track.offer], i * track.every, track.every, windowDemand, ctx.days, 'window'));
    }
    steps.push({ pkgs: [track.offer.pkg], count: track.count, every: track.every, firstDay: 0, role: 'window',
      price: track.offer.price, limitedBy: purchases[purchases.length - 1].limitedBy });
  }
  purchases.sort((a, b) => a.start - b.start || (a.role === 'main' ? -1 : 1));
  const cost = purchases.reduce((sum, item) => sum + item.price, 0);
  const demandMb = monthlyGb * 1024 * ctx.days / 30;
  const monthly = Math.round(cost * 30 / ctx.days);
  return {
    operator: ctx.operator, purchases, steps, cost,
    occasions: new Set(purchases.map(item => item.start.toFixed(3))).size,
    monthly, perGb: Math.round(cost * 1024 / demandMb), demandMb, days: ctx.days,
    // Night or morning add-ons are cheap time windows; their unused volume is not counted as waste.
    wastedMb: Math.round(purchases.reduce((sum, item) => sum + (item.role === 'main' ? item.wastedMb : 0), 0)),
    leftoverMb: Math.round(purchases.reduce((sum, item) => sum + (item.role === 'main' ? item.leftoverMb : 0), 0)),
    overBudget: ctx.budget !== undefined && monthly > ctx.budget,
  };
}

export const planKey = (plan: Plan) => plan.purchases.map(item => `${item.start.toFixed(3)}:${item.pkgs.map(pkg => pkg.id).join('+')}`).join('|');

/** How long one purchase of an offer lasts for this usage, on the planning grid. */
function lasting(ctx: Context, offer: Offer) {
  const life = lifetime(offer.slots, offer.days, ctx.demand);
  if (offer.exclusive && !life.expired) return null;
  const every = Math.floor(life.days / ctx.dt + 1e-6) * ctx.dt;
  return every < ctx.dt ? null : { every, covers: life.expired, count: Math.ceil(ctx.days / every - 1e-9) };
}

/** How often a single offer must be bought to cover the whole period on its own. */
function alone(ctx: Context, offer: Offer) {
  const life = lasting(ctx, offer);
  return !life || life.count > offer.limit ? null : { ...life, cost: life.count * offer.price };
}

function baseline(ctx: Context): Baseline | null {
  const length = ctx.days < 30 ? 7 : 30;
  let best: (Baseline & { covers: boolean }) | null = null;
  for (const offer of ctx.main) {
    if (offer.days !== length || offer.pkg.kind === 'personal' || Number.isFinite(offer.limit)) continue;
    const result = alone(ctx, offer);
    if (!result) continue;
    const candidate = { pkg: offer.pkg, count: result.count, cost: result.cost, covers: result.covers };
    if (!best || (candidate.covers && !best.covers) || (candidate.covers === best.covers && candidate.cost < best.cost)) best = candidate;
  }
  return best && { pkg: best.pkg, count: best.count, cost: best.cost };
}

const capacityFor = (offer: Offer, klass: Klass) =>
  offer.slots.reduce((sum, slot) => sum + (slot.serves.includes(klass) ? slot.capacity : 0), 0);

/** True when `b` gives at least as much in every respect as `a` for no more money. */
function beats(b: Offer, a: Offer) {
  if (b.pkg.id === a.pkg.id || b.price > a.price || b.days < a.days || Number.isFinite(b.limit)) return false;
  if (b.pkg.kind === 'promo' || b.pkg.kind === 'personal' || b.exclusive !== a.exclusive) return false;
  let strict = b.price < a.price || b.days > a.days;
  for (const klass of CLASSES) {
    const [x, y] = [capacityFor(b, klass), capacityFor(a, klass)];
    if (x < y - 1e-6) return false;
    if (x > y + 1e-6) strict = true;
  }
  return strict;
}

const windowLabel = (offer: Offer) => offer.slots.some(slot => slot.serves.includes('N')) ? 'ساعت ۲ تا ۷ صبح' : 'صبح تا ظهر';
const rank: Record<Verdict, number> = { best: 0, good: 1, fair: 2, avoid: 3, partial: 4 };

function beatenReason(better: Offer, offer: Offer) {
  const same = better.days === offer.days && CLASSES.every(klass =>
    Math.abs(capacityFor(better, klass) - capacityFor(offer, klass)) < 1e-6);
  return same
    ? `«${better.pkg.name}» همین حجم و اعتبار را ${toman(offer.price - better.price)} ارزان‌تر می‌دهد.`
    : `«${better.pkg.name}» با ${toman(better.price)} حجم یا اعتبار بیشتری می‌دهد.`;
}

const days = (value: number) => value < 1 ? `${fa(Math.round(value * 24))} ساعت` : `${fa(Math.round(value * 10) / 10)} روز`;

/**
 * Every package of the operator judged as if it were the only one you bought,
 * again and again: its average cost per day for this usage, plus the hassle of
 * each purchase. Judging the steady rate rather than the cost over the chosen
 * period keeps long packages from looking bad just because they outlast it.
 */
function ranking(ctx: Context, lambda: number): Ranked[] {
  const rows: (Ranked & { score: number; offer: Offer })[] = [];
  for (const offer of [...ctx.main, ...ctx.windows]) {
    const pkg = offer.pkg;
    const base = { pkg, offer, ratio: null, beatenBy: null };
    if (offer.windowOnly) {
      const track = windowTrack(offer, offer.windowOnly, ctx.demand[offer.windowOnly], ctx.days, ctx.dt);
      rows.push({ ...base, monthly: track && Math.round(offer.price * 30 / track.every), lasts: track?.every ?? null,
        purchases: track?.count ?? null, verdict: 'partial', score: Infinity,
        reason: `فقط ${windowLabel(offer)} کار می‌کند؛ کنار یک بسته تمام‌ساعت معنا دارد.` });
      continue;
    }
    const life = lasting(ctx, offer);
    if (!life) {
      rows.push({ ...base, monthly: null, lasts: null, purchases: null, verdict: 'avoid', score: Infinity,
        reason: offer.exclusive ? 'سقف مصرف منصفانه‌اش برای مصرف تو کافی نیست.' : 'با مصرف تو کمتر از چند ساعت دوام می‌آورد.' });
      continue;
    }
    rows.push({ ...base, monthly: Math.round(offer.price * 30 / life.every), lasts: life.every, purchases: life.count,
      verdict: 'good', reason: '', score: (offer.price + lambda) / life.every });
  }
  const top = rows.reduce<(typeof rows)[number] | null>((best, row) => !best || row.score < best.score ? row : best, null);
  for (const row of rows) {
    if (!top || !Number.isFinite(row.score)) continue;
    const ratio = row.score / top.score;
    const money = row.monthly! / top.monthly!;
    const perMonth = 30 / row.lasts!;
    const often = perMonth >= 2.5 ? ` ماهی حدود ${fa(Math.round(perMonth))} بار باید بخری.` : '';
    row.ratio = ratio;
    const better = hasExtras(row.pkg) ? undefined : ctx.main.filter(other => beats(other, row.offer))
      .sort((a, b) => a.price - b.price)[0];
    if (better) {
      row.verdict = 'avoid';
      row.beatenBy = better.pkg;
      row.reason = beatenReason(better, row.offer);
    } else if (ratio <= 1.04) {
      row.verdict = 'best';
      row.reason = row === top ? `به‌صرفه‌ترین بسته برای مصرف تو.${often}` : `تقریباً به‌اندازه «${top.pkg.name}» به‌صرفه است.${often}`;
    } else if (ratio <= 1.6) {
      row.verdict = ratio <= 1.2 ? 'good' : 'fair';
      row.reason = money >= 1.01
        ? `ماهانه حدود ${fa(Math.round((money - 1) * 100))}٪ گران‌تر از «${top.pkg.name}».${often}`
        : `هزینه‌اش مثل «${top.pkg.name}» است ولی دفعات خریدش بیشتر است.${often}`;
    } else {
      row.verdict = 'avoid';
      row.reason = money >= 1.3
        ? `برای مصرف تو ${fa(Math.round(money * 10) / 10)} برابر «${top.pkg.name}» خرج دارد.`
        : `برای مصرف تو کوچک است؛${often || ' باید زیاد بخری.'}`;
    }
    if ((row.verdict === 'best' || row.verdict === 'good') && row.lasts! > ctx.days + 1e-6) {
      row.reason += ` هر خرید حدود ${days(row.lasts!)} برایت کار می‌کند؛ اگر بعد از این ${fa(ctx.days)} روز هم اینترنت لازم داری، انتخاب خوبی است.`;
    }
    if (row.purchases! > row.offer.limit) {
      row.reason += ` فقط ${fa(row.offer.limit)} بار می‌شود خریدش.`;
    }
    if (hasExtras(row.pkg) && row.verdict !== 'best') {
      row.reason += ' این مقایسه فقط اینترنت همراه را حساب می‌کند؛ مکالمه، پیامک یا اینترنت ثابت این بسته در آن نیامده است.';
    }
  }
  return rows.sort((a, b) => rank[a.verdict] - rank[b.verdict] || a.score - b.score
    || (a.monthly ?? Infinity) - (b.monthly ?? Infinity)).map(({ score: _score, offer: _offer, ...row }) => row);
}

/**
 * Packages worth warning about for this usage: ones beaten outright by another
 * package, then ones a person might plausibly pick for this need (a fitting
 * size and few purchases) that cost far more than the best choice. Packages
 * that also carry calls, SMS or fixed-line volume serve other needs and are
 * left out.
 */
export function warnings(result: OperatorResult, usage: { days: number; monthlyGb: number }, limit = 6): Ranked[] {
  // Bought at most about twice a month (or once over a short period) and not far bigger than the need.
  const plausible = Math.min(15, usage.days) - 1e-6;
  const need = (pkg: Package) => usage.monthlyGb * 1024 * (pkg.durationDays ?? 30) / 30;
  return result.ranking.filter(row => row.verdict === 'avoid' && !hasExtras(row.pkg) && (row.beatenBy
    || (row.lasts !== null && row.lasts >= plausible && totalMb(row.pkg) <= 3 * need(row.pkg))))
    .sort((a, b) => Number(!!b.beatenBy) - Number(!!a.beatenBy) || (b.ratio ?? 0) - (a.ratio ?? 0))
    .slice(0, limit);
}

/** The distinct plans worth showing, the recommended one first. */
export function choices(result: OperatorResult): { kind: Preference; plan: Plan }[] {
  const { cheap, balanced, easy } = result;
  if (!balanced) return [];
  const list: { kind: Preference; plan: Plan }[] = [{ kind: 'balanced', plan: balanced }];
  if (cheap && planKey(cheap) !== planKey(balanced)
    && balanced.cost - cheap.cost >= Math.max(5000, balanced.cost * 0.02)) list.push({ kind: 'cheap', plan: cheap });
  if (easy && planKey(easy) !== planKey(balanced)) list.push({ kind: 'easy', plan: easy });
  return list;
}

function cheapestMonthly(packages: Package[], profile: Profile, operator: Operator) {
  const choice = search(context(packages, profile, operator), CHEAP, 'exact');
  return choice ? choice.cost * 30 / profile.days : Infinity;
}

/** Largest monthly usage whose cheapest plan fits the monthly budget. */
export function usageForBudget(packages: Package[], profile: Profile, operator: Operator, budget: number) {
  const at = (monthlyGb: number) => cheapestMonthly(packages, { ...profile, monthlyGb, budget: undefined }, operator);
  if (at(0.1) > budget) return null;
  let low = 0.1;
  let high = MAX_MONTHLY_GB;
  if (at(high) <= budget) return high;
  for (let i = 0; i < 18 && high - low > 0.05; i++) {
    const middle = (low + high) / 2;
    if (at(middle) <= budget) low = middle;
    else high = middle;
  }
  return Math.floor(low * 10) / 10;
}

function forOperator(packages: Package[], profile: Profile, operator: Operator): OperatorResult {
  const ctx = context(packages, profile, operator);
  const cheapChoice = search(ctx, CHEAP, 'exact');
  const cheap = cheapChoice && build(ctx, cheapChoice, profile.monthlyGb);
  const lambda = hassle(cheap?.monthly ?? 0);
  const result: OperatorResult = {
    operator, sim: ctx.sim, cheap, balanced: null, easy: null, baseline: baseline(ctx), ranking: ranking(ctx, lambda),
    budgetGb: profile.budget ? usageForBudget(packages, profile, operator, profile.budget) : null,
  };
  if (!cheap) return result;
  const balancedChoice = search(ctx, lambda);
  let balanced = balancedChoice ? build(ctx, balancedChoice, profile.monthlyGb) : cheap;
  if (balanced.overBudget && !cheap.overBudget) balanced = cheap;
  let easy: Plan | null = null;
  for (let k = 1; k <= 14; k++) {
    const choice = search(ctx, lambda * 2 ** k);
    if (!choice || choice.cost > cheap.cost * (1 + EASY_PREMIUM) + 1e-6) break;
    const plan = build(ctx, choice, profile.monthlyGb);
    if (plan.overBudget && !cheap.overBudget) break;
    if (!easy || plan.occasions < easy.occasions || (plan.occasions === easy.occasions && plan.cost < easy.cost)) easy = plan;
    if (plan.occasions === 1) break;
  }
  if (easy && easy.occasions >= balanced.occasions) easy = null;
  result.balanced = balanced;
  result.easy = easy;
  return result;
}

export type BudgetRow = { operator: Operator; gb: number | null; plan: Plan | null };

/** For each operator, the most monthly usage a budget covers and the plan behind it. */
export function budgetPlans(packages: Package[], profile: Profile, budget: number): BudgetRow[] {
  if (!validProfile(profile) || !(budget > 0)) throw new RangeError('Invalid budget request');
  return profile.operators.map(operator => {
    const gb = usageForBudget(packages, profile, operator, budget);
    if (gb === null) return { operator, gb, plan: null };
    const ctx = context(packages, { ...profile, monthlyGb: gb, budget: undefined }, operator);
    const choice = search(ctx, CHEAP, 'exact');
    return { operator, gb, plan: choice && build(ctx, choice, gb) };
  }).sort((a, b) => (b.gb ?? -1) - (a.gb ?? -1));
}

/** Plans for every selected operator; the work behind the quiz. */
export function plan(packages: Package[], profile: Profile): Result {
  if (!validProfile(profile)) throw new RangeError('Invalid planning profile');
  const results = profile.operators.map(operator => forOperator(packages, profile, operator));
  const order = results.filter(item => item.balanced)
    .sort((a, b) => a.balanced!.cost - b.balanced!.cost || a.balanced!.occasions - b.balanced!.occasions)
    .map(item => item.operator);
  return {
    demandMb: profile.monthlyGb * 1024 * profile.days / 30, days: profile.days, monthlyGb: profile.monthlyGb,
    operators: results, order,
  };
}

/**
 * Packages that are never worth buying because another package of the same
 * operator gives at least as much volume, hours and validity for no more money.
 * Judged for the extremes of domestic traffic so the claim holds for everyone.
 */
export function dominated(packages: Package[]): Map<string, Package> {
  const out = new Map<string, Package>();
  const pool = packages.filter(pkg => pkg.status === 'active' && finalPrice(pkg) !== null && pkg.durationDays);
  for (const pkg of pool) {
    if (pkg.kind === 'promo' || pkg.kind === 'personal' || pkg.kind === 'metered' || hasExtras(pkg)) continue;
    const winners = pool.filter(other => other.operator === pkg.operator
      && pkg.simTypes.every(sim => other.simTypes.includes(sim))
      && [0, 1].every(share => {
        const a = toOffer(pkg, pkg.simTypes[0], share);
        const b = toOffer(other, pkg.simTypes[0], share);
        return !!a && !!b && beats(b, a);
      }));
    const winner = winners.sort((a, b) => finalPrice(a)! - finalPrice(b)!)[0];
    if (winner) out.set(pkg.id, winner);
  }
  return out;
}

export function describeEvery(step: Step) {
  const days = Math.round(step.every * 10) / 10;
  const span = days < 1 ? `${fa(Math.round(step.every * 24))} ساعت` : `${fa(days)} روز`;
  return step.limitedBy === 'time' ? `هر ${span} (با تمام شدن اعتبار)` : `حدوداً هر ${span} (وقتی حجمش تمام شد)`;
}

export const volumeLabel = (mb: number) => gb(Math.round(mb));
