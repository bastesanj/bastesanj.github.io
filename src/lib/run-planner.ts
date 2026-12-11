import PlannerWorker from './planner/worker?worker';
import plannerUrl from './planner/worker?worker&url';
import type { BudgetRow } from './planner/index';
import type { PlannerMessage } from './planner/worker';
import type { Result } from './planner/types';

// The worker file is only downloaded when a plan is computed. Hand its address to the service worker as soon as a
// page that can plan opens, so a visitor who opened it once can still compute plans offline.
if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
  navigator.serviceWorker.ready
    .then(registration => registration.active?.postMessage({ type: 'cache-loaded', urls: [new URL(plannerUrl, location.href).href] }))
    .catch(() => {});
}

type Output<M extends PlannerMessage['mode']> = M extends 'budget' ? BudgetRow[] : Result;

/** Runs the planner in a worker so the page stays responsive. */
export function runPlanner<M extends PlannerMessage['mode']>(message: Extract<PlannerMessage, { mode: M }>) {
  const worker = new PlannerWorker();
  const promise = new Promise<Output<M>>((resolve, reject) => {
    worker.addEventListener('message', ({ data }: MessageEvent<{ result: Output<M>; error?: string }>) => {
      worker.terminate();
      if (data.error) reject(new Error(data.error));
      else resolve(data.result);
    }, { once: true });
    worker.addEventListener('error', () => {
      worker.terminate();
      reject(new Error('مرورگر نتوانست محاسبه را اجرا کند.'));
    }, { once: true });
    worker.postMessage(message);
  });
  return { promise, cancel: () => worker.terminate() };
}
