import { useState } from 'react';
import { ArrowUpLeft, CalendarPlus, Copy, Download, Send } from 'lucide-react';
import { operators } from '../lib/catalog';
import { fa, gb, persianDate, persianTime, toman } from '../lib/format';
import { downloadCalendar, downloadCard, shareUrl, snapshot } from '../lib/share';
import type { Plan } from '../lib/optimizer/types';

export default function PlanView({ plan, days }: { plan: Plan; days: number }) {
  const [message, setMessage] = useState('');
  const [manualLink, setManualLink] = useState('');
  const groups = Object.values(plan.purchases.reduce<Record<string, { name: string; count: number }>>((acc, entry) => {
    acc[entry.package.id] ??= { name: entry.package.name, count: 0 };
    acc[entry.package.id].count++;
    return acc;
  }, {}));

  async function copy() {
    const url = shareUrl(snapshot(plan, days));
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
      await downloadCard(plan, days);
      setMessage('تصویر نتیجه آماده شد.');
    } catch {
      setMessage('ساخت تصویر در این مرورگر انجام نشد.');
    }
  }

  function telegram() {
    const value = shareUrl(snapshot(plan, days));
    const text = plan.savings?.amount
      ? `با گیگ‌یار هزینه برنامه خریدم ${toman(plan.savings.amount)} کمتر شد.`
      : 'برنامه خرید اینترنت من در گیگ‌یار';
    window.open(`https://t.me/share/url?url=${encodeURIComponent(value)}&text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
  }

  return <>
    <dl className="metrics">
      <div><dt>هزینه کل با مالیات</dt><dd>{toman(plan.costToman)}</dd></div>
      <div><dt>میانگین هزینه ۳۰ روز</dt><dd>{toman(plan.monthlyToman)}</dd></div>
      <div><dt>هزینه هر گیگ مصرف‌شده</dt><dd>{toman(plan.effectiveTomanPerGb)}</dd></div>
      <div><dt>حجم قابل پوشش</dt><dd>{gb(plan.requiredMb)}</dd></div>
      <div><dt>حجم برنامه‌ریزی‌شده برای خرید</dt><dd>{gb(plan.includedMb)}</dd></div>
      <div><dt>حجم بلااستفاده برآوردی</dt><dd>{gb(plan.unusedMb)}</dd></div>
    </dl>
    {plan.savings ? <p className="notice">
      {plan.savings.amount > 0
        ? <strong>{toman(plan.savings.amount)} صرفه‌جویی برآوردی ({fa(plan.savings.percent)}٪)</strong>
        : <strong>هزینه برابر با خرید عادی هم‌ارز است.</strong>}
      {' '}مبنای مقایسه {plan.savings.label} با هزینه {toman(plan.savings.baseline)} برای همین مصرف و مدت است.
    </p> : <p className="notice">صرفه‌جویی قابل گزارش نیست. مبنای عادی هم‌ارز پیدا نشد یا این پیشنهاد از آن گران‌تر است.</p>}
    <p><strong>{fa(plan.purchases.length)} نوبت خرید:</strong> {groups.map(group => `${group.name} (${fa(group.count)} بار)`).join('، ')}</p>
    <h3>زمان‌بندی خرید و تمدید</h3>
    <ol className="timeline">
      {plan.purchases.map(({ package: item, activatesAt, expiresAt, priceToman, canReserve }, index) => (
        <li key={`${item.id}-${index}`}>
          <time dateTime={new Date(activatesAt).toISOString()}>{persianDate(activatesAt)} · حدود ساعت {persianTime(activatesAt)}</time>
          <strong>{item.name}</strong> · {operators[item.operator].name} · {toman(priceToman)}
          <p>اعتبار تا {persianDate(expiresAt)} در صورت باقی‌ماندن حجم.{canReserve && ' امکان رزرو پیش از پایان بسته قبلی را در منوی اپراتور بررسی کن.'}</p>
          {item.rules.renewal === 'auto' && <p>اگر بسته بعدی متفاوت است، وضعیت تمدید خودکار را در اپراتور بررسی کن.</p>}
          {item.conditions.map(condition => <p key={condition}>{condition}</p>)}
          {item.ussd && <p>منوی دستوری <bdi dir="ltr">{item.ussd}</bdi></p>}
          {item.buyUrl && <a href={item.buyUrl} className="text-link">خرید از {operators[item.operator].name} <ArrowUpLeft size={14} aria-hidden="true" /></a>}
        </li>
      ))}
    </ol>
    <p>زمان‌ها بر اساس الگوی مصرف تخمینی و ساعت ایران‌اند. فعال‌سازی، هزینه و مانده را در اپراتور بررسی کن.</p>
    <div className="share-actions">
      <button type="button" className="button button-secondary" onClick={copy}><Copy size={16} aria-hidden="true" /> کپی پیوند</button>
      <button type="button" className="button button-secondary" onClick={image}><Download size={16} aria-hidden="true" /> کارت تصویری</button>
      <button type="button" className="button button-secondary" onClick={() => downloadCalendar(plan)}><CalendarPlus size={16} aria-hidden="true" /> یادآوری تقویم</button>
      <button type="button" className="button button-secondary" onClick={telegram}><Send size={16} aria-hidden="true" /> ارسال به تلگرام</button>
    </div>
    {manualLink && <label>پیوند نتیجه <input type="text" dir="ltr" readOnly value={manualLink} onFocus={event => event.currentTarget.select()} /></label>}
    <p role="status">{message}</p>
  </>;
}
