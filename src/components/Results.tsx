import { useState, type CSSProperties } from 'react';
import { finalPrice, operators, simLabel, type Operator } from '../lib/catalog';
import { fa, gb, toman } from '../lib/format';
import { choices, resultLabels, warnings } from '../lib/planner/index';
import type { OperatorResult, Preference, Profile, Result, Verdict } from '../lib/planner/types';
import PlanView from './PlanView';

const kindCopy: Record<Preference, string> = {
  balanced: 'هزینه نزدیک به کمترین مقدار، بدون خریدهای پشت سر هم.',
  cheap: 'کمترین هزینه ممکن برای مصرفت، به شرط اینکه دفعات خرید بیشتر برایت مهم نباشد.',
  easy: 'کمترین دفعات خرید، با حداکثر ۲۵٪ هزینه بیشتر از ارزان‌ترین برنامه.',
};
const verdictLabel: Record<Verdict, string> = {
  best: 'بهترین', good: 'خوب', fair: 'معمولی', avoid: 'نخر', partial: 'ساعت خاص',
};
const lastsLabel = (days: number) => days < 1 ? `${fa(Math.round(days * 24))} ساعت` : `${fa(Math.round(days * 10) / 10)} روز`;
const tag = (op: Operator) => <span className="operator-tag" style={{ '--operator': operators[op].color } as CSSProperties}>{operators[op].name}</span>;

function difference(base: number, value: number) {
  const delta = value - base;
  if (Math.abs(delta) < 1) return 'هم‌قیمت';
  return `${toman(Math.abs(delta))} ${delta > 0 ? 'بیشتر' : 'کمتر'}`;
}

function OperatorPlans({ data, profile, start, preference }: {
  data: OperatorResult; profile: Profile; start: string; preference: Preference;
}) {
  const list = choices(data);
  const [kind, setKind] = useState<Preference>(list.some(item => item.kind === preference) ? preference : 'balanced');
  const selected = list.find(item => item.kind === kind) ?? list[0];
  const warned = warnings(data, profile);
  const picks = data.ranking.filter(row => row.verdict === 'best' || row.verdict === 'good').slice(0, 4);
  const name = operators[data.operator].name;
  if (!selected) {
    return <p className="notice">برای {gb(profile.monthlyGb * 1024)} در ماه روی سیم‌کارت {simLabel[data.sim]} {name}، بسته مناسبی در داده‌های گیگ‌یار نیست.
      {data.sim === 'data' && ' بسته‌های سیم‌کارت دیتا فعلاً فقط برای رایتل ثبت شده‌اند.'}</p>;
  }
  const recommended = list[0].plan;
  return <>
    {list.length > 1 && <div className="quiz-actions result-tabs" role="group" aria-label="نوع برنامه">
      {list.map(item => <button key={item.kind} type="button" aria-pressed={item.kind === selected.kind}
        className={item.kind === selected.kind ? 'button button-small' : 'button button-secondary button-small'}
        onClick={() => setKind(item.kind)}>{resultLabels[item.kind]}
        {item.kind !== 'balanced' && <small>{difference(recommended.cost, item.plan.cost)} · {fa(item.plan.occasions)} خرید</small>}
      </button>)}
    </div>}
    <h3 className="plan-title">{resultLabels[selected.kind]} برای {name}</h3>
    <p>{kindCopy[selected.kind]}</p>
    {selected.plan.overBudget && <p className="notice">این برنامه از سقف ماهانه‌ای که گفتی ({toman(profile.budget!)}) بیشتر است.
      {data.budgetGb ? ` با این بودجه روی ${name} حدود ${fa(data.budgetGb)} گیگ در ماه می‌شود خرید.` : ' با این بودجه برنامه‌ای پیدا نشد.'}</p>}
    <PlanView key={`${data.operator}-${selected.kind}`} plan={selected.plan} baseline={data.baseline} start={start} />
    {warned.length > 0 && <section className="avoid" aria-labelledby={`avoid-${data.operator}`}>
      <h3 id={`avoid-${data.operator}`}>این بسته‌ها را برای مصرفت نخر</h3>
      <ul>{warned.map(row => <li key={row.pkg.id}>
        <strong>{row.pkg.name}</strong> <span>{toman(finalPrice(row.pkg) ?? 0)}</span>
        <p>{row.reason}</p>
      </li>)}</ul>
    </section>}
    {picks.length > 0 && <section className="picks-for-you">
      <h3>اگر بخواهی همیشه یک بسته بخری</h3>
      <ul>{picks.map(row => <li key={row.pkg.id}>
        <strong>{row.pkg.name}</strong> <span>ماهانه حدود {toman(row.monthly!)} · هر خرید {lastsLabel(row.lasts!)}</span>
      </li>)}</ul>
    </section>}
    <details className="ranking">
      <summary>همه بسته‌های {name} برای مصرف تو</summary>
      <div className="table-scroll" role="region" aria-label={`رتبه بسته‌های ${name}`} tabIndex={0}>
        <table>
          <thead><tr><th scope="col">بسته</th><th scope="col">نتیجه</th><th scope="col">هزینه ماهانه برای تو</th><th scope="col">توضیح</th></tr></thead>
          <tbody>{data.ranking.map(row => <tr key={row.pkg.id}>
            <th scope="row">{row.pkg.name}<small>{toman(finalPrice(row.pkg) ?? 0)} · {fa(row.pkg.durationDays ?? 0)} روز</small></th>
            <td><span className={`verdict verdict-${row.verdict}`}>{verdictLabel[row.verdict]}</span></td>
            <td>{row.monthly !== null ? <>{toman(row.monthly)}<small>هر خرید {lastsLabel(row.lasts!)}</small></> : '—'}</td>
            <td>{row.reason}</td>
          </tr>)}</tbody>
        </table>
      </div>
    </details>
  </>;
}

export default function Results({ result, profile, start, preference }: {
  result: Result; profile: Profile; start: string; preference: Preference;
}) {
  const ranked = result.order.map(op => result.operators.find(item => item.operator === op)!);
  const missing = result.operators.filter(item => !item.balanced);
  const [operator, setOperator] = useState<Operator>(ranked[0]?.operator ?? result.operators[0].operator);
  const current = result.operators.find(item => item.operator === operator)!;
  return <>
    {result.operators.length > 1 && <section aria-labelledby="compare-title">
      <h3 id="compare-title">مقایسه اپراتورها برای مصرف تو</h3>
      <div className="table-scroll" role="region" aria-label="مقایسه اپراتورها" tabIndex={0}>
        <table className="compare-table">
          <thead><tr><th scope="col">اپراتور</th><th scope="col">هزینه ماهانه</th><th scope="col">دفعات خرید</th></tr></thead>
          <tbody>
            {ranked.map((item, index) => <tr key={item.operator} className={item.operator === operator ? 'is-current' : undefined}>
              <th scope="row"><button type="button" className="operator-switch" aria-pressed={item.operator === operator}
                onClick={() => setOperator(item.operator)}>{tag(item.operator)}</button>{index === 0 && <small>به‌صرفه‌ترین برای تو</small>}</th>
              <td>{toman(item.balanced!.monthly)}</td>
              <td>{fa(item.balanced!.occasions)} بار</td>
            </tr>)}
            {missing.map(item => <tr key={item.operator}>
              <th scope="row">{tag(item.operator)}</th>
              <td colSpan={2}>بسته‌ای برای سیم‌کارت {simLabel[item.sim]} این اپراتور در داده‌ها نیست.</td>
            </tr>)}
          </tbody>
        </table>
      </div>
      <p className="table-note">برای دیدن برنامه هر اپراتور روی نامش بزن. هزینه‌ها مال «پیشنهاد گیگ‌یار» هر اپراتور است.</p>
    </section>}
    <OperatorPlans key={operator} data={current} profile={profile} start={start} preference={preference} />
  </>;
}
