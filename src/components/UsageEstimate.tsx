import { useEffect, useState } from 'react';
import { fa } from '../lib/format';

const activities = [
  { label: 'شبکه‌های اجتماعی', rate: .2 },
  { label: 'تماشای ویدئو (کیفیت متوسط)', rate: 1.1 },
  { label: 'بازی آنلاین، بدون دانلود بازی', rate: .12 },
  { label: 'تماس تصویری', rate: .55 },
  { label: 'وب‌گردی و پیام‌رسانی', rate: .08 },
];

export default function UsageEstimate({ useValue }: { useValue?: (gb: number) => void }) {
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const [minutes, setMinutes] = useState<number[]>([0, 0, 0, 0, 0]);
  const [downloads, setDownloads] = useState(0);
  const dailyMinutes = minutes.reduce((sum, value) => sum + value, 0);
  const total = Math.ceil((minutes.reduce((sum, value, index) =>
    sum + value * activities[index].rate * 30 / 60, 0) + downloads) * 10) / 10;

  return <>
    <p>زمان تقریبی روزانه را به دقیقه وارد کن. نرخ‌ها تخمینی‌اند و با کیفیت ویدئو و نوع برنامه فرق می‌کنند.</p>
    <div className="measure">
      {activities.map(({ label, rate }, index) => <label key={label}>
        <span>{label}<small> · حدود {fa(rate)} گیگ در ساعت</small></span>
        <input disabled={!ready} type="number" min={0} max={1440} step={5} value={minutes[index]} onChange={event => {
          const value = Math.min(1440, Math.max(0, Number(event.currentTarget.value)));
          setMinutes(previous => previous.map((entry, i) => i === index ? value : entry));
        }} />
      </label>)}
      <label>دانلود و به‌روزرسانی در ماه (گیگابایت)
        <input disabled={!ready} type="number" min={0} max={10000} value={downloads}
          onChange={event => setDownloads(Math.min(10000, Math.max(0, Number(event.currentTarget.value))))} />
      </label>
    </div>
    {dailyMinutes > 1440 && <p className="notice">مجموع استفادهٔ روزانه بیشتر از ۲۴ ساعت است.</p>}
    <p aria-live="polite"><strong>{fa(total)} گیگابایت در ۳۰ روز</strong></p>
    {total >= 0.1 && total <= 2000 && dailyMinutes <= 1440 &&
      (useValue ? <button type="button" className="button button-small" onClick={() => useValue(total)}>استفاده از این مقدار</button>
        : <a className="button button-small" href={`/quiz/?gb=${total}`}>ادامه با این مصرف</a>)}
  </>;
}
