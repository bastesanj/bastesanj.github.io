import OptimizerWorker from './optimizer/worker?worker';
import type { Package } from './catalog';
import type { Plan, Request, Result } from './optimizer/types';

export function runOptimizer<T extends Result | Plan | undefined>(
  mode: 'optimize' | 'budget', packages: Package[], request: Request,
) {
  const worker = new OptimizerWorker();
  const promise = new Promise<T>((resolve, reject) => {
    worker.addEventListener('message', ({ data }: MessageEvent<{ result: T; error?: string }>) => {
      worker.terminate();
      if (data.error) reject(new Error(data.error));
      else resolve(data.result);
    }, { once: true });
    worker.addEventListener('error', () => {
      worker.terminate();
      reject(new Error('مرورگر نتوانست محاسبه را اجرا کند.'));
    }, { once: true });
    worker.postMessage({ mode, packages, request });
  });
  return { promise, cancel: () => worker.terminate() };
}
