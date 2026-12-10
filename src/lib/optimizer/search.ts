import { finalPrice, totalMb, type Package, type Quota } from '../catalog';
import { DAY, permits, type Slot } from './demand';

type Offer = { item: Package; cost: number; minutes: number; timed: boolean; capacity: number; limit: number };
type Stock = { offer: Offer; remaining: number[]; begin: number; expires: number; reserve: boolean };
type Receipt = { stock: Stock; previous: Receipt | null };
type State = {
  slot: number;
  left: number;
  active: Stock[];
  limited: Record<string, number>;
  head: Receipt | null;
  spend: number;
  count: number;
  debited: number;
  skipUntil: number;
  optional: boolean;
};
type Search = { done: State[]; examined: number; pruned: boolean };
const EPSILON = 0.000001;
const minuteOf = (slot: Slot, left: number) => slot.start + (slot.end - slot.start) * (1 - left / slot.mb);

export function offersFor(packages: Package[]) {
  return packages.flatMap(item => {
    const cost = finalPrice(item);
    if (cost === null || !item.durationDays || !item.quotas.length) return [];
    const capacity = item.fairUse ? Math.min(totalMb(item), item.fairUse.mb) : totalMb(item);
    return [{
      item, cost, capacity, minutes: item.durationDays * DAY,
      timed: item.quotas.every(quota => !!quota.hours),
      limit: item.rules.repeatable === true ? item.rules.maxPurchases ?? Infinity : 1,
    }];
  });
}

function supports(source: Offer, other: Offer) {
  const policy = source.item.rules.overlap;
  return policy === 'all' || (policy === 'timed' && other.timed) || (policy === 'regular' && !other.timed);
}

function canBuy(offer: Offer, state: State) {
  if ((state.limited[offer.item.id] ?? 0) >= offer.limit) return false;
  return state.active.every(({ offer: existing }) => {
    if (offer.item.operator !== existing.item.operator) return true;
    return supports(offer, existing) && supports(existing, offer);
  });
}

function holdsAfterCap(stock: Stock) {
  const policy = stock.offer.item.fairUse;
  return policy !== null && policy.after !== 'stop';
}

function withPurchase(state: State, offer: Offer, slot: Slot): State {
  const begin = minuteOf(slot, state.left);
  const reserve = offer.item.rules.reservable === true && state.head !== null
    && state.head.stock.offer.item.operator === offer.item.operator
    && state.head.stock.offer.item.rules.reservable === true
    && !state.active.some(stock => stock.offer.item.operator === offer.item.operator);
  const stock: Stock = {
    offer, begin, expires: begin + offer.minutes, reserve,
    remaining: offer.item.quotas.map((quota, index) => {
      const policy = offer.item.fairUse;
      return policy && index === 0 ? Math.min(policy.mb, quota.mb) : quota.mb;
    }),
  };
  return {
    ...state, active: [...state.active, stock], spend: state.spend + offer.cost,
    head: { stock, previous: state.head }, count: state.count + 1,
    limited: Number.isFinite(offer.limit)
      ? { ...state.limited, [offer.item.id]: (state.limited[offer.item.id] ?? 0) + 1 }
      : state.limited,
  };
}

function candidates(state: State, slot: Slot, minute: number) {
  const blocked = new Set(state.active.filter(stock => holdsAfterCap(stock)
    && stock.remaining.every(value => value <= EPSILON)
    && stock.offer.item.quotas.some(quota => permits(quota, minute, slot.domestic)))
    .map(stock => stock.offer.item.operator));
  return state.active.flatMap((stock, stockIndex) => {
    if (blocked.has(stock.offer.item.operator)) return [];
    return stock.offer.item.quotas.flatMap((quota, quotaIndex) =>
      stock.remaining[quotaIndex] > EPSILON && permits(quota, minute, slot.domestic)
        ? [{ stock, stockIndex, quota, quotaIndex }] : []);
  }).sort((a, b) => Number(!a.quota.hours) - Number(!b.quota.hours)
    || a.stock.offer.item.rules.priority - b.stock.offer.item.rules.priority
    || a.stock.expires - b.stock.expires
    || (a.stock.offer.item.id < b.stock.offer.item.id ? -1 : Number(a.stock.offer.item.id !== b.stock.offer.item.id)));
}

function consumeRate(quota: Quota, slot: Slot) {
  return slot.domestic ? quota.domesticPermille / 1000 : 1;
}

function advance(state: State, slots: Slot[], timed: Offer[]): State {
  const active = state.active.map(stock => ({ ...stock, remaining: [...stock.remaining] }));
  state = { ...state, active, optional: false };
  while (state.slot < slots.length) {
    const slot = slots[state.slot];
    const minute = minuteOf(slot, state.left);
    for (let index = active.length - 1; index >= 0; index--) {
      const stock = active[index];
      if (stock.expires <= minute + EPSILON
        || (!holdsAfterCap(stock) && stock.remaining.every(value => value <= EPSILON))) active.splice(index, 1);
    }

    const usable = candidates(state, slot, minute);
    const optional = usable.length > 0 && minute >= state.skipUntil
      && !usable.some(entry => !!entry.quota.hours)
      && timed.some(offer => canBuy(offer, state) && offer.item.quotas.some(q => permits(q, minute, slot.domestic)));
    if (optional) return { ...state, optional: true };

    const entry = usable[0];
    if (!entry) return state;
    const { stock, quotaIndex, quota } = entry;
    const untilExpiry = state.left * Math.min(1, (stock.expires - minute) / (slot.end - minute));
    const untilDepleted = stock.remaining[quotaIndex] / consumeRate(quota, slot);
    const used = Math.min(untilExpiry, untilDepleted);
    stock.remaining[quotaIndex] -= used * consumeRate(quota, slot);
    state.left -= used;
    state.debited += used * consumeRate(quota, slot);
    if (state.left <= EPSILON) {
      state.slot++;
      state.left = slots[state.slot]?.mb ?? 0;
    }
  }
  return state;
}

const initial = (slots: Slot[]): State => ({
  slot: 0, left: slots[0]?.mb ?? 0, active: [], limited: {}, head: null,
  spend: 0, count: 0, debited: 0, skipUntil: 0, optional: false,
});
const finalists = (a: State, b: State) => a.spend - b.spend || a.count - b.count;
const byPurchases = (a: State, b: State) => a.count - b.count || a.spend - b.spend;

function key(state: State) {
  const stable = (value: number) => Math.round(value * 10);
  const stock = state.active.map(({ offer, expires, remaining }) =>
    `${offer.item.id}:${stable(expires)}:${remaining.map(stable).join(',')}`).sort();
  const limits = Object.entries(state.limited).sort().map(([id, used]) => `${id}:${used}`);
  return [stable(state.left), state.skipUntil, state.count, ...stock, ...limits].join('|');
}

function eligible(offer: Offer, slot: Slot, minute: number) {
  return offer.item.quotas.some(quota => permits(quota, minute, slot.domestic));
}

export function search(offers: Offer[], slots: Slot[], budget = Infinity, beam = 14): Search {
  const queues: State[][] = Array.from({ length: slots.length + 1 }, () => []);
  const timed = offers.filter(offer => offer.timed);
  const largest = Math.max(1, ...offers.map(offer => offer.capacity));
  const bestRate = Math.min(...offers.map(offer => offer.cost / offer.capacity));
  let examined = 0;
  let pruned = false;
  const stash = (state: State) => queues[state.slot].push(state);
  stash(initial(slots));
  const demandBehind = [0];
  for (const slot of slots) demandBehind.push(demandBehind.at(-1)! + slot.mb);
  for (let i = 0; i < slots.length; i++) {
    const queue = queues[i];
    if (!queue.length) continue;
    const slot = slots[i];
    const seen = new Map<string, number>();
    const estimated = (state: State) => {
      const used = demandBehind[i + 1] - state.left;
      const usefulStock = state.active.reduce((sum, stock) => sum
        + 0.45 * Math.min(stock.remaining.reduce((a, b) => a + b, 0),
          Math.max(0, stock.expires - minuteOf(slot, state.left)) * demandBehind.at(-1)! / slots.at(-1)!.end), 0);
      return state.spend - (used + usefulStock) * bestRate;
    };
    const affordability = (a: State, b: State) => estimated(a) - estimated(b) || a.count - b.count;
    const ease = (a: State, b: State) => a.count - b.count || affordability(a, b);
    // All transitions consume traffic, or skip an optional opportunity. Same-slot
    // transitions allow multiple purchases when a package runs out mid-window.
    const maxRounds = Math.min(160, 3 + Math.ceil(slot.mb / largest) * 3 + beam);
    for (let round = 0; queue.length && round < maxRounds; round++) {
      const unique = new Map<string, State>();
      for (const state of queue.splice(0)) {
        const id = key(state);
        if (state.spend >= (seen.get(id) ?? Infinity)) continue;
        seen.set(id, state.spend);
        unique.set(id, state);
      }
      const states = [...unique.values()];
      const selected = new Set([
        ...states.sort(affordability).slice(0, beam),
        ...states.sort(ease).slice(0, Math.max(2, Math.ceil(beam / 3))),
      ]);
      pruned ||= selected.size < states.length;
      for (const state of selected) {
        const time = minuteOf(slot, state.left);
        if (state.optional) {
          stash(advance({ ...state, skipUntil: (Math.floor(time / DAY) + 7) * DAY }, slots, timed));
        }
        for (const offer of state.optional ? timed : offers) {
          if (state.spend + offer.cost > budget || !eligible(offer, slot, time) || !canBuy(offer, state)) continue;
          examined++;
          const next = advance(withPurchase(state, offer, slot), slots, timed);
          // A blocked or lower-priority package may have consumed nothing.
          if (next.slot !== state.slot || next.left < state.left - EPSILON) stash(next);
        }
      }
    }
    pruned ||= queue.length > 0;
    queues[i] = [];
  }
  const complete = queues.at(-1)!;
  const done = new Set([...complete.sort(finalists).slice(0, 20), ...complete.sort(byPurchases).slice(0, 20)]);
  return { done: [...done], examined, pruned };
}

export type SearchState = State;

export function uniformBaseline(offers: Offer[], slots: Slot[]) {
  const plans: { state: State; label: string }[] = [];
  for (const offer of offers.filter(row => row.item.kind === 'regular'
    && row.item.status === 'active' && row.item.quotas.every(quota => !quota.hours))) {
    let state = initial(slots);
    while (state.slot < slots.length && state.count < 2000 && canBuy(offer, state)) {
      const next = advance(withPurchase(state, offer, slots[state.slot]), slots, []);
      if (next.slot === state.slot && next.left >= state.left - EPSILON) break;
      state = next;
    }
    if (state.slot === slots.length) plans.push({ state, label: offer.item.name });
  }
  const singles = plans.filter(({ state }) => state.count === 1);
  return (singles.length ? singles : plans).sort((a, b) => finalists(a.state, b.state))[0];
}

export function receipts(state: State) {
  const stocks: Stock[] = [];
  for (let receipt = state.head; receipt; receipt = receipt.previous) stocks.push(receipt.stock);
  return stocks.reverse();
}
