import type { Operator, Package, Sim } from '../catalog';

/** Which of the computed plans to show first. */
export type Preference = 'cheap' | 'balanced' | 'easy';

/** A user's usage profile. Shares are fractions of the total monthly usage. */
export type Profile = {
  operators: Operator[];
  sims: Partial<Record<Operator, Sim>>;
  monthlyGb: number;
  days: number;
  /** Share of usage that happens (or can be moved) to 02:00–07:00. */
  nightShare: number;
  /** Share of usage that happens in 07:00–12:00. */
  morningShare: number;
  /** Share of traffic going to domestic services billed at a reduced rate. */
  domesticShare: number;
  /** Optional ceiling for the average monthly cost, in toman. */
  budget?: number;
};

/** One purchase occasion: a package, or two packages bought together. */
export type Purchase = {
  pkgs: Package[];
  price: number;
  /** Day offset from the start of the plan. */
  start: number;
  /** Day offset when the next purchase on the same track is due. */
  end: number;
  /** Day offset when the validity runs out. */
  expires: number;
  role: 'main' | 'window';
  /** Usage (MB) this purchase covers inside the planning period. */
  usedMb: number;
  /** Volume that expires unused inside the planning period. */
  wastedMb: number;
  /** Volume still valid after the planning period ends. */
  leftoverMb: number;
  limitedBy: 'volume' | 'time';
};

/** A run of identical purchases, used to describe a plan as a routine. */
export type Step = {
  pkgs: Package[];
  count: number;
  /** Days between purchases in this run. */
  every: number;
  firstDay: number;
  role: 'main' | 'window';
  price: number;
  limitedBy: 'volume' | 'time';
};

export type Plan = {
  operator: Operator;
  purchases: Purchase[];
  steps: Step[];
  cost: number;
  /** Distinct purchase moments; packages bought together count once. */
  occasions: number;
  monthly: number;
  perGb: number;
  demandMb: number;
  days: number;
  wastedMb: number;
  leftoverMb: number;
  overBudget: boolean;
};

export type Baseline = { pkg: Package; count: number; cost: number };

export type Verdict = 'best' | 'good' | 'fair' | 'avoid' | 'partial';

export type Ranked = {
  pkg: Package;
  /** Average monthly cost if this were the only package you bought, again and again. */
  monthly: number | null;
  /** Days one purchase lasts for this usage. */
  lasts: number | null;
  /** Purchases needed to cover the planning period with this package alone. */
  purchases: number | null;
  /** Cost per day (including the hassle of purchases) relative to the best single package. */
  ratio: number | null;
  /** A package of the same operator that is better in every respect, if any. */
  beatenBy: Package | null;
  verdict: Verdict;
  reason: string;
};

export type OperatorResult = {
  operator: Operator;
  sim: Sim;
  cheap: Plan | null;
  balanced: Plan | null;
  easy: Plan | null;
  baseline: Baseline | null;
  ranking: Ranked[];
  /** Usage per month the budget can cover on this operator, when a budget is set. */
  budgetGb: number | null;
};

export type Result = {
  demandMb: number;
  days: number;
  monthlyGb: number;
  operators: OperatorResult[];
  /** Operators with a plan, cheapest recommended plan first. */
  order: Operator[];
};
