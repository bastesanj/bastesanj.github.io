import type { Package } from '../catalog';
import { budgetPlans, plan } from './index';
import type { Profile } from './types';

export type PlannerMessage =
  | { mode: 'plan'; packages: Package[]; profile: Profile }
  | { mode: 'budget'; packages: Package[]; profile: Profile; budget: number };

self.addEventListener('message', ({ data }: MessageEvent<PlannerMessage>) => {
  try {
    const result = data.mode === 'budget'
      ? budgetPlans(data.packages, data.profile, data.budget)
      : plan(data.packages, data.profile);
    self.postMessage({ result });
  } catch {
    self.postMessage({ error: 'محاسبه انجام نشد. ورودی‌ها را بررسی و دوباره تلاش کن.' });
  }
});
