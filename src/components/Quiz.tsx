import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowLeft, ArrowRight, RotateCcw } from 'lucide-react';
import { operators, simLabel, type Operator, type Package, type Sim } from '../lib/catalog';
import { fa, gb, persianDate, toman, tomorrow } from '../lib/format';
import { MAX_MONTHLY_GB } from '../lib/planner/index';
import type { Preference, Profile, Result } from '../lib/planner/types';
import {
  checkAnswers, defaultAnswers, fromAnswers, getOperators, mornings, nights, parseStored, periods, preferences,
  simChoices, STORAGE, volumes, type Answers,
} from '../lib/quiz';
import { runPlanner } from '../lib/run-planner';
import { readShare, type Share } from '../lib/share';
import Results from './Results';
import UsageEstimate from './UsageEstimate';

const questions = [
  'با کدام سیم‌کارت اینترنت می‌خری؟',
  'سیم‌کارتت از چه نوعی است؟',
  'ماهی چقدر اینترنت همراه مصرف می‌کنی؟',
  'برنامه خرید را برای چه مدتی بچینیم؟',
  'چه ساعتی اینترنت مصرف می‌کنی؟',
  'چه چیزی برایت مهم‌تر است؟',
];
const errors = [
  'یک گزینه را انتخاب کن؛ برای «چند سیم‌کارت دارم» دست‌کم دو اپراتور را علامت بزن.',
  'نوع سیم‌کارت را انتخاب کن.',
  `مصرف ماهانه را انتخاب کن یا عددی بین ۰٫۱ تا ${fa(MAX_MONTHLY_GB)} گیگابایت وارد کن.`,
  'مدت برنامه را انتخاب کن.',
  'سهم مصرف شب و صبح را انتخاب کن؛ جمع این دو نباید از ۱۰۰٪ بیشتر شود.',
  'گزینه‌های اختیاری را بررسی کن: بودجه، تاریخ شروع یا مشخصات پیشنهاد اختصاصی کامل یا معتبر نیست.',
];
const opChoices = (Object.keys(operators) as Operator[]).map(id => [id, operators[id].name] as const);
type Item = readonly [id: string, label: string, hint?: string];
type Outcome = { result: Result; profile: Profile; start: string; preference: Preference };

function Options({ id, value, items, change }: { id: string; value: string; items: readonly Item[]; change: (value: string) => void }) {
  return <div className="choices">
    {items.map(([key, label, hint]) => <label className="choice" key={key}>
      <input type="radio" name={id} checked={value === key} value={key} onChange={() => change(key)} />
      <span>{label}{hint && <small>{hint}</small>}</span>
    </label>)}
  </div>;
}

export default function Quiz({ packages }: { packages: Package[] }) {
  const [a, set] = useState<Answers>(defaultAnswers);
  const [hydrated, hydrate] = useState(false);
  const [pending, setPending] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [message, setMessage] = useState('');
  const [shared, setShared] = useState<Share | null>(null);
  const task = useRef<ReturnType<typeof runPlanner<'plan'>> | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    let stored: Answers;
    try {
      stored = parseStored(localStorage.getItem(STORAGE));
      localStorage.removeItem('gigyar-quiz-v1');
    } catch {
      stored = { ...defaultAnswers };
    }
    const readSharedLocation = () => setShared(readShare(location.hash));
    readSharedLocation();
    window.addEventListener('hashchange', readSharedLocation);
    const params = new URLSearchParams(location.search);
    const volume = params.get('gb');
    if (volume && /^\d{1,4}(\.\d{1,2})?$/.test(volume) && Number(volume) >= .1 && Number(volume) <= MAX_MONTHLY_GB) {
      stored = { ...stored, volume: 'custom', customGb: volume, step: Math.min(stored.step, 2) };
    } else if (params.get('mode') === 'download') {
      stored = { ...stored, volume: '80', night: '50', step: 0 };
    } else if (params.get('mode') === 'gaming') {
      stored = { ...stored, volume: '35', night: '25', step: 0 };
    }
    set(stored);
    hydrate(true);
    return () => {
      window.removeEventListener('hashchange', readSharedLocation);
      task.current?.cancel();
    };
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try { localStorage.setItem(STORAGE, JSON.stringify(a)); } catch {}
  }, [a, hydrated]);

  function update<K extends keyof Answers>(key: K, value: Answers[K]) {
    set(previous => ({ ...previous, [key]: value }));
    setMessage('');
  }

  function focusHeading() {
    requestAnimationFrame(() => heading.current?.focus());
  }

  function next() {
    if (!checkAnswers(a, a.step)) {
      setMessage(errors[a.step]);
      return;
    }
    if (a.step < questions.length - 1) {
      update('step', a.step + 1);
      focusHeading();
      return;
    }
    const invalid = questions.findIndex((_, step) => !checkAnswers(a, step));
    if (invalid !== -1) {
      update('step', invalid);
      setMessage(errors[invalid]);
      return;
    }
    const { profile, personal, start } = fromAnswers(a);
    setPending(true);
    try {
      const run = runPlanner<'plan'>({ mode: 'plan', packages: personal ? [...packages, personal] : packages, profile });
      task.current = run;
      run.promise.then(result => setOutcome({ result, profile, start, preference: a.preference }))
        .catch((error: Error) => setMessage(error.message))
        .finally(() => {
          task.current = null;
          setPending(false);
          focusHeading();
        });
    } catch {
      setPending(false);
      setMessage('مرورگر نتوانست محاسبه را اجرا کند.');
    }
  }

  function reset() {
    task.current?.cancel();
    task.current = null;
    setPending(false);
    setOutcome(null);
    setShared(null);
    setMessage('');
    set({ ...defaultAnswers, sims: {}, selected: [] });
    history.replaceState(null, '', '/quiz/');
    focusHeading();
  }

  if (shared) return <section className="panel quiz">
    <h2 ref={heading} tabIndex={-1}>برنامه خریدی که برایت فرستاده‌اند</h2>
    <p>{gb(shared.mb)} اینترنت در {fa(shared.days)} روز، با {fa(shared.count)} بار خرید.</p>
    <p>هزینه کل: <strong>{toman(shared.cost)}</strong></p>
    {shared.saved !== null && shared.base !== null && shared.saved > 0 && <p>یعنی {toman(shared.saved)}
      ({fa(Math.round(shared.saved * 100 / shared.base))}٪) کمتر از خرید بسته ماهانه معمول.</p>}
    <button type="button" className="button button-primary" onClick={reset}>برنامه خودم را بساز <ArrowLeft size={16} aria-hidden="true" /></button>
  </section>;

  if (outcome) {
    const { result, profile, start, preference } = outcome;
    return <section className="panel quiz quiz-result">
      <div className="result-top">
        <h2 ref={heading} tabIndex={-1}>برنامه خرید تو</h2>
        <button type="button" className="button button-secondary button-small" onClick={() => { setOutcome(null); focusHeading(); }}>تغییر پاسخ‌ها</button>
      </div>
      <p>{gb(result.monthlyGb * 1024)} در ماه · {fa(result.days)} روز از {persianDate(`${start}T12:00:00+03:30`)}
        {profile.nightShare > 0 && ` · ${fa(Math.round(profile.nightShare * 100))}٪ ساعت ۲ تا ۷ صبح`}</p>
      <Results result={result} profile={profile} start={start} preference={preference} />
      <p className="table-note">قیمت‌ها نهایی و با مالیات‌اند و از سایت رسمی اپراتورها جمع شده‌اند. قبل از خرید، قیمت را در صفحه خرید هم ببین.</p>
      <button type="button" className="text-link" onClick={reset}><RotateCcw size={15} aria-hidden="true" /> شروع دوباره</button>
    </section>;
  }

  const currentOps = getOperators(a);
  const textInput = (label: string, key: 'customGb' | 'budget' | 'personalGb' | 'personalDays' | 'personalPrice', hint?: string) =>
    <label className="input-row">{label}{hint && <small>{hint}</small>}<input type="text" inputMode={key.includes('Gb') ? 'decimal' : 'numeric'}
      autoComplete="off" maxLength={20} value={a[key]} onChange={event => update(key, event.currentTarget.value)} /></label>;
  const steps: ReactNode[] = [
    <>
      <Options id="operator" value={a.operator} change={value => update('operator', value as Answers['operator'])}
        items={[...opChoices, ['multi', 'چند سیم‌کارت دارم', 'بین چند اپراتور مقایسه کن'], ['any', 'فرقی نمی‌کند', 'هر اپراتوری که ارزان‌تر باشد']]} />
      {a.operator === 'multi' && <fieldset className="sub-question">
        <legend>کدام سیم‌کارت‌ها؟</legend>
        <div className="choices">
          {opChoices.map(([op, label]) => <label className="choice" key={op}>
            <input type="checkbox" checked={a.selected.includes(op)} onChange={event =>
              update('selected', event.currentTarget.checked ? [...a.selected, op] : a.selected.filter(item => item !== op))} />{label}
          </label>)}
        </div>
      </fieldset>}
    </>,
    <>
      <Options id="sim" value={a.sim} items={simChoices} change={value => update('sim', value as Sim)} />
      {currentOps.length > 1 && <details>
        <summary>نوع سیم‌کارت‌هایم با هم فرق دارد</summary>
        <div className="form-grid">
          {currentOps.map(op => <label key={op}>{operators[op].name}
            <select value={a.sims[op] ?? ''} onChange={event => {
              const value = event.currentTarget.value as Sim | '';
              const sims = { ...a.sims };
              if (value) sims[op] = value;
              else delete sims[op];
              update('sims', sims);
            }}>
              <option value="">مثل گزینه بالا</option>
              {simChoices.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select>
          </label>)}
        </div>
      </details>}
      {a.sim === 'data' && <p className="notice">در داده‌های فعلی گیگ‌یار فقط رایتل بسته مخصوص سیم‌کارت دیتا و مودم دارد.</p>}
    </>,
    <>
      <Options id="volume" value={a.volume} items={volumes} change={value => update('volume', value)} />
      {a.volume === 'unknown' && <div className="estimate"><UsageEstimate useValue={value => update('customGb', String(value))} /></div>}
      {(a.volume === 'custom' || a.volume === 'unknown') && textInput('مصرف ماهانه (گیگابایت)', 'customGb')}
      <p className="hint">مصرف ماه قبل را در اپلیکیشن اپراتور یا بخش «مصرف داده» تنظیمات گوشی می‌بینی.</p>
    </>,
    <>
      <Options id="period" value={a.period} items={periods} change={value => update('period', value)} />
      <p className="hint">بسته‌های بلندمدت معمولاً هر گیگ را ارزان‌تر می‌دهند. اگر می‌دانی تا چند ماه همین سیم‌کارت را داری، دوره بلندتری انتخاب کن.</p>
    </>,
    <>
      <fieldset className="sub-question">
        <legend>چه سهمی از مصرفت ساعت ۲ تا ۷ صبح است یا می‌توانی به این ساعت ببری؟</legend>
        <Options id="night" value={a.night} items={nights} change={value => update('night', value)} />
      </fieldset>
      <fieldset className="sub-question">
        <legend>چه سهمی از مصرفت بین ۷ صبح تا ۱۲ ظهر است؟</legend>
        <Options id="morning" value={a.morning} items={mornings} change={value => update('morning', value)} />
      </fieldset>
      <p className="hint">بعضی اپراتورها برای این ساعت‌ها بسته‌های خیلی ارزان دارند. اگر مطمئن نیستی، «تقریباً هیچ» و «مهم نیست» را انتخاب کن.</p>
    </>,
    <>
      <Options id="preference" value={a.preference} items={preferences} change={value => update('preference', value as Preference)} />
      <details>
        <summary>بودجه، تاریخ شروع و ترافیک داخلی (اختیاری)</summary>
        {textInput('سقف هزینه ماهانه (تومان)', 'budget', 'اگر برنامه‌ای از این بیشتر شود، با هشدار نشانش می‌دهیم.')}
        <label className="input-row">تاریخ اولین خرید (میلادی، پیش‌فرض فردا)<input type="date" min={tomorrow()} value={a.start}
          onChange={event => update('start', event.currentTarget.value)} /></label>
        <label className="input-row">سهم مصرف از سایت‌ها و پیام‌رسان‌های داخلی · {fa(a.domestic)}٪
          <small>بعضی بسته‌ها ترافیک داخلی را نیم‌بها یا کمتر حساب می‌کنند.</small>
          <input type="range" min={0} max={100} step={5} value={a.domestic} onChange={event => update('domestic', +event.currentTarget.value)} /></label>
      </details>
      <label className="check-line"><input type="checkbox" checked={a.personal} onChange={event => update('personal', event.currentTarget.checked)} />
        پیشنهاد اختصاصی دارم (مثل بسته‌های همراهی یا پیشنهاد ویژه اپراتور)</label>
      {a.personal && <div className="form-grid">
        <label className="input-row">اپراتور پیشنهاد<select value={a.personalOperator} onChange={event => update('personalOperator', event.currentTarget.value as Operator)}>
          <option value="">انتخاب کن</option>{currentOps.map(op => <option value={op} key={op}>{operators[op].name}</option>)}</select></label>
        {textInput('حجم (گیگابایت)', 'personalGb')}
        {textInput('قیمت نهایی با مالیات (تومان)', 'personalPrice')}
        {textInput('اعتبار (روز)', 'personalDays')}
        <label className="input-row">ساعت مصرف<select value={a.personalWindow} onChange={event => update('personalWindow', event.currentTarget.value)}>
          <option value="">انتخاب کن</option><option value="all">تمام ساعات</option><option value="night">۲ تا ۷ صبح</option>
          <option value="morning">۶ صبح تا ۱۲ ظهر</option><option value="custom">ساعت دیگر</option></select></label>
        {a.personalWindow === 'custom' && <>
          <label className="input-row">از ساعت<input type="time" value={a.personalFrom} onChange={event => update('personalFrom', event.currentTarget.value)} /></label>
          <label className="input-row">تا ساعت<input type="time" value={a.personalUntil} onChange={event => update('personalUntil', event.currentTarget.value)} /></label>
        </>}
        <label className="check-line"><input type="checkbox" checked={a.personalRepeat} onChange={event => update('personalRepeat', event.currentTarget.checked)} />
          می‌توانم این پیشنهاد را چند بار بخرم</label>
      </div>}
      {currentOps.length === 1 && <p className="hint">سیم‌کارت {simLabel[a.sims[currentOps[0]] ?? (a.sim || 'prepaid')]} {operators[currentOps[0]].name}</p>}
    </>,
  ];

  return <form className="panel quiz" onSubmit={event => { event.preventDefault(); next(); }} noValidate>
    <div className="quiz-header"><span>مرحله {fa(a.step + 1)} از {fa(questions.length)}</span><span>پاسخ‌ها فقط در همین مرورگر می‌مانند</span></div>
    <progress className="progress" aria-label="پیشرفت کوئیز" max={questions.length} value={a.step + 1} />
    <fieldset disabled={pending || !hydrated}>
      <legend><h2 ref={heading} tabIndex={-1}>{questions[a.step]}</h2></legend>
      {steps[a.step]}
    </fieldset>
    {message && <p className="notice notice-error" role="alert">{message}</p>}
    {pending && <p className="notice" role="status">در حال مقایسه بسته‌ها و چیدن برنامه خرید…</p>}
    <div className="quiz-actions">
      <button type="button" className="button button-secondary" disabled={!a.step || pending} onClick={() => { update('step', a.step - 1); focusHeading(); }}>
        <ArrowRight size={16} aria-hidden="true" /> قبلی</button>
      {pending ? <button type="button" className="button button-secondary" onClick={() => { task.current?.cancel(); task.current = null; setPending(false); }}>لغو محاسبه</button>
        : <button type="submit" className="button button-primary" disabled={!hydrated}>
          {a.step === questions.length - 1 ? 'دیدن برنامه خرید' : 'ادامه'} <ArrowLeft size={17} aria-hidden="true" /></button>}
    </div>
  </form>;
}
