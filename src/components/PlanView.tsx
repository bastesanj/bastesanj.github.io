import { useState, type CSSProperties, type ReactNode } from 'react';
import { ArrowUpLeft, CalendarPlus, Copy, Download, Repeat, Send, TrendingDown } from 'lucide-react';
import { operators, operatorStyle, type Package } from '../lib/catalog';
import { clockLabel, fa, gb, persianDate, toman } from '../lib/format';
import { describeEvery } from '../lib/planner/index';
import type { Baseline, Plan, Purchase, Step } from '../lib/planner/types';
import { dayTime, downloadCalendar, downloadCard, savings, shareUrl, snapshot } from '../lib/share';
import { Dial } from './Offers';

const quoted = (pkgs: Package[]) => pkgs.map(pkg => `«${pkg.name}»`).join(' و ');
const round = (value: number) => Math.round(value * 10) / 10;

function Buy({ pkg }: { pkg: Package }) {
  if (pkg.status === 'personal') return <p className="buy-line">از همان منو یا اپلیکیشنی بخر که پیشنهاد را در آن دیدی.</p>;
  return <p className="buy-line">
    {pkg.ussd && <Dial code={pkg.ussd} copyable />}
    {pkg.buyUrl && <a href={pkg.buyUrl} className="text-link" target="_blank" rel="noopener">
      خرید از سایت {operators[pkg.operator].name} <ArrowUpLeft size={14} aria-hidden="true" /></a>}
  </p>;
}

function windowText(pkg: Package) {
  const hours = pkg.quotas.find(quota => quota.hours)?.hours;
  return hours ? `${clockLabel(hours[0])} تا ${clockLabel(hours[1])}` : '';
}

function StepItem({ step, start }: { step: Step; start: string }) {
  const action = step.pkgs.length > 1 ? `${quoted(step.pkgs)} را با هم بخر` : `${quoted(step.pkgs)} را بخر`;
  const when = step.count > 1
    ? `${fa(step.count)} بار، ${describeEvery(step)}`
    : `یک بار، ${persianDate(dayTime(start, step.firstDay))}`;
  return <li className={step.role === 'window' ? 'is-window' : undefined}>
    <div className="step-head">
      <strong>{step.role === 'window' && 'کنار آن، '}{action}</strong>
      <span className="step-price">{toman(step.price)}</span>
    </div>
    <span className="step-meta"><Repeat size={14} aria-hidden="true" /> {when}</span>
    {step.role === 'window' && <p>این بسته فقط ساعت <bdi>{windowText(step.pkgs[0])}</bdi> مصرف می‌شود؛ دانلودها و به‌روزرسانی‌ها را به همین ساعت ببر.</p>}
    {step.pkgs.map(pkg => <Buy key={pkg.id} pkg={pkg} />)}
  </li>;
}

function occasions(plan: Plan, start: string) {
  const days = new Map<number, Purchase[]>();
  for (const purchase of plan.purchases) {
    const at = dayTime(start, purchase.start);
    days.set(at, [...days.get(at) ?? [], purchase]);
  }
  return [...days.entries()];
}

export default function PlanView({ plan, baseline, start, intro }: { plan: Plan; baseline: Baseline | null; start: string; intro?: ReactNode }) {
  const [message, setMessage] = useState('');
  const [manualLink, setManualLink] = useState('');
  const saved = savings(plan, baseline);
  const autoRenew = plan.purchases.some(item => item.pkgs.some(pkg => pkg.operator === 'mci' && pkg.rules.renewal === 'auto'));
  const link = () => shareUrl(snapshot(plan, baseline));

  async function copy() {
    const url = link();
    try {
      await navigator.clipboard.writeText(url);
      setMessage('پیوند نتیجه کپی شد.');
    } catch {
      setManualLink(url);
      setMessage('پیوند را از کادر زیر کپی کن.');
    }
  }

  async function image() {
    try {
      await downloadCard(plan, baseline);
      setMessage('تصویر نتیجه آماده شد.');
    } catch {
      setMessage('ساخت تصویر در این مرورگر انجام نشد.');
    }
  }

  function telegram() {
    const text = saved ? `با بسته‌سنج هزینه اینترنتم ${toman(saved.amount)} کمتر شد.` : 'برنامه خرید اینترنت من در بسته‌سنج';
    window.open(`https://t.me/share/url?url=${encodeURIComponent(link())}&text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
  }

  return <>
    <div className="plan-hero" style={operatorStyle(plan.operator) as CSSProperties}>
      <div className="plan-hero-main">
        <span className="plan-hero-label"><span className="op-logo" aria-hidden="true" />هزینه اینترنتت با {operators[plan.operator].name}</span>
        <strong className="plan-hero-value">{toman(plan.monthly)}<small> در ماه</small></strong>
        {saved && <span className="saving-pill"><TrendingDown size={15} aria-hidden="true" /> {fa(saved.percent)}٪ ارزان‌تر از خرید معمولی</span>}
      </div>
      <dl className="plan-hero-stats">
        <div><dt>کل {fa(plan.days)} روز</dt><dd>{toman(plan.cost)}</dd></div>
        <div><dt>دفعات خرید</dt><dd>{fa(plan.occasions)} بار{plan.days > 31 && <small>حدود {fa(round(plan.occasions * 30 / plan.days))} بار در ماه</small>}</dd></div>
        <div><dt>هر گیگ برای تو</dt><dd>{toman(plan.perGb)}</dd></div>
      </dl>
    </div>
    {saved ? <p className="notice notice-good"><strong>{toman(saved.amount)} کمتر</strong> از
      اینکه {saved.baseline.count > 1 ? `${fa(saved.baseline.count)} بار ` : ''}بسته «{saved.baseline.pkg.name}» بخری
      ({toman(saved.baseline.cost)})؛ یعنی {fa(saved.percent)}٪ صرفه‌جویی بدون کم کردن مصرف.</p>
      : baseline && <p className="notice">این برنامه با خرید ساده «{baseline.pkg.name}» تقریباً هم‌قیمت است؛ برای مصرف تو راه ارزان‌تری نبود، پس با خیال راحت همان را بخر.</p>}
    {intro}
    <h3>چه بخری و کی</h3>
    <ol className="routine">{plan.steps.map((step, index) => <StepItem key={index} step={step} start={start} />)}</ol>
    {plan.wastedMb >= 512 && <p className="notice">حدود {gb(plan.wastedMb)} از حجم این برنامه پیش از مصرف منقضی می‌شود. هزینه همین هم حساب شده و باز هم این ترکیب به‌صرفه‌تر بود.</p>}
    {plan.leftoverMb >= 512 && <p className="notice">حدود {gb(plan.leftoverMb)} بعد از پایان این {fa(plan.days)} روز هنوز اعتبار دارد و برای روزهای بعد می‌ماند.</p>}
    {autoRenew && <p className="notice">بسته‌های ماهانه همراه اول تمدید خودکار دارند. اگر بسته بعدی‌ات چیز دیگری است، تمدید خودکار را با کد <Dial code="*100*18#" copyable /> لغو کن.</p>}
    <details className="schedule">
      <summary>تاریخ همه خریدها</summary>
      <ol className="timeline">
        {occasions(plan, start).map(([at, items]) => <li key={at}>
          <time dateTime={new Date(at).toISOString()}>{persianDate(at)}</time>
          {items.map((item, index) => <p key={index}>{quoted(item.pkgs)} · {toman(item.price)}</p>)}
        </li>)}
      </ol>
      <p>تاریخ‌ها تخمینی‌اند؛ هر وقت حجم بسته تمام شد یا اعتبارش گذشت، نوبت خرید بعدی است.</p>
    </details>
    <div className="share-actions">
      <button type="button" className="button button-secondary" onClick={copy}><Copy size={16} aria-hidden="true" /> کپی پیوند</button>
      <button type="button" className="button button-secondary" onClick={image}><Download size={16} aria-hidden="true" /> کارت تصویری</button>
      <button type="button" className="button button-secondary" onClick={() => downloadCalendar(plan, start)}><CalendarPlus size={16} aria-hidden="true" /> یادآوری تقویم</button>
      <button type="button" className="button button-secondary" onClick={telegram}><Send size={16} aria-hidden="true" /> ارسال به تلگرام</button>
    </div>
    {manualLink && <label>پیوند نتیجه <input type="text" dir="ltr" readOnly value={manualLink} onFocus={event => event.currentTarget.select()} /></label>}
    <p role="status">{message}</p>
  </>;
}
