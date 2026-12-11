import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import {
  ArrowLeft, ArrowRight, Calculator, CirclePlay, Clapperboard, Download, House, Image, Layers, MessageCircle,
  MonitorPlay, PenLine, PiggyBank, Receipt, RotateCcw, Router, Scale, Shuffle, Smartphone, Sparkles, Video, Zap,
  type LucideIcon,
} from 'lucide-react';
import { operators, simLabel, type Operator, type Package, type Program, type Sim } from '../lib/catalog';
import { fa, gb, persianDate, toman, tomorrow } from '../lib/format';
import { MAX_MONTHLY_GB } from '../lib/planner/index';
import type { Preference, Profile, Result } from '../lib/planner/types';
import {
  checkAnswers, defaultAnswers, fromAnswers, getOperators, monthly, mornings, nights, parseStored, periods, preferences,
  simChoices, STORAGE, volumes, type Answers,
} from '../lib/quiz';
import { runPlanner } from '../lib/run-planner';
import { readShare, type Share } from '../lib/share';
import Results, { type OfferDraft, type OfferForm } from './Results';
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
const icons: Record<string, LucideIcon> = {
  multi: Layers, any: Shuffle, prepaid: Smartphone, postpaid: Receipt, data: Router,
  '3': MessageCircle, '6': Image, '10': CirclePlay, '20': Video, '35': MonitorPlay, '50': Clapperboard, '80': Download,
  '120': House, custom: PenLine, unknown: Calculator, balanced: Scale, cheap: PiggyBank, easy: Zap,
};
type Item = readonly [id: string, label: string, hint?: string];
type Outcome = { result: Result; profile: Profile; start: string; preference: Preference };

function Options({ id, value, items, change, pick, withIcons = true }: {
  id: string; value: string; items: readonly Item[]; change: (value: string) => void;
  /** Called after a choice is tapped or clicked, but not when it is reached with the keyboard. */
  pick?: (value: string) => void; withIcons?: boolean;
}) {
  const pointer = useRef(false);
  return <div className={items.some(item => item[2]) ? 'choices choices-hints' : 'choices'}>
    {items.map(([key, label, hint]) => {
      const Icon = icons[key];
      const op = key in operators ? operators[key as Operator] : null;
      return <label className={op ? 'choice choice-operator' : 'choice'} key={key} onPointerUp={() => { pointer.current = true; }}
        style={op ? { '--operator': op.color } as CSSProperties : undefined}>
        <input type="radio" name={id} checked={value === key} value={key} onChange={() => change(key)}
          onClick={() => { if (pointer.current) pick?.(key); pointer.current = false; }}
          onKeyDown={() => { pointer.current = false; }} />
        {op ? <span className="choice-mark" aria-hidden="true">{op.short.slice(0, 1)}</span>
          : withIcons && Icon && <span className="choice-icon" aria-hidden="true"><Icon size={18} /></span>}
        <span>{label}{hint && <small>{hint}</small>}</span>
      </label>;
    })}
  </div>;
}

export default function Quiz({ packages, programs = [] }: { packages: Package[]; programs?: Program[] }) {
  const [a, set] = useState<Answers>(defaultAnswers);
  const [hydrated, hydrate] = useState(false);
  const [pending, setPending] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [message, setMessage] = useState('');
  const [offerMessage, setOfferMessage] = useState('');
  const [shared, setShared] = useState<Share | null>(null);
  const task = useRef<ReturnType<typeof runPlanner<'plan'>> | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const latest = useRef({ a, next: () => {} });
  const advancedAt = useRef(0);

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
      const known = volumes.some(([id]) => id === volume);
      stored = { ...stored, volume: known ? volume : 'custom', customGb: known ? stored.customGb : volume, step: Math.min(stored.step, 2) };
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

  function calculate(answers: Answers, focus = true) {
    const { profile, personal, start } = fromAnswers(answers);
    setPending(true);
    try {
      const run = runPlanner<'plan'>({ mode: 'plan', packages: personal ? [...packages, personal] : packages, profile });
      task.current = run;
      run.promise.then(result => setOutcome({ result, profile, start, preference: answers.preference }))
        .catch((error: Error) => (focus ? setMessage : setOfferMessage)(error.message))
        .finally(() => {
          task.current = null;
          setPending(false);
          if (focus) focusHeading();
        });
    } catch {
      setPending(false);
      setMessage('مرورگر نتوانست محاسبه را اجرا کند.');
    }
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
    calculate(a);
  }
  latest.current = { a, next };

  /** Moves on by itself after a tapped choice, when that choice needs nothing else on the same step. */
  function advanceAfter(step: number) {
    setTimeout(() => {
      if (latest.current.a.step !== step || task.current) return;
      advancedAt.current = Date.now();
      latest.current.next();
    }, 260);
  }

  function reset() {
    task.current?.cancel();
    task.current = null;
    setPending(false);
    setOutcome(null);
    setShared(null);
    setMessage('');
    setOfferMessage('');
    set({ ...defaultAnswers, sims: {}, selected: [] });
    history.replaceState(null, '', '/quiz/');
    focusHeading();
  }

  const offer: OfferForm = {
    answers: a,
    pending,
    message: offerMessage,
    submit(operator: Operator, draft: OfferDraft) {
      const changed: Answers = {
        ...a, personal: true, personalOperator: operator, personalGb: draft.gb, personalPrice: draft.price, personalDays: draft.days,
        personalWindow: draft.window, personalFrom: draft.from, personalUntil: draft.until, personalRepeat: draft.repeat,
      };
      if (!checkAnswers(changed, questions.length - 1)) {
        setOfferMessage('حجم (بیشتر از ۰٫۱ گیگ)، قیمت نهایی و اعتبار (۱ تا ۳۶۵ روز) را درست وارد کن.');
        return;
      }
      setOfferMessage('');
      set(changed);
      calculate(changed, false);
    },
    clear() {
      const changed: Answers = { ...a, personal: false };
      setOfferMessage('');
      set(changed);
      calculate(changed, false);
    },
  };

  if (shared) return <section className="panel quiz">
    <h2 ref={heading} tabIndex={-1}>برنامه خریدی که برایت فرستاده‌اند</h2>
    <div className="plan-hero">
      <div className="plan-hero-main">
        <span className="plan-hero-label">{gb(shared.mb)} اینترنت در {fa(shared.days)} روز، با {fa(shared.count)} بار خرید</span>
        <strong className="plan-hero-value">{toman(shared.cost)}<small> کل هزینه</small></strong>
      </div>
    </div>
    {shared.saved !== null && shared.base !== null && shared.saved > 0 && <p className="notice notice-good">یعنی {toman(shared.saved)}
      ({fa(Math.round(shared.saved * 100 / shared.base))}٪) کمتر از خرید بسته ماهانه معمول.</p>}
    <button type="button" className="button button-primary" onClick={reset}>برنامه خودم را بساز <ArrowLeft size={16} aria-hidden="true" /></button>
  </section>;

  if (outcome) {
    const { result, profile, start, preference } = outcome;
    return <section className="panel quiz quiz-result">
      <div className="result-top">
        <div>
          <p className="kicker"><Sparkles size={15} aria-hidden="true" /> نتیجه گیگ‌یار</p>
          <h2 ref={heading} tabIndex={-1}>برنامه خرید تو</h2>
          <p className="result-sub">{gb(result.monthlyGb * 1024)} در ماه · {fa(result.days)} روز از {persianDate(`${start}T12:00:00+03:30`)}
            {profile.nightShare > 0 && ` · ${fa(Math.round(profile.nightShare * 100))}٪ ساعت ۲ تا ۷ صبح`}</p>
        </div>
        <button type="button" className="button button-secondary button-small" onClick={() => { setOutcome(null); focusHeading(); }}>تغییر پاسخ‌ها</button>
      </div>
      <Results result={result} profile={profile} start={start} preference={preference} programs={programs} offer={offer} />
      <p className="table-note">قیمت‌ها نهایی و با مالیات‌اند و از سایت رسمی اپراتورها جمع شده‌اند. قبل از خرید، قیمت را در صفحه خرید هم ببین.</p>
      <button type="button" className="text-link" onClick={reset}><RotateCcw size={15} aria-hidden="true" /> شروع دوباره</button>
    </section>;
  }

  const currentOps = getOperators(a);
  const textInput = (label: string, key: 'customGb' | 'budget' | 'personalGb' | 'personalDays' | 'personalPrice', hint?: string) =>
    <label className="input-row">{label}{hint && <small>{hint}</small>}<input type="text" inputMode={key.includes('Gb') ? 'decimal' : 'numeric'}
      autoComplete="off" maxLength={20} value={a[key]} onChange={event => update(key, event.currentTarget.value)} /></label>;
  const answered: [number, string][] = [];
  if (a.step > 0 && currentOps.length) answered.push([0, a.operator === 'any' ? 'همه اپراتورها' : currentOps.map(op => operators[op].short).join('، ')]);
  if (a.step > 1 && a.sim) answered.push([1, simLabel[a.sim]]);
  if (a.step > 2 && monthly(a)) answered.push([2, `${fa(monthly(a))} گیگ در ماه`]);
  if (a.step > 3 && a.period) answered.push([3, periods.find(([id]) => id === a.period)?.[1] ?? '']);
  if (a.step > 4 && a.night) answered.push([4, a.night === '0' ? 'بدون مصرف شبانه' : `${fa(Number(a.night))}٪ شبانه`]);
  const steps: ReactNode[] = [
    <>
      <Options id="operator" value={a.operator} change={value => update('operator', value as Answers['operator'])}
        pick={value => value !== 'multi' && advanceAfter(0)}
        items={[...opChoices, ['multi', 'چند سیم‌کارت دارم', 'بین چند اپراتور مقایسه کن'], ['any', 'فرقی نمی‌کند', 'هر اپراتوری که ارزان‌تر باشد']]} />
      {a.operator === 'multi' && <fieldset className="sub-question">
        <legend>کدام سیم‌کارت‌ها؟</legend>
        <div className="choices">
          {opChoices.map(([op, label]) => <label className="choice choice-operator" key={op} style={{ '--operator': operators[op].color } as CSSProperties}>
            <input type="checkbox" checked={a.selected.includes(op)} onChange={event =>
              update('selected', event.currentTarget.checked ? [...a.selected, op] : a.selected.filter(item => item !== op))} />
            <span className="choice-mark" aria-hidden="true">{operators[op].short.slice(0, 1)}</span><span>{label}</span>
          </label>)}
        </div>
      </fieldset>}
    </>,
    <>
      <Options id="sim" value={a.sim} items={simChoices} change={value => update('sim', value as Sim)} pick={value => value !== 'data' && advanceAfter(1)} />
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
      {a.sim === 'data' && <p className="notice">در داده‌های فعلی گیگ‌یار فقط رایتل بسته مخصوص سیم‌کارت دیتا و مودم دارد. برای بقیه اپراتورها، پیشنهادهای ویژه مودم را در نتیجه نشانت می‌دهیم.</p>}
    </>,
    <>
      <Options id="volume" value={a.volume} items={volumes} change={value => update('volume', value)}
        pick={value => value !== 'custom' && value !== 'unknown' && advanceAfter(2)} />
      {a.volume === 'unknown' && <div className="estimate"><UsageEstimate useValue={value => update('customGb', String(value))} /></div>}
      {(a.volume === 'custom' || a.volume === 'unknown') && textInput('مصرف ماهانه (گیگابایت)', 'customGb')}
      <p className="hint">مصرف ماه قبل را در اپلیکیشن اپراتور یا بخش «مصرف داده» تنظیمات گوشی می‌بینی.</p>
    </>,
    <>
      <Options id="period" value={a.period} items={periods} change={value => update('period', value)} pick={() => advanceAfter(3)} withIcons={false} />
      <p className="hint">بسته‌های بلندمدت معمولاً هر گیگ را ارزان‌تر می‌دهند. اگر می‌دانی تا چند ماه همین سیم‌کارت را داری، دوره بلندتری انتخاب کن.</p>
    </>,
    <>
      <fieldset className="sub-question">
        <legend>چه سهمی از مصرفت ساعت ۲ تا ۷ صبح است یا می‌توانی به این ساعت ببری؟</legend>
        <Options id="night" value={a.night} items={nights} change={value => update('night', value)} withIcons={false} />
      </fieldset>
      <fieldset className="sub-question">
        <legend>چه سهمی از مصرفت بین ۷ صبح تا ۱۲ ظهر است؟</legend>
        <Options id="morning" value={a.morning} items={mornings} change={value => update('morning', value)} withIcons={false} />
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
      {!a.personal && <p className="hint">نمی‌دانی داری یا نه؟ در نتیجه می‌گوییم کجا ببینی.</p>}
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

  /** The first «ادامه» right after the quiz moved on by itself was meant for the step just answered, so it is used up there. */
  function submit() {
    const since = Date.now() - advancedAt.current;
    advancedAt.current = 0;
    if (since > 700) next();
  }

  return <form className="panel quiz" onSubmit={event => { event.preventDefault(); submit(); }} noValidate>
    <div className="quiz-header"><span>مرحله {fa(a.step + 1)} از {fa(questions.length)}</span><span>پاسخ‌ها فقط در همین مرورگر می‌مانند</span></div>
    <div className="progress-steps" aria-hidden="true">{questions.map((_, index) =>
      <span key={index} className={index < a.step ? 'is-done' : index === a.step ? 'is-current' : undefined} />)}</div>
    <progress className="sr-only" aria-label="پیشرفت کوئیز" max={questions.length} value={a.step + 1} />
    {answered.length > 0 && <div className="answered" role="group" aria-label="پاسخ‌های قبلی">{answered.map(([step, label]) =>
      <button type="button" key={step} className="answer-chip" onClick={() => { update('step', step); focusHeading(); }}>{label}</button>)}</div>}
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
