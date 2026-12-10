import { finalPrice, totalMb, type Package } from '../catalog';
import { makeDemand, validRequest } from './demand';
import { offersFor, receipts, search, singleSkuPlans, type SearchState } from './search';
import type { Plan, Preference, Request, Result } from './types';

function planFor(state: SearchState, start: number, requiredMb: number, days: number,
  baseline?: { state: SearchState; label: string }): Plan {
  const purchases = receipts(state).map(({ offer, begin, expires, reserve }) => ({
    package: offer.item, activatesAt: start + Math.floor(begin) * 60_000,
    expiresAt: start + Math.floor(expires) * 60_000, priceToman: offer.cost,
    mb: offer.capacity, canReserve: reserve,
  }));
  const includedMb = purchases.reduce((sum, item) => sum + item.mb, 0);
  const amount = baseline ? baseline.state.spend - state.spend : 0;
  return {
    purchases, requiredMb, includedMb, costToman: state.spend,
    unusedMb: Math.max(0, Math.round(includedMb - state.debited)),
    monthlyToman: Math.round(state.spend / days * 30),
    effectiveTomanPerGb: Math.round(state.spend * 1024 / requiredMb),
    savings: baseline && baseline.state.spend > 0 && amount >= 0
      ? {
        amount, percent: amount * 100 / baseline.state.spend, baseline: baseline.state.spend,
        label: `${baseline.label} × ${baseline.state.count}`,
      } : null,
  };
}

function basket(plan: Plan) {
  return plan.purchases.map(p => p.package.id).sort().join(',');
}

export function optimize(packages: Package[], request: Request, beam?: number): Result {
  if (!validRequest(request)) throw new RangeError('Invalid optimization request');
  const items = packages.filter(item => request.lines.some(line => line.operator === item.operator
    && item.simTypes.includes(line.sim)) && item.kind !== 'metered'
    && (item.kind !== 'promo' || request.confirmedIds?.includes(item.id))
    && (item.status === 'active' || item.status === 'personal' && request.confirmedIds?.includes(item.id)));
  const demand = makeDemand(request, items);
  const groups = request.mixLines ? [items] : request.lines.map(line => items.filter(p => p.operator === line.operator));
  const width = beam ?? (request.days > 180 ? 4 : request.days > 60 ? 8 : 14);
  const offers = groups.map(offersFor);
  const solutions = offers.map(offers => {
    return offers.length ? search(offers, demand.slots, request.budgetToman, width)
      : { done: [], examined: 0, pruned: false };
  });
  const eligibleBaselines = offers.flatMap(offers => singleSkuPlans(offers, demand.slots));
  const feasibleSingleSku = eligibleBaselines.filter(({ state }) => state.spend <= (request.budgetToman ?? Infinity));
  const allStates = [...solutions.flatMap(solution => solution.done), ...feasibleSingleSku.map(({ state }) => state)];
  const examined = solutions.reduce((sum, solution) => sum + solution.examined, 0);
  const pruned = solutions.some(solution => solution.pruned);
  const globals = { examined, pruned, requiredMb: demand.total, days: request.days };
  if (!allStates.length) return { ...globals, plans: [] };
  const singlePurchase = eligibleBaselines.filter(baseline => baseline.state.count === 1);
  const baseline = (singlePurchase.length ? singlePurchase : eligibleBaselines)
    .sort((a, b) => a.state.spend - b.state.spend)[0];
  const plans = [...new Map(allStates.map(state => {
    const plan = planFor(state, demand.start, demand.total, request.days, baseline);
    return [basket(plan), plan] as const;
  })).values()].sort((a, b) => a.costToman - b.costToman || a.purchases.length - b.purchases.length || a.unusedMb - b.unusedMb);
  const economy = plans[0];
  const convenience = [...plans].sort((a, b) => a.purchases.length - b.purchases.length || a.costToman - b.costToman)[0];
  const result: Result['plans'] = [{ kind: 'economy', plan: economy }];
  if (convenience.purchases.length < economy.purchases.length) {
    result.push({ kind: 'convenience', plan: convenience });
    const costGap = Math.max(1, convenience.costToman - economy.costToman);
    const purchaseGap = economy.purchases.length - convenience.purchases.length;
    const balanced = plans.filter(plan => plan.costToman < convenience.costToman
      && plan.purchases.length > convenience.purchases.length && plan.purchases.length < economy.purchases.length)
      .map(plan => ({ plan, distance: Math.hypot(
        (plan.costToman - economy.costToman) / costGap,
        (plan.purchases.length - convenience.purchases.length) / purchaseGap,
      ) })).sort((a, b) => a.distance - b.distance)[0];
    if (balanced) result.push({ kind: 'balanced', plan: balanced.plan });
  }
  return { ...globals, plans: result };
}

export const resultLabels: Record<Preference, string> = {
  economy: 'اقتصادی‌ترین', convenience: 'کمترین دفعات خرید', balanced: 'متعادل',
};

export function bestUnderBudget(packages: Package[], request: Request) {
  if (!request.budgetToman) throw new RangeError('A budget is required');
  const budget = request.budgetToman;
  const bestRate = Math.min(...packages.flatMap(item => {
    const price = finalPrice(item);
    const volume = totalMb(item);
    return price === null || !volume ? [] : [price * 1024 / volume];
  }));
  let min = 0;
  let max = Math.min(10000, Math.floor(10 * budget / bestRate + 1e-9) / 10);
  if (max < 0.1) return undefined;
  const upper = optimize(packages, { ...request, monthlyGb: max }, 6).plans[0];
  if (upper) return upper.plan;
  let best: Plan | undefined;
  for (let i = 0; i < 12; i++) {
    const guess = Math.round((min + max) / 2 * 10) / 10;
    if (guess < 0.1 || guess <= min || guess >= max) break;
    const result = optimize(packages, { ...request, monthlyGb: guess }, 6).plans[0];
    if (result) {
      best = result.plan;
      min = guess;
    } else max = guess;
  }
  return best;
}
