import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowLeft, ArrowRight, RotateCcw } from 'lucide-react';
import { operators, simLabel, type Operator, type Package, type Sim } from '../lib/catalog';
import { fa, gb, toman, tomorrow } from '../lib/format';
import { resultLabels } from '../lib/optimizer/index';
import type { Preference, Result, Usage } from '../lib/optimizer/types';
import { checkAnswers, defaultAnswers, fromAnswers, getOperators, parseStored, periods, preferences, timings, volumes, type Answers } from '../lib/quiz';
import { runOptimizer } from '../lib/run-optimizer';
import { readShare, type Share } from '../lib/share';
import PlanView from './PlanView';
import UsageEstimate from './UsageEstimate';

const questions = [
  'اپراتورت چیه؟', 'سیم‌کارتت دائمیه یا اعتباری؟', 'ماهی چقدر اینترنت مصرف می‌کنی؟',
  'برای چه مدتی اینترنت می‌خوای؟', 'بیشتر چه ساعتی اینترنت مصرف می‌کنی؟', 'چی برات مهم‌تره؟',
];
const storage = 'gigyar-quiz-v1';
const opChoices = (Object.entries(operators) as [Operator, (typeof operators)[Operator]][]).map(([id, op]) => [id, op.name] as const);
const accessCopy: Record<Preference, string> = {
  economy: 'در میان برنامه‌های بررسی‌شده، این ترکیب کمترین هزینه را برای مصرفت دارد.',
  convenience: 'این ترکیب با نوبت‌های خرید کمتری کل نیازت را پوشش می‌دهد.',
  balanced: 'این ترکیب با اختلاف هزینه کمتر نسبت به گزینه راحت، تعداد خریدها را کاهش می‌دهد.',
};

function Options({ id, value, items, change }: {
  id: string; value: string; items: readonly (readonly [string, string])[]; change: (value: string) => void;
}) {
  return <div className="choices">
    {items.map(([key, label]) => <label className="choice" key={key}>
      <input type="radio" name={id} checked={value === key} value={key} onChange={() => change(key)} />{label}
    </label>)}
  </div>;
}

export default function Quiz({ packages }: { packages: Package[] }) {
  const [a, set] = useState<Answers>(defaultAnswers);
  const [hydrated, hydrate] = useState(false);
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<Result>();
  const [selection, setSelection] = useState<Preference>('economy');
  const [message, setMessage] = useState('');
  const [shared, setShared] = useState<Share | null>(null);
  const worker = useRef<ReturnType<typeof runOptimizer<Result>> | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    let stored: Answers;
    try { stored = parseStored(localStorage.getItem(storage)); } catch { stored = { ...defaultAnswers }; }
    const readSharedLocation = () => setShared(readShare(location.hash));
    readSharedLocation();
    window.addEventListener('hashchange', readSharedLocation);
    const volume = new URLSearchParams(location.search).get('gb');
    if (volume && /^\d{1,5}(\.\d{1,2})?$/.test(volume) && Number(volume) >= .1 && Number(volume) <= 10000) {
      stored = { ...stored, volume: 'custom', customGb: volume, step: Math.min(stored.step, 2) };
    } else if (new URLSearchParams(location.search).get('mode') === 'download') {
      stored = { ...stored, usage: 'scheduled', shift: 55, volume: 'high', step: 0 };
    } else if (new URLSearchParams(location.search).get('mode') === 'gaming') {
      stored = { ...stored, usage: 'evening', volume: 'custom', step: 0 };
    }
    set(stored);
    hydrate(true);
    return () => {
      window.removeEventListener('hashchange', readSharedLocation);
      worker.current?.cancel();
    };
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try { localStorage.setItem(storage, JSON.stringify(a)); } catch {}
  }, [a, hydrated]);

  function update<K extends keyof Answers>(key: K, value: Answers[K]) {
    set(previous => ({ ...previous, [key]: value }));
    setMessage('');
  }

  function next() {
    if (!checkAnswers(a, a.step)) {
      setMessage('برای ادامه یک گزینه معتبر انتخاب کن یا مقدار خواسته‌شده را وارد کن.');
      return;
    }
    if (a.step < 5) {
      update('step', a.step + 1);
      heading.current?.focus();
      return;
    }
    let error = -1;
    for (let step = 0; step <= 5; step++) if (!checkAnswers(a, step)) { error = step; break; }
    if (error !== -1) {
      update('step', error);
      return;
    }
    const { request, personal } = fromAnswers(a);
    setPending(true);
    try {
      const task = runOptimizer<Result>('optimize', personal ? [...packages, personal] : packages, request);
      worker.current = task;
      task.promise.then(data => {
        setResult(data);
        setSelection(data.plans.some(item => item.kind === a.preference) ? a.preference as Preference : 'economy');
      }).catch((error: Error) => setMessage(error.message)).finally(() => {
        worker.current = null;
        setPending(false);
        requestAnimationFrame(() => heading.current?.focus());
      });
    } catch {
      setPending(false);
      setMessage('مرورگر نتوانست محاسبه را اجرا کند.');
    }
  }

  function reset() {
    worker.current?.cancel();
    worker.current = null;
    setPending(false);
    setResult(undefined);
    setShared(null);
    setMessage('');
    set(defaultAnswers);
    history.replaceState(null, '', '/quiz/');
  }

  if (shared) return <section className="panel quiz">
    <h2>خلاصه برنامه خرید به اشتراک گذاشته‌شده</h2>
    <p>{gb(shared.mb)} در {fa(shared.days)} روز · {fa(shared.count)} نوبت خرید</p>
    <p>هزینه برآوردی <strong>{toman(shared.cost)}</strong></p>
    {!!shared.saved && shared.base && <p>صرفه‌جویی برآوردی {toman(shared.saved)} ({fa(shared.saved / shared.base * 100)}٪) نسبت به برنامه عادی هم‌ارز.</p>}
    <button type="button" className="button button-primary" onClick={reset}>محاسبه برای مصرف خودم <ArrowLeft size={16} aria-hidden="true" /></button>
  </section>;

  if (result) {
    const selected = result.plans.find(item => item.kind === selection);
    return <section className="panel quiz">
      <div className="result-top"><h2 ref={heading} tabIndex={-1}>برنامه خرید تو</h2>
        <button type="button" className="button button-secondary button-small" onClick={() => setResult(undefined)}>تغییر پاسخ‌ها</button></div>
      <p>{fa(result.days)} روز · {gb(result.requiredMb)} مصرف برآوردی</p>
      {selected ? <>
        {result.plans.length > 1 ? <div className="quiz-actions result-tabs" role="group" aria-label="نوع پیشنهاد">
          {result.plans.map(item => <button key={item.kind} type="button"
            className={item.kind === selection ? 'button button-small' : 'button button-secondary button-small'}
            aria-pressed={item.kind === selection} onClick={() => setSelection(item.kind)}>{resultLabels[item.kind]}</button>)}
        </div> : <h3>{resultLabels[selected.kind]}</h3>}
        <p>{accessCopy[selected.kind]}</p>
        <PlanView key={selection} plan={selected.plan} days={result.days} />
      </> : <p className="notice">برای این حجم، دوره و اپراتور برنامه‌ای پیدا نشد. می‌توانی بودجه، اپراتور یا ساعات مصرف را تغییر بدهی. <a className="text-link" href="/packages/">مشاهده پوشش و بسته‌ها</a></p>}
      <p className="input-row">{fa(result.examined)} گزینه خرید بررسی شد.{result.pruned && ' جست‌وجو محدود است و ممکن است ترکیب بهتری خارج از گزینه‌های بررسی‌شده وجود داشته باشد.'}</p>
      <button type="button" className="text-link" onClick={reset}><RotateCcw size={15} aria-hidden="true" /> شروع دوباره</button>
    </section>;
  }

  const currentOps = getOperators(a);
  const textInput = (label: string, key: 'customGb' | 'budget' | 'personalGb' | 'personalDays' | 'personalPrice') =>
    <label className="input-row">{label}<input type="text" inputMode={key.includes('Gb') ? 'decimal' : 'numeric'}
      autoComplete="off" maxLength={20} value={a[key]} onChange={event => update(key, event.currentTarget.value)} /></label>;
  const steps: ReactNode[] = [
    <>
      <Options id="operator" items={[...opChoices, ['multi', 'چند اپراتور دارم'], ['any', 'فرقی نمی‌کنه، هرکدوم ارزون‌تر باشه']]} value={a.operator} change={value => update('operator', value as Answers['operator'])} />
      {a.operator === 'multi' && <div className="choices">
        {opChoices.map(([op, label]) => <label className="choice" key={op}>
          <input type="checkbox" checked={a.selected.includes(op)} onChange={event =>
            update('selected', event.currentTarget.checked ? [...a.selected, op] : a.selected.filter(item => item !== op))} />{label}
        </label>)}
      </div>}
      {a.operator === 'multi' && <label className="check-line"><input type="checkbox" checked={a.mix} onChange={event => update('mix', event.currentTarget.checked)} /> می‌توانم اینترنت را بین این سیم‌کارت‌ها جابه‌جا کنم.</label>}
    </>,
    <>
      <Options id="sim" value={a.sim} items={Object.entries(simLabel).map(([id, label]) => [id, id === 'data' ? 'سیم‌کارت دیتا' : label])} change={value => update('sim', value as Sim)} />
      {a.operator === 'multi' && <details><summary>نوع سیم‌کارت‌ها متفاوت است</summary><div className="form-grid">
        {currentOps.map(op => <label key={op}>{operators[op].name}
          <select value={a.sims[op] ?? ''} onChange={event => update('sims', { ...a.sims, [op]: event.currentTarget.value as Sim || undefined })}>
            <option value="">مانند انتخاب اصلی</option>{Object.entries(simLabel).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select></label>)}
      </div></details>}
    </>,
    <>
      <p>برای بازه‌ها، سقف بازه را در برنامه در نظر می‌گیریم. برای تخمین دقیق‌تر مقدار دلخواه را وارد کن.</p>
      <Options id="volume" value={a.volume} items={volumes} change={value => update('volume', value)} />
      {a.volume === 'unknown' && <UsageEstimate useValue={gb => update('customGb', String(gb))} />}
      {['custom', 'high', 'unknown'].includes(a.volume) && textInput('مصرف ماهانه به گیگابایت', 'customGb')}
    </>,
    <>
      <Options id="period" value={a.period} items={periods} change={value => update('period', value)} />
      {a.period === 'flex' && <p>برای مقایسه تمدیدهای کوتاه و بسته‌های بلندمدت، بازه ۹۰روزه را در نظر می‌گیریم.</p>}
    </>,
    <>
      <Options id="usage" value={a.usage} items={timings} change={value => update('usage', value as Usage)} />
      {a.usage === 'scheduled' && <label className="input-row">درصد مصرفی که به ساعت ۲ تا ۷ صبح منتقل می‌کنی · {fa(a.shift)}٪
        <input type="range" min={0} max={100} step={5} value={a.shift} onChange={event => update('shift', +event.currentTarget.value)} /></label>}
    </>,
    <>
      <Options id="preference" value={a.preference} items={preferences} change={value => update('preference', value as Preference)} />
      <details><summary>بودجه، تاریخ شروع و ترافیک داخلی (اختیاری)</summary>
        {textInput('بودجه کل دوره به تومان', 'budget')}
        <label className="input-row">تاریخ شروع میلادی، پیش‌فرض فردا <input type="date" min={tomorrow()} value={a.start} onChange={event => update('start', event.currentTarget.value)} /></label>
        <label className="input-row">سهم مصرف سایت‌های منتخب نیم‌بها · {fa(a.domestic)}٪ <input type="range" min={0} max={100}
          step={5} value={a.domestic} onChange={event => update('domestic', +event.currentTarget.value)} /></label>
      </details>
      <label className="check-line"><input type="checkbox" checked={a.personal} onChange={event => update('personal', event.currentTarget.checked)} /> پیشنهاد اختصاصی یا همراهی دارم و موجودی آن را برای خطم تأیید کرده‌ام.</label>
      {a.personal && <div className="form-grid">
        <label className="input-row">اپراتور پیشنهاد<select value={a.personalOperator} onChange={event => update('personalOperator', event.currentTarget.value as Operator)}>
          <option value="">انتخاب کن</option>{currentOps.map(op => <option value={op} key={op}>{operators[op].name}</option>)}</select></label>
        {textInput('حجم قطعی یا سقف مصرف منصفانه (گیگابایت)', 'personalGb')}
        {textInput('قیمت نهایی با مالیات (تومان)', 'personalPrice')}{textInput('اعتبار (روز)', 'personalDays')}
        <label className="input-row">ساعت مصرف<select value={a.personalWindow} onChange={event => update('personalWindow', event.currentTarget.value)}>
          <option value="">انتخاب کن</option><option value="all">تمام ساعات</option><option value="night">۲ تا ۷ صبح</option><option value="morning">۶ تا ۱۲ ظهر</option>
          <option value="custom">ساعت دلخواه</option></select></label>
        {a.personalWindow === 'custom' && <>
          <label className="input-row">شروع بازه<input type="time" value={a.personalFrom} onChange={event => update('personalFrom', event.currentTarget.value)} /></label>
          <label className="input-row">پایان بازه<input type="time" value={a.personalUntil} onChange={event => update('personalUntil', event.currentTarget.value)} /></label>
        </>}
        <label className="check-line"><input type="checkbox" checked={a.personalRepeat} onChange={event => update('personalRepeat', event.currentTarget.checked)} /> اپراتور امکان خرید دوباره همین بسته را تأیید کرده است.</label>
        <label className="check-line"><input type="checkbox" checked={a.personalOverlap} onChange={event => update('personalOverlap', event.currentTarget.checked)} /> اپراتور فعال بودن هم‌زمان این پیشنهاد با بسته عادی را تأیید کرده است.</label>
      </div>}
    </>,
  ];

  return <form className="panel quiz" onSubmit={event => { event.preventDefault(); next(); }}>
    <div className="quiz-header"><span>مرحله {fa(a.step + 1)} از {fa(questions.length)}</span><span>پاسخ‌ها در همین مرورگر ذخیره می‌شوند</span></div>
    <progress className="progress" aria-label="پیشرفت کوئیز" max={questions.length} value={a.step + 1} />
    <fieldset disabled={pending || !hydrated}>
      <legend><h2 ref={heading} tabIndex={-1}>{questions[a.step]}</h2></legend>
      {steps[a.step]}
    </fieldset>
    {message && <p className="notice" role="alert">{message}</p>}
    {pending && <p className="notice" role="status">در حال بررسی ترکیب بسته‌ها و زمان خرید…</p>}
    <div className="quiz-actions">
      <button type="button" className="button button-secondary" disabled={!a.step || pending} onClick={() => update('step', a.step - 1)}><ArrowRight size={16} aria-hidden="true" /> قبلی</button>
      {pending ? <button type="button" className="button button-secondary" onClick={() => { worker.current?.cancel(); worker.current = null; setPending(false); }}>لغو محاسبه</button>
        : <button type="submit" className="button button-primary" disabled={!hydrated}>{a.step === 5 ? 'دیدن برنامه‌های خرید' : 'ادامه'} <ArrowLeft size={17} aria-hidden="true" /></button>}
    </div>
  </form>;
}
