import { useEffect, useRef, useState } from 'react';
import { operators, type Operator, type Package, type Sim } from '../lib/catalog';
import { arNumber, gb, toman, tomorrow } from '../lib/format';
import { runOptimizer } from '../lib/run-optimizer';
import type { Plan } from '../lib/optimizer/types';
import PlanView from './PlanView';

export default function Budget({ packages }: { packages: Package[] }) {
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const [budget, setBudget] = useState('');
  const [operator, setOperator] = useState<Operator | 'any'>('any');
  const [sim, setSim] = useState<Sim>('prepaid');
  const [result, setResult] = useState<Plan>();
  const [status, setStatus] = useState('');
  const [pending, setPending] = useState(false);
  const task = useRef<ReturnType<typeof runOptimizer<Plan | undefined>> | null>(null);

  useEffect(() => () => task.current?.cancel(), []);

  function calculate() {
    const amount = Number(arNumber(budget));
    if (!Number.isSafeInteger(amount) || amount < 1 || amount > 100_000_000) {
      setStatus('یک مبلغ معتبر به تومان وارد کن.');
      return;
    }
    setPending(true);
    setResult(undefined);
    setStatus('در حال محاسبه…');
    const ids = operator === 'any' ? Object.keys(operators) as Operator[] : [operator];
    try {
      task.current = runOptimizer<Plan | undefined>('budget', packages, {
        lines: ids.map(op => ({ operator: op, sim })), mixLines: false, startDate: tomorrow(),
        monthlyGb: 1, days: 30, usage: 'uniform', domesticPercent: 0, shiftPercent: 0, budgetToman: amount,
      });
      task.current.promise.then(data => {
        setResult(data);
        setStatus(data ? `${gb(data.requiredMb)} برای ۳۰ روز به هزینه ${toman(data.costToman)} پیدا شد.`
          : 'در این بودجه و با داده فعلی برنامه‌ای پیدا نشد.');
      }).catch((error: Error) => setStatus(error.message)).finally(() => {
        task.current = null;
        setPending(false);
      });
    } catch {
      setStatus('مرورگر نتوانست محاسبه را اجرا کند.');
      setPending(false);
    }
  }

  return <>
    <form onSubmit={event => { event.preventDefault(); calculate(); }}>
      <fieldset disabled={!ready || pending} className="form-grid">
        <label>بودجه به تومان<input inputMode="numeric" maxLength={15} type="text" value={budget} onChange={event => setBudget(event.currentTarget.value)} /></label>
        <label>اپراتور<select value={operator} onChange={event => setOperator(event.currentTarget.value as Operator | 'any')}>
          <option value="any">مقایسه اپراتورها</option>{Object.entries(operators).map(([id, op]) => <option key={id} value={id}>{op.name}</option>)}</select></label>
        <label>نوع سیم‌کارت<select value={sim} onChange={event => setSim(event.currentTarget.value as Sim)}>
          <option value="prepaid">اعتباری</option><option value="postpaid">دائمی</option><option value="data">دیتا</option></select></label>
      </fieldset>
      {pending ? <button type="button" className="button button-secondary" onClick={() => {
        task.current?.cancel(); setPending(false); setStatus('محاسبه لغو شد.');
      }}>لغو محاسبه</button> : <button type="submit" disabled={!ready} className="button">محاسبه قدرت خرید</button>}
    </form>
    {status && <p className="notice" role="status">{status}</p>}
    {result && <details><summary>نمایش برنامه خرید</summary><PlanView plan={result} days={30} /></details>}
  </>;
}
