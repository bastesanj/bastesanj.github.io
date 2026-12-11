import catalog from '../../data/catalog.json';
import programsData from '../../data/programs.json';
import { finalPrice, operators, totalMb, type History, type Operator, type OperatorState, type Package, type Program } from './catalog';
import { dominated } from './planner/index';
import { persianYear } from './format';

export const packages = catalog.packages as Package[];
export const metadata = catalog.operators as Record<Operator, OperatorState>;
export const history = catalog.history as History[];
export const programs = programsData as Program[];
export const active = packages.filter(item => item.status === 'active');
/** Packages that another package of the same operator beats in volume, hours and validity for no more money. */
export const beaten = dominated(packages);
export const regular = active.filter(item => item.kind === 'regular' && finalPrice(item) !== null
  && totalMb(item) > 0 && item.quotas.every(quota => !quota.hours && quota.traffic === 'any'));
export const unitPrice = (item: Package) => {
  const price = finalPrice(item);
  const volume = totalMb(item);
  return price === null || !volume ? null : price * 1024 / volume;
};
export const byUnitPrice = (a: Package, b: Package) => (unitPrice(a) ?? Infinity) - (unitPrice(b) ?? Infinity);

export const statistics = Object.fromEntries((Object.keys(operators) as Operator[]).map(op => {
  const rows = regular.filter(item => item.operator === op);
  const values = rows.map(item => unitPrice(item)!).sort((a, b) => a - b);
  const middle = Math.floor(values.length / 2);
  return [op, {
    active: active.filter(item => item.operator === op).length,
    regular: rows.length,
    meanTomanPerGb: values.length ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length) : null,
    medianTomanPerGb: !values.length ? null : Math.round(values.length % 2
      ? values[middle] : (values[middle - 1] + values[middle]) / 2),
    cheapestId: [...rows].sort((a, b) => finalPrice(a)! - finalPrice(b)!)[0]?.id ?? null,
    bestValueId: [...rows].sort(byUnitPrice)[0]?.id ?? null,
  }];
})) as Record<Operator, {
  active: number; regular: number; meanTomanPerGb: number | null; medianTomanPerGb: number | null;
  cheapestId: string | null; bestValueId: string | null;
}>;

export const lastUpdated = Object.values(metadata).flatMap(state => state.lastSuccess ?? []).sort().at(-1);
/** Persian year of the latest successful check, for titles people search with a year (قیمت بسته اینترنت ۱۴۰۵). */
export const dataYear = persianYear(lastUpdated ?? Date.now());
export const operatorIds = Object.keys(operators) as Operator[];
