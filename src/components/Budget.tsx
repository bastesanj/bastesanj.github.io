import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { operators, type Operator, type Package, type Sim } from '../lib/catalog';
import { arNumber, fa, toman, tomorrow } from '../lib/format';
import type { BudgetRow } from '../lib/planner/index';
import { runPlanner } from '../lib/run-planner';
import PlanView from './PlanView';

const ids = Object.keys(operators) as Operator[];

export default function Budget({ packages }: { packages: Package[] }) {
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const [budget, setBudget] = useState('');
  const [operator, setOperator] = useState<Operator | 'any'>('any');
  const [sim, setSim] = useState<Sim>('prepaid');
  const [days, setDays] = useState(30);
  const [rows, setRows] = useState<BudgetRow[]>();
  const [status, setStatus] = useState('');
  const [pending, setPending] = useState(false);
  const task = useRef<ReturnType<typeof runPlanner<'budget'>> | null>(null);

  useEffect(() => () => task.current?.cancel(), []);

  function calculate() {
    const amount = Number(arNumber(budget));
    if (!Number.isSafeInteger(amount) || amount < 1000 || amount > 100_000_000) {
      setStatus('یک مبلغ ماهانه معتبر به تومان وارد کن؛ دست‌کم ۱٬۰۰۰ تومان.');
      return;
    }
    const list = operator === 'any' ? ids : [operator];
    setPending(true);
    setRows(undefined);
    setStatus('در حال محاسبه…');
    try {
      task.current = runPlanner<'budget'>({
        mode: 'budget', packages, budget: amount, profile: {
          operators: list, sims: Object.fromEntries(list.map(op => [op, sim])), monthlyGb: 1, days,
          nightShare: 0, morningShare: 0, domesticShare: 0,
        },
      });
      task.current.promise.then(data => {
        setRows(data);
        setStatus(data.some(row => row.plan) ? '' : 'با این بودجه و نوع سیم‌کارت، بسته‌ای در داده‌های گیگ‌یار پیدا نشد.');
      }).catch((error: Error) => setStatus(error.message)).finally(() => {
        task.current = null;
        setPending(false);
      });
    } catch {
      setStatus('مرورگر نتوانست محاسبه را اجرا کند.');
      setPending(false);
    }
  }

  const found = rows?.filter(row => row.plan && row.gb !== null) ?? [];
  return <>
    <form onSubmit={event => { event.preventDefault(); calculate(); }}>
      <fieldset disabled={!ready || pending} className="form-grid">
        <label>بودجه ماهانه (تومان)<input inputMode="numeric" maxLength={15} type="text" value={budget} onChange={event => setBudget(event.currentTarget.value)} /></label>
        <label>اپراتور<select value={operator} onChange={event => setOperator(event.currentTarget.value as Operator | 'any')}>
          <option value="any">مقایسه همه اپراتورها</option>{ids.map(id => <option key={id} value={id}>{operators[id].name}</option>)}</select></label>
        <label>نوع سیم‌کارت<select value={sim} onChange={event => setSim(event.currentTarget.value as Sim)}>
          <option value="prepaid">اعتباری</option><option value="postpaid">دائمی</option><option value="data">دیتا یا مودم</option></select></label>
        <label>مدت<select value={days} onChange={event => setDays(Number(event.currentTarget.value))}>
          <option value={30}>یک ماه</option><option value={90}>سه ماه</option><option value={365}>یک سال</option></select></label>
      </fieldset>
      {pending ? <button type="button" className="button button-secondary" onClick={() => {
        task.current?.cancel(); task.current = null; setPending(false); setStatus('محاسبه لغو شد.');
      }}>لغو محاسبه</button> : <button type="submit" disabled={!ready} className="button">چقدر اینترنت می‌شود خرید؟</button>}
    </form>
    {status && <p className="notice" role="status">{status}</p>}
    {found.length > 0 && <div className="budget-results" role="status">
      <ul className="budget-list">
        {found.map((row, index) => <li key={row.operator}>
          <span className="operator-tag" style={{ '--operator': operators[row.operator].color } as CSSProperties}>{operators[row.operator].name}</span>
          <strong>حدود {fa(row.gb!)} گیگ در ماه</strong>
          <span>{toman(row.plan!.monthly)} در ماه{index === 0 && found.length > 1 && ' · بیشترین حجم با این بودجه'}</span>
          <details><summary>برنامه خرید</summary><PlanView plan={row.plan!} baseline={null} start={tomorrow()} /></details>
        </li>)}
      </ul>
      {rows!.filter(row => !row.plan).map(row => <p key={row.operator} className="table-note">
        {operators[row.operator].name}: با این بودجه بسته مناسبی پیدا نشد.</p>)}
      {days > 30 && <p className="table-note">برای {fa(days)} روز حساب شده؛ بسته‌های بلندمدت را یک‌جا می‌خری ولی میانگین ماهانه‌اش در بودجه است.</p>}
    </div>}
  </>;
}
