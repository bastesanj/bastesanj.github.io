const numberFormat = new Intl.NumberFormat('fa-IR', { maximumFractionDigits: 2 });
const dateFormat = new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
  timeZone: 'Asia/Tehran', year: 'numeric', month: 'long', day: 'numeric',
});
const timeFormat = new Intl.DateTimeFormat('fa-IR', {
  timeZone: 'Asia/Tehran', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});
const isoDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Tehran', year: 'numeric', month: '2-digit', day: '2-digit',
});

export const fa = (number: number) => numberFormat.format(number);
export const toman = (number: number) => `${fa(number)} تومان`;
export const gb = (mb: number) => mb < 1024 ? `${fa(mb)} مگابایت` : `${fa(mb / 1024)} گیگابایت`;
export const persianDate = (value: string | number) => dateFormat.format(new Date(value));
const yearFormat = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { timeZone: 'Asia/Tehran', year: 'numeric' });
export const persianYear = (value: string | number) => yearFormat.format(new Date(value));
export const persianTime = (value: number) => timeFormat.format(value);
export const isoDay = (value: number) => isoDate.format(value);
export const tomorrow = () => isoDay(Date.now() + 86_400_000);
export const arNumber = (value: string) => value.replace(/[۰-۹٠-٩]/g, digit => String(digit.charCodeAt(0) & 15))
  .replace(/[٫]/g, '.').replace(/[٬,\s]/g, '');
export function clockLabel(minutes: number) {
  const pad = (value: number) => String(value).padStart(2, '0').replace(/[0-9]/g, d => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
  return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
}
/** A tel: link that dials a USSD code; `#` must be escaped in the URI. */
export const dialHref = (code: string) => `tel:${code.replace(/#/g, '%23')}`;
