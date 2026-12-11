import { operators, type Operator, type Package, type Sim } from './catalog';
import { arNumber, tomorrow } from './format';
import { MAX_MONTHLY_GB } from './planner/index';
import type { Preference, Profile } from './planner/types';

const all = Object.keys(operators) as Operator[];
export const STORAGE = 'bastesanj-quiz-v2';

export const defaultAnswers = {
  step: 0,
  operator: '' as Operator | 'any' | 'multi' | '',
  selected: [] as Operator[],
  sim: '' as Sim | '',
  sims: {} as Partial<Record<Operator, Sim>>,
  volume: '', customGb: '',
  period: '',
  night: '', morning: '0',
  preference: 'balanced' as Preference,
  budget: '', domestic: 0, start: '',
  personal: false, personalOperator: '' as Operator | '', personalGb: '', personalPrice: '', personalDays: '',
  personalWindow: '', personalFrom: '', personalUntil: '', personalRepeat: true,
};
export type Answers = typeof defaultAnswers;

type Choice = readonly [id: string, label: string, hint?: string];
export const simChoices: readonly Choice[] = [
  ['prepaid', 'اعتباری'], ['postpaid', 'دائمی'], ['data', 'سیم‌کارت دیتا یا مودم'],
];
export const volumes: readonly Choice[] = [
  ['3', 'حدود ۳ گیگ', 'پیام‌رسان و وب‌گردی سبک'],
  ['6', 'حدود ۶ گیگ', 'شبکه‌های اجتماعی، کمی ویدئو'],
  ['10', 'حدود ۱۰ گیگ', 'روزی نیم ساعت ویدئو'],
  ['20', 'حدود ۲۰ گیگ', 'روزی یک ساعت ویدئو'],
  ['35', 'حدود ۳۵ گیگ', 'ویدئو و تماس تصویری زیاد'],
  ['50', 'حدود ۵۰ گیگ', 'روزی دو ساعت ویدئو یا بیشتر'],
  ['80', 'حدود ۸۰ گیگ', 'دانلود و استریم سنگین'],
  ['120', 'حدود ۱۲۰ گیگ', 'به جای اینترنت خانگی'],
  ['custom', 'عدد دقیقش را می‌دانم'],
  ['unknown', 'نمی‌دانم؛ کمکم کن تخمین بزنم'],
];
export const periods: readonly Choice[] = [
  ['7', 'یک هفته'], ['30', 'یک ماه'], ['90', 'سه ماه'], ['180', 'شش ماه'], ['365', 'یک سال'],
];
export const nights: readonly Choice[] = [
  ['0', 'تقریباً هیچ', 'ساعت ۲ تا ۷ صبح خوابم و چیزی دانلود نمی‌کنم'],
  ['10', 'کمی', 'حدود یک‌دهم مصرفم'],
  ['25', 'یک‌چهارم', 'مثلاً دانلودها و به‌روزرسانی‌ها را شب می‌گذارم'],
  ['50', 'نصف', 'بخش بزرگی از مصرفم را به این ساعت منتقل می‌کنم'],
  ['75', 'بیشترش', 'بیشتر مصرفم ساعت ۲ تا ۷ صبح است'],
];
export const mornings: readonly Choice[] = [
  ['0', 'مهم نیست یا کم'], ['15', 'کمی'], ['30', 'حدود یک‌سوم'], ['50', 'حدود نصف'],
];
export const preferences: readonly Choice[] = [
  ['balanced', 'پیشنهاد متعادل بسته‌سنج', 'هزینه کم بدون خریدهای پشت سر هم'],
  ['cheap', 'کمترین هزینه', 'حتی اگر لازم باشد بیشتر بسته بخرم'],
  ['easy', 'کمترین دفعات خرید', 'کمی گران‌تر، ولی با خیال راحت'],
];

const number = (input: string) => Number(arNumber(input));
const simIds: readonly Sim[] = ['prepaid', 'postpaid', 'data'];
const windows = ['all', 'night', 'morning', 'custom'];
const validTime = (value: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
const minute = (value: string) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3));

export function getOperators(a: Answers): Operator[] {
  if (a.operator === 'any') return all;
  if (a.operator === 'multi') return all.filter(op => a.selected.includes(op));
  return a.operator ? [a.operator] : [];
}

function inRange(value: string, low: number, high: number, whole = false) {
  const parsed = number(value);
  return value.trim() !== '' && Number.isFinite(parsed) && parsed >= low && parsed <= high && (!whole || Number.isInteger(parsed));
}

export function monthly(a: Answers) {
  return a.volume === 'unknown' || a.volume === 'custom' ? number(a.customGb) : number(a.volume);
}

export function checkAnswers(a: Answers, step: number) {
  switch (step) {
    case 0: return !!a.operator && (a.operator !== 'multi' || a.selected.length >= 2);
    case 1: return !!a.sim;
    case 2: return !!a.volume && Number.isFinite(monthly(a)) && monthly(a) >= 0.1 && monthly(a) <= MAX_MONTHLY_GB;
    case 3: return periods.some(([id]) => id === a.period);
    case 4: return nights.some(([id]) => id === a.night) && mornings.some(([id]) => id === a.morning)
      && Number(a.night) + Number(a.morning) <= 100;
    case 5: return preferences.some(([id]) => id === a.preference) && (!a.start || a.start >= tomorrow())
      && (!a.budget || inRange(a.budget, 1000, 100_000_000, true)) && (!a.personal
        || (getOperators(a).includes(a.personalOperator as Operator)
          && inRange(a.personalGb, 0.1, 10000) && inRange(a.personalDays, 1, 365, true)
          && inRange(a.personalPrice, 1, 100_000_000, true) && windows.includes(a.personalWindow)
          && (a.personalWindow !== 'custom' || (validTime(a.personalFrom) && validTime(a.personalUntil)
            && a.personalFrom !== a.personalUntil))));
    default: return false;
  }
}

export function parseStored(value: string | null): Answers {
  if (!value || value.length > 6000) return { ...defaultAnswers };
  try {
    const raw = JSON.parse(value);
    const state: Answers = { ...defaultAnswers, sims: {} };
    const pick = (list: readonly Choice[], input: unknown) => list.some(([id]) => id === input);
    if (Number.isInteger(raw.step) && raw.step >= 0 && raw.step < 6) state.step = raw.step;
    if ([...all, 'any', 'multi'].includes(raw.operator)) state.operator = raw.operator;
    if (Array.isArray(raw.selected)) state.selected = all.filter(op => raw.selected.includes(op));
    if (simIds.includes(raw.sim)) state.sim = raw.sim;
    for (const op of all) if (simIds.includes(raw.sims?.[op])) state.sims[op] = raw.sims[op];
    if (pick(volumes, raw.volume)) state.volume = raw.volume;
    if (pick(periods, raw.period)) state.period = raw.period;
    if (pick(nights, raw.night)) state.night = raw.night;
    if (pick(mornings, raw.morning)) state.morning = raw.morning;
    if (pick(preferences, raw.preference)) state.preference = raw.preference;
    if (all.includes(raw.personalOperator)) state.personalOperator = raw.personalOperator;
    if (windows.includes(raw.personalWindow)) state.personalWindow = raw.personalWindow;
    if (Number.isInteger(raw.domestic) && raw.domestic >= 0 && raw.domestic <= 100) state.domestic = raw.domestic;
    for (const key of ['customGb', 'budget', 'personalGb', 'personalPrice', 'personalDays'] as const) {
      if (typeof raw[key] === 'string' && /^[۰-۹٠-٩0-9.,٬٫ ]{0,20}$/.test(raw[key])) state[key] = raw[key];
    }
    for (const key of ['personalFrom', 'personalUntil'] as const) if (typeof raw[key] === 'string' && validTime(raw[key])) state[key] = raw[key];
    for (const key of ['personal', 'personalRepeat'] as const) if (typeof raw[key] === 'boolean') state[key] = raw[key];
    if (typeof raw.start === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.start)) state.start = raw.start;
    const incomplete = Array.from({ length: state.step }, (_, step) => step).find(step => !checkAnswers(state, step));
    if (incomplete !== undefined) state.step = incomplete;
    return state;
  } catch {
    return { ...defaultAnswers };
  }
}

/** A user-entered offer, such as a personal MCI Hamrahi or Irancell offer. */
function personalPackage(a: Answers): Package | null {
  if (!a.personal) return null;
  const op = a.personalOperator as Operator;
  const hours: [number, number] | null = a.personalWindow === 'night' ? [120, 420]
    : a.personalWindow === 'morning' ? [360, 720]
      : a.personalWindow === 'custom' ? [minute(a.personalFrom), minute(a.personalUntil)] : null;
  return {
    id: `${op}-local-personal`, name: 'پیشنهاد اختصاصی خودت', operator: op, kind: 'personal', status: 'personal',
    durationDays: number(a.personalDays), priceToman: number(a.personalPrice), taxStatus: 'included', taxBasisPoints: null,
    simTypes: [a.sims[op] ?? a.sim as Sim],
    quotas: [{ mb: Math.floor(number(a.personalGb) * 1024), hours, domesticPermille: 1000, traffic: 'any' }],
    fairUse: null,
    rules: { repeatable: a.personalRepeat, maxPurchases: null, reservable: null, renewal: 'manual', overlap: 'all', priority: 10 },
    conditions: ['این پیشنهاد را خودت وارد کردی؛ قبل از هر خرید، موجود بودنش را در منوی اپراتور بررسی کن.'],
    sourceUrl: operators[op].source, buyUrl: null, ussd: op === 'mci' ? '*1000*211#' : null,
    verifiedAt: new Date().toISOString(),
  };
}

export function fromAnswers(a: Answers): { profile: Profile; personal: Package | null; start: string } {
  const ops = getOperators(a);
  return {
    profile: {
      operators: ops,
      sims: Object.fromEntries(ops.map(op => [op, a.sims[op] ?? a.sim as Sim])),
      monthlyGb: monthly(a),
      days: Number(a.period),
      nightShare: Number(a.night) / 100,
      morningShare: Number(a.morning) / 100,
      domesticShare: a.domestic / 100,
      budget: a.budget ? number(a.budget) : undefined,
    },
    personal: personalPackage(a),
    start: a.start || tomorrow(),
  };
}
