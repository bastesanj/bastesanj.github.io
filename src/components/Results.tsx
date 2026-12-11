import { useState, type CSSProperties, type ReactNode } from 'react';
import { BadgePercent, CircleCheck, CircleX, Lightbulb, Trophy } from 'lucide-react';
import { finalPrice, operators, operatorStyle, simLabel, type Operator, type Program } from '../lib/catalog';
import { fa, gb, toman } from '../lib/format';
import { choices, resultLabels, warnings } from '../lib/planner/index';
import type { OperatorResult, Plan, Preference, Profile, Result, Verdict } from '../lib/planner/types';
import type { Answers } from '../lib/quiz';
import { Offer, relevantPrograms } from './Offers';
import PlanView from './PlanView';

/** A personal offer typed into the results, before it is checked and planned. */
export type OfferDraft = { gb: string; price: string; days: string; window: string; from: string; until: string; repeat: boolean };
/** The personal-offer form, owned by the quiz so a found offer is planned together with everything else. */
export type OfferForm = {
  answers: Answers;
  submit: (operator: Operator, draft: OfferDraft) => void;
  clear: () => void;
  pending: boolean;
  message: string;
};

const kindCopy: Record<Preference, string> = {
  balanced: 'تقریباً به ارزانی ارزان‌ترین راه، ولی بدون خریدهای پشت سر هم.',
  cheap: 'کمترین پولی که برای این مصرف می‌دهی؛ فقط باید چند بار بیشتر بسته بخری.',
  easy: 'کمترین دفعات خرید، با حداکثر ۲۵٪ هزینه بیشتر از ارزان‌ترین راه.',
};
const verdictLabel: Record<Verdict, string> = {
  best: 'بهترین', good: 'خوب', fair: 'معمولی', avoid: 'نخر', partial: 'ساعت خاص',
};
const lastsLabel = (days: number) => days < 1 ? `${fa(Math.round(days * 24))} ساعت` : `${fa(Math.round(days * 10) / 10)} روز`;
const color = (op: Operator) => operatorStyle(op) as CSSProperties;
const tag = (op: Operator) => <span className="operator-tag" style={color(op)}>{operators[op].name}</span>;

function difference(base: number, value: number) {
  const delta = value - base;
  if (Math.abs(delta) < 1) return 'هم‌قیمت';
  return `${toman(Math.abs(delta))} ${delta > 0 ? 'بیشتر' : 'کمتر'}`;
}

function Field({ label, value, change, decimal = false }: { label: string; value: string; change: (value: string) => void; decimal?: boolean }) {
  return <label className="input-row">{label}<input type="text" inputMode={decimal ? 'decimal' : 'numeric'} autoComplete="off" maxLength={20}
    value={value} onChange={event => change(event.currentTarget.value)} /></label>;
}

/** Step zero: offers that differ per line and are often cheaper than anything public. */
function CheckFirst({ data, plan, profile, programs, offer }: {
  data: OperatorResult; plan: Plan | null; profile: Profile; programs: Program[]; offer: OfferForm;
}) {
  const list = relevantPrograms(programs, data.operator, data.sim, profile);
  const name = operators[data.operator].name;
  const a = offer.answers;
  const entered = a.personal && a.personalOperator === data.operator;
  const mine = data.ranking.find(row => row.pkg.status === 'personal');
  const used = !!plan?.purchases.some(item => item.pkgs.some(pkg => pkg.status === 'personal'));
  const [open, setOpen] = useState(entered);
  const [draft, setDraft] = useState<OfferDraft>(() => entered
    ? { gb: a.personalGb, price: a.personalPrice, days: a.personalDays, window: a.personalWindow || 'all', from: a.personalFrom, until: a.personalUntil, repeat: a.personalRepeat }
    : { gb: '', price: '', days: '', window: 'all', from: '', until: '', repeat: true });
  const edit = <K extends keyof OfferDraft>(key: K, value: OfferDraft[K]) => setDraft(previous => ({ ...previous, [key]: value }));
  return <section className={list.length ? 'check-first' : 'check-first check-first-quiet'} aria-labelledby={`check-${data.operator}`}>
    <div className="check-head">
      <span className="check-icon"><Lightbulb size={20} aria-hidden="true" /></span>
      <div>
        <h3 id={`check-${data.operator}`}>{list.length ? 'قدم صفر: اول پیشنهادهای اختصاصی خطت را ببین' : `پیشنهاد ویژه‌ای از ${name} گرفته‌ای؟`}</h3>
        <p>{list.length
          ? `${name} برای بعضی شماره‌ها بسته‌هایی دارد که در فهرست عمومی نیست و معمولاً ارزان‌تر است. اول این‌ها را ببین؛ اگر چیزی بهتر نبود، برنامه زیر را بخر.`
          : 'اگر پیامکی یا در اپلیکیشن پیشنهادی برای خطت آمده، مشخصاتش را وارد کن تا با برنامه زیر مقایسه‌اش کنیم.'}</p>
      </div>
    </div>
    {list.length > 0 && <ul className="offer-list">{list.map(item => <Offer key={item.name} program={item} copyable />)}</ul>}
    {plan && !(mine && entered) && <p className="rule-of-thumb"><BadgePercent size={16} aria-hidden="true" /> معیار ساده: در برنامه زیر هر گیگ برایت
      <strong> {toman(plan.perGb)} </strong>درمی‌آید. پیشنهادی که هر گیگش ارزان‌تر باشد احتمالاً می‌ارزد.</p>}
    {mine && entered && (used
      ? <p className="notice notice-good" role="status"><strong>پیشنهادت به‌صرفه است.</strong> {gb(mine.pkg.quotas[0].mb)} به {toman(finalPrice(mine.pkg) ?? 0)} در برنامه زیر جا گرفت.</p>
      : <p className="notice" role="status"><strong>پیشنهادت از برنامه زیر گران‌تر درمی‌آید</strong>؛ {gb(mine.pkg.quotas[0].mb)} به {toman(finalPrice(mine.pkg) ?? 0)} برای مصرف تو نمی‌ارزد.</p>)}
    <details className="offer-form" open={open} onToggle={event => setOpen(event.currentTarget.open)}>
      <summary>{entered ? 'تغییر مشخصات پیشنهادت' : 'پیشنهاد پیدا کردی؟ وارد کن تا دقیق حساب کنیم'}</summary>
      <form onSubmit={event => { event.preventDefault(); offer.submit(data.operator, draft); }} noValidate>
        <fieldset disabled={offer.pending}>
          <div className="form-grid">
            <Field label="حجم (گیگابایت)" decimal value={draft.gb} change={value => edit('gb', value)} />
            <Field label="قیمت نهایی با مالیات (تومان)" value={draft.price} change={value => edit('price', value)} />
            <Field label="اعتبار (روز)" value={draft.days} change={value => edit('days', value)} />
            <label className="input-row">ساعت مصرف<select value={draft.window} onChange={event => edit('window', event.currentTarget.value)}>
              <option value="all">تمام ساعات</option><option value="night">۲ تا ۷ صبح</option>
              <option value="morning">۶ صبح تا ۱۲ ظهر</option><option value="custom">ساعت دیگر</option></select></label>
            {draft.window === 'custom' && <>
              <label className="input-row">از ساعت<input type="time" value={draft.from} onChange={event => edit('from', event.currentTarget.value)} /></label>
              <label className="input-row">تا ساعت<input type="time" value={draft.until} onChange={event => edit('until', event.currentTarget.value)} /></label>
            </>}
          </div>
          <label className="check-line"><input type="checkbox" checked={draft.repeat} onChange={event => edit('repeat', event.currentTarget.checked)} />
            می‌توانم این پیشنهاد را چند بار بخرم</label>
          <div className="offer-form-actions">
            <button type="submit" className="button button-small">مقایسه با برنامه</button>
            {entered && <button type="button" className="button button-secondary button-small" onClick={offer.clear}>حذف پیشنهاد</button>}
          </div>
        </fieldset>
        {offer.message && <p className="notice notice-error" role="alert">{offer.message}</p>}
        {offer.pending && <p className="hint" role="status">در حال حساب کردن دوباره…</p>}
      </form>
    </details>
  </section>;
}

function OperatorPlans({ data, profile, start, preference, programs, offer }: {
  data: OperatorResult; profile: Profile; start: string; preference: Preference; programs: Program[]; offer: OfferForm;
}) {
  const list = choices(data);
  const [kind, setKind] = useState<Preference>(list.some(item => item.kind === preference) ? preference : 'balanced');
  const selected = list.find(item => item.kind === kind) ?? list[0];
  const warned = warnings(data, profile);
  const picks = data.ranking.filter(row => (row.verdict === 'best' || row.verdict === 'good') && row.pkg.status !== 'personal').slice(0, 4);
  const name = operators[data.operator].name;
  const check = <CheckFirst data={data} plan={selected?.plan ?? null} profile={profile} programs={programs} offer={offer} />;
  if (!selected) {
    return <>
      <p className="notice">برای {gb(profile.monthlyGb * 1024)} در ماه روی سیم‌کارت {simLabel[data.sim]} {name}، بسته مناسبی در داده‌های بسته‌سنج نیست.
        {data.sim === 'data' && ' بسته‌های سیم‌کارت دیتا فعلاً فقط برای رایتل ثبت شده‌اند.'}</p>
      {check}
    </>;
  }
  const recommended = list[0].plan;
  return <>
    {list.length > 1 && <div className="result-tabs" role="group" aria-label="نوع برنامه">
      {list.map(item => <button key={item.kind} type="button" aria-pressed={item.kind === selected.kind}
        className={item.kind === selected.kind ? 'tab is-active' : 'tab'}
        onClick={() => setKind(item.kind)}>{resultLabels[item.kind]}
        <small>{item.kind === 'balanced' ? `${fa(item.plan.occasions)} خرید` : `${difference(recommended.cost, item.plan.cost)} · ${fa(item.plan.occasions)} خرید`}</small>
      </button>)}
    </div>}
    <h3 className="plan-title">{resultLabels[selected.kind]} برای {name}</h3>
    <p className="plan-lede">{kindCopy[selected.kind]}</p>
    {selected.plan.overBudget && <p className="notice">این برنامه از سقف ماهانه‌ای که گفتی ({toman(profile.budget!)}) بیشتر است.
      {data.budgetGb ? ` با این بودجه روی ${name} حدود ${fa(data.budgetGb)} گیگ در ماه می‌شود خرید.` : ' با این بودجه برنامه‌ای پیدا نشد.'}</p>}
    <PlanView key={`${data.operator}-${selected.kind}`} plan={selected.plan} baseline={data.baseline} start={start} intro={check} />
    {warned.length > 0 && <section className="avoid" aria-labelledby={`avoid-${data.operator}`}>
      <h3 id={`avoid-${data.operator}`}>این بسته‌ها را برای مصرفت نخر</h3>
      <p className="hint">در فهرست {name} هستند و شاید وسوسه‌کننده به نظر برسند، ولی برای مصرف تو پول بیشتری می‌گیرند.</p>
      <ul>{warned.map(row => <li key={row.pkg.id}>
        <CircleX size={18} aria-hidden="true" />
        <div><strong>{row.pkg.name}</strong> <span>{toman(finalPrice(row.pkg) ?? 0)}</span>
          <p>{row.reason}</p></div>
      </li>)}</ul>
    </section>}
    {picks.length > 0 && <section className="picks-for-you" aria-labelledby={`picks-${data.operator}`}>
      <h3 id={`picks-${data.operator}`}>یا هر بار همان یک بسته را بخر</h3>
      <p className="hint">اگر نمی‌خواهی برنامه بالا را دنبال کنی، یکی از این بسته‌ها را انتخاب کن و هر بار که تمام شد، دوباره همان را بخر.</p>
      <ul>{picks.map(row => <li key={row.pkg.id}>
        <CircleCheck size={18} aria-hidden="true" />
        <div><strong>{row.pkg.name}</strong>
          <p>هر خرید {toman(finalPrice(row.pkg) ?? 0)} برای حدود {lastsLabel(row.lasts!)} مصرف تو؛ یعنی ماهی حدود {toman(row.monthly!)}.</p></div>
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

function Winner({ ranked }: { ranked: OperatorResult[] }): ReactNode {
  if (ranked.length < 2) return null;
  const [best] = ranked;
  const worst = ranked.at(-1)!;
  const gap = worst.balanced!.monthly - best.balanced!.monthly;
  return <div className="winner" style={color(best.operator)}>
    <Trophy size={22} aria-hidden="true" />
    <p><span>به‌صرفه‌ترین اپراتور برای مصرف تو</span>
      <strong><span className="op-logo" aria-hidden="true" />{operators[best.operator].name} · ماهی حدود {toman(best.balanced!.monthly)}</strong>
      {gap >= 1000 && <small>تا {toman(gap)} در ماه ارزان‌تر از {operators[worst.operator].name}</small>}</p>
  </div>;
}

export default function Results({ result, profile, start, preference, programs, offer }: {
  result: Result; profile: Profile; start: string; preference: Preference; programs: Program[]; offer: OfferForm;
}) {
  const ranked = result.order.map(op => result.operators.find(item => item.operator === op)!);
  const missing = result.operators.filter(item => !item.balanced);
  const [operator, setOperator] = useState<Operator>(ranked[0]?.operator ?? result.operators[0].operator);
  const current = result.operators.find(item => item.operator === operator)!;
  const cheapest = ranked[0]?.balanced?.monthly ?? 0;
  const highest = Math.max(...ranked.map(item => item.balanced!.monthly), 1);
  return <>
    {result.operators.length > 1 && <section aria-labelledby="compare-title">
      <Winner ranked={ranked} />
      <h3 id="compare-title">مقایسه اپراتورها برای مصرف تو</h3>
      <div className="table-scroll" role="region" aria-label="مقایسه اپراتورها" tabIndex={0}>
        <table className="compare-table">
          <thead><tr><th scope="col">اپراتور</th><th scope="col">هزینه ماهانه</th><th scope="col">دفعات خرید</th></tr></thead>
          <tbody>
            {ranked.map((item, index) => <tr key={item.operator} className={item.operator === operator ? 'is-current' : undefined}>
              <th scope="row"><button type="button" className="operator-switch" aria-pressed={item.operator === operator}
                onClick={() => setOperator(item.operator)}>{tag(item.operator)}</button>
                {index === 0 ? <small className="best-badge">به‌صرفه‌ترین برای تو</small>
                  : <small>{fa(Math.round((item.balanced!.monthly / cheapest - 1) * 100))}٪ گران‌تر</small>}</th>
              <td><span className="bar-cell" style={{ ...color(item.operator), '--bar': `${Math.max(8, Math.round(item.balanced!.monthly * 100 / highest))}%` } as CSSProperties}>
                <span className="bar" aria-hidden="true" />{toman(item.balanced!.monthly)}</span></td>
              <td>{fa(item.balanced!.occasions)} بار</td>
            </tr>)}
            {missing.map(item => <tr key={item.operator}>
              <th scope="row">{tag(item.operator)}</th>
              <td colSpan={2}>بسته‌ای برای سیم‌کارت {simLabel[item.sim]} این اپراتور در داده‌ها نیست.</td>
            </tr>)}
          </tbody>
        </table>
      </div>
      <p className="table-note">برای دیدن برنامه هر اپراتور روی نامش بزن. هزینه‌ها مال «پیشنهاد بسته‌سنج» هر اپراتور است.</p>
    </section>}
    <OperatorPlans key={operator} data={current} profile={profile} start={start} preference={preference} programs={programs} offer={offer} />
  </>;
}
