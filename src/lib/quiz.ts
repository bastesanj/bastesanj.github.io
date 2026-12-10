import { operators, type Operator, type Package, type Sim } from './catalog';
import { arNumber, tomorrow } from './format';
import type { Preference, Request, Usage } from './optimizer/types';

const all = Object.keys(operators) as Operator[];
export const defaultAnswers = {
  step: 0, operator: '' as Operator | 'any' | 'multi' | '',
  selected: [] as Operator[], sim: '' as Sim | '', sims: {} as Partial<Record<Operator, Sim>>,
  mix: true, volume: '', customGb: '', period: '', usage: '' as Usage | '', shift: 40,
  preference: '' as Preference | '', budget: '', domestic: 0, start: '',
  personal: false, personalOperator: '' as Operator | '', personalGb: '', personalPrice: '', personalDays: '',
  personalWindow: '', personalFrom: '', personalUntil: '', personalRepeat: false, personalOverlap: false,
};
export type Answers = typeof defaultAnswers;
export const periods = [
  ['7', 'هفتگی'], ['30', 'ماهانه'], ['90', 'سه‌ماهه'],
  ['180', 'شش‌ماهه'], ['365', 'سالانه'], ['flex', 'فرقی نداره، فقط به‌صرفه باشه'],
] as const;
export const volumes = [
  ['4', 'کمتر از ۵ گیگ'], ['15', '۵ تا ۱۵ گیگ'], ['30', '۱۵ تا ۳۰ گیگ'],
  ['50', '۳۰ تا ۵۰ گیگ'], ['100', '۵۰ تا ۱۰۰ گیگ'], ['200', '۱۰۰ تا ۲۰۰ گیگ'],
  ['300', '۲۰۰ تا ۳۰۰ گیگ'], ['high', 'بیشتر از ۳۰۰ گیگ'], ['custom', 'وارد کردن مقدار دلخواه'],
  ['unknown', 'نمی‌دونم'],
] as const;
export const timings = [
  ['uniform', 'تمام ساعات شبانه‌روز'], ['morning', 'صبح تا ظهر'], ['evening', 'بعدازظهر و شب'],
  ['night', 'نیمه‌شب تا صبح'], ['scheduled', 'دانلودهای سنگینم رو می‌تونم زمان‌بندی کنم'],
] as const;
export const preferences = [
  ['economy', 'کمترین هزینه ممکن'], ['convenience', 'کمترین دفعات خرید بسته'],
  ['balanced', 'تعادل بین قیمت و راحتی'],
] as const;
const number = (input: string) => Number(arNumber(input));
const simList: readonly Sim[] = ['prepaid', 'postpaid', 'data'];
const allowedWindow = ['all', 'night', 'morning', 'custom'];
const validTime = (value: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
const minute = (value: string) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3));

export function getOperators(a: Answers) {
  if (a.operator === 'any') return all;
  if (a.operator === 'multi') return a.selected;
  return a.operator ? [a.operator] : [];
}

function inRange(value: string, low: number, high: number, whole = false) {
  const parsed = number(value);
  return Number.isFinite(parsed) && parsed >= low && parsed <= high && (!whole || Number.isInteger(parsed));
}

export function monthly(a: Answers) {
  return a.volume === 'unknown' || a.volume === 'custom' || a.volume === 'high' ? number(a.customGb) : number(a.volume);
}

export function checkAnswers(a: Answers, step: number) {
  switch (step) {
    case 0: return !!a.operator && (a.operator !== 'multi' || a.selected.length >= 2);
    case 1: return !!a.sim;
    case 2: return !!a.volume && Number.isFinite(monthly(a))
      && monthly(a) >= (a.volume === 'high' ? 300.01 : 0.1) && monthly(a) <= 10000;
    case 3: return !!a.period;
    case 4: return !!a.usage;
    case 5: return !!a.preference && (!a.start || a.start >= tomorrow()) && (!a.budget || inRange(a.budget, 1, 100_000_000, true)) && (!a.personal
      || (getOperators(a).includes(a.personalOperator as Operator)
        && inRange(a.personalGb, 0.1, 10000) && inRange(a.personalDays, 1, 365, true)
        && inRange(a.personalPrice, 1, 100_000_000, true) && allowedWindow.includes(a.personalWindow)
        && (a.personalWindow !== 'custom' || validTime(a.personalFrom) && validTime(a.personalUntil)
          && a.personalFrom !== a.personalUntil)));
    default: return false;
  }
}

export function parseStored(value: string | null): Answers {
  if (!value || value.length > 6000) return { ...defaultAnswers };
  try {
    const raw = JSON.parse(value);
    const state: Answers = { ...defaultAnswers, sims: {} };
    if (Number.isInteger(raw.step) && raw.step >= 0 && raw.step < 6) state.step = raw.step;
    if ([...all, 'any', 'multi'].includes(raw.operator)) state.operator = raw.operator;
    if (Array.isArray(raw.selected)) state.selected = all.filter(op => raw.selected.includes(op));
    if (simList.includes(raw.sim)) state.sim = raw.sim;
    for (const op of all) if (simList.includes(raw.sims?.[op])) state.sims[op] = raw.sims[op];
    if (volumes.some(([id]) => id === raw.volume)) state.volume = raw.volume;
    if (periods.some(([id]) => id === raw.period)) state.period = raw.period;
    if (timings.some(([id]) => id === raw.usage)) state.usage = raw.usage;
    if (preferences.some(([id]) => id === raw.preference)) state.preference = raw.preference;
    if (all.includes(raw.personalOperator)) state.personalOperator = raw.personalOperator;
    if (allowedWindow.includes(raw.personalWindow)) state.personalWindow = raw.personalWindow;
    for (const key of ['shift', 'domestic'] as const) if (Number.isInteger(raw[key]) && raw[key] >= 0 && raw[key] <= 100) state[key] = raw[key];
    for (const key of ['customGb', 'budget', 'personalGb', 'personalPrice', 'personalDays'] as const) {
      if (typeof raw[key] === 'string' && /^[۰-۹٠-٩0-9.,٬٫ ]{0,20}$/.test(raw[key])) state[key] = raw[key];
    }
    for (const key of ['personalFrom', 'personalUntil'] as const) if (typeof raw[key] === 'string' && validTime(raw[key])) state[key] = raw[key];
    for (const key of ['mix', 'personal', 'personalRepeat', 'personalOverlap'] as const) if (typeof raw[key] === 'boolean') state[key] = raw[key];
    if (typeof raw.start === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.start)) state.start = raw.start;
    const incomplete = Array.from({ length: state.step }, (_, step) => step).find(step => !checkAnswers(state, step));
    if (incomplete !== undefined) state.step = incomplete;
    return state;
  } catch {
    return { ...defaultAnswers };
  }
}

export function fromAnswers(a: Answers) {
  const op = a.personalOperator as Operator;
  const start = a.start || tomorrow();
  const personal: Package | null = a.personal ? {
    id: `${op}-local-personal`, name: 'بسته اختصاصی واردشده', operator: op, kind: 'personal', status: 'personal',
    durationDays: number(a.personalDays), priceToman: number(a.personalPrice), taxStatus: 'included',
    taxBasisPoints: null, simTypes: [a.sims[op] ?? a.sim as Sim],
    quotas: [{ mb: Math.floor(number(a.personalGb) * 1024),
      hours: a.personalWindow === 'night' ? [120, 420] : a.personalWindow === 'morning' ? [360, 720]
        : a.personalWindow === 'custom' ? [minute(a.personalFrom), minute(a.personalUntil)] : null,
      domesticPermille: 1000, traffic: 'any' }],
    fairUse: null, rules: { repeatable: a.personalRepeat, maxPurchases: null, reservable: null, renewal: 'manual',
      overlap: a.personalOverlap ? 'regular' : 'unknown', priority: a.personalWindow === 'all' ? 10 : 0 },
    conditions: ['موجودی و شرایط این بسته را خودت تأیید کردی. قبل از خرید بعدی دوباره پیشنهاد خط را بررسی کن.'],
    sourceUrl: operators[op].source, buyUrl: op === 'mci' ? 'https://mci.ir/setare1000' : operators[op].source,
    ussd: op === 'mci' ? '*1000*211#' : null, verifiedAt: new Date().toISOString(),
  } : null;
  const request: Request = {
    lines: getOperators(a).map(operator => ({ operator, sim: a.sims[operator] ?? a.sim as Sim })),
    mixLines: a.operator === 'multi' && a.mix,
    monthlyGb: monthly(a), days: a.period === 'flex' ? 90 : Number(a.period), startDate: start,
    usage: a.usage as Usage, shiftPercent: a.shift, domesticPercent: a.domestic,
    budgetToman: a.budget ? number(a.budget) : undefined, confirmedIds: personal ? [personal.id] : undefined,
  };
  return { request, personal };
}
