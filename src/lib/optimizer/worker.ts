import type { Package } from '../catalog';
import { bestUnderBudget, optimize } from './index';
import type { Request } from './types';

interface Message {
  mode: 'optimize' | 'budget';
  packages: Package[];
  request: Request;
}

self.addEventListener('message', ({ data }: MessageEvent<Message>) => {
  try {
    const result = data.mode === 'budget'
      ? bestUnderBudget(data.packages, data.request)
      : optimize(data.packages, data.request);
    self.postMessage({ result });
  } catch {
    self.postMessage({ error: 'محاسبه انجام نشد. ورودی‌ها را بررسی و دوباره تلاش کنید.' });
  }
});
