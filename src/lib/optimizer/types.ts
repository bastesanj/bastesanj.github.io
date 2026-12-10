import type { Operator, Package, Sim } from '../catalog';

export type Usage = 'uniform' | 'morning' | 'evening' | 'night' | 'scheduled';
export type Preference = 'economy' | 'convenience' | 'balanced';
export type Line = { operator: Operator; sim: Sim };
export type Request = {
  lines: Line[];
  mixLines: boolean;
  monthlyGb: number;
  days: number;
  startDate: string;
  usage: Usage;
  shiftPercent: number;
  domesticPercent: number;
  budgetToman?: number;
  confirmedIds?: string[];
};
export type Purchase = {
  package: Package;
  activatesAt: number;
  expiresAt: number;
  priceToman: number;
  mb: number;
  canReserve: boolean;
};
export type Plan = {
  purchases: Purchase[];
  costToman: number;
  requiredMb: number;
  includedMb: number;
  unusedMb: number;
  monthlyToman: number;
  effectiveTomanPerGb: number;
  savings: { amount: number; percent: number; baseline: number; label: string } | null;
};
export type Result = {
  plans: { kind: Preference; plan: Plan }[];
  examined: number;
  pruned: boolean;
  requiredMb: number;
  days: number;
};
