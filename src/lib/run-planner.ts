import PlannerWorker from './planner/worker?worker';
import type { BudgetRow } from './planner/index';
import type { PlannerMessage } from './planner/worker';
import type { Result } from './planner/types';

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
