export const operators = {
  mci: { name: 'همراه اول', color: '#0c77ae', short: 'همراه', source: 'https://mci.ir/internet-plans', logo: '/operators/mci.png' },
  irancell: { name: 'ایرانسل', color: '#a36100', short: 'ایرانسل', source: 'https://irancell.ir/o/1001/mobile-internet-packages', logo: '/operators/irancell.svg' },
  rightel: { name: 'رایتل', color: '#a53782', short: 'رایتل', source: 'https://package.rightel.ir/auth', logo: '/operators/rightel.svg' },
  shatel: { name: 'شاتل موبایل', color: '#4553b8', short: 'شاتل', source: 'https://shatelmobile.ir/plans-tariffs/internet-packages/', logo: '/operators/shatel.svg' },
  aptel: { name: 'آپتل', color: '#b51d18', short: 'آپتل', source: 'https://www.aptel.ir/packages', logo: '/operators/aptel.png' },
  samantel: { name: 'سامانتل', color: '#cc4a0b', short: 'سامانتل', source: 'https://payment.samantel.ir/package', logo: '/operators/samantel.png' },
} as const;

export type Operator = keyof typeof operators;
/** CSS variables for an operator's colour and its logo tile (`.op-logo`, `.operator-tag`). */
export const operatorStyle = (op: Operator): Record<string, string> => ({
  '--operator': operators[op].color, '--logo': `url(${operators[op].logo})`,
});
/** A line-specific offer programme: where to check what an operator offers your own number. */
export type Program = {
  operator: Operator; name: string; kind: 'personal' | 'timed' | 'code' | 'gift' | 'modem';
  sourceUrl: string; ussd: string | null; checkUrl: string | null; app: string | null;
  sims: Sim[]; window: 'night' | 'morning' | null; pitch: string; how: string; details: string;
};
export type Sim = 'prepaid' | 'postpaid' | 'data';
export type Status = 'active' | 'removed' | 'personal' | 'stale' | 'unverified';
export type Kind = 'regular' | 'timed' | 'combo' | 'unlimited' | 'personal' | 'promo' | 'metered';
export type Quota = { mb: number; hours: [number, number] | null; traffic: 'any' | 'domestic' | 'international'; domesticPermille: number };
export type Pricing = { priceToman: number | null; taxStatus: 'included' | 'excluded' | 'unknown'; taxBasisPoints: number | null };
export type Package = Pricing & {
  id: string;
  name: string;
  operator: Operator;
  kind: Kind;
  status: Status;
  durationDays: number | null;
  simTypes: Sim[];
  quotas: Quota[];
  fairUse: { mb: number; after: 'throttle' | 'stop' | 'metered' | 'unknown'; speedKbps: number | null } | null;
  rules: {
    repeatable: boolean | null;
    maxPurchases: number | null;
    reservable: boolean | null;
    overlap: 'all' | 'timed' | 'regular' | 'none' | 'unknown';
    renewal: 'auto' | 'manual' | 'unknown';
    priority: number;
  };
  conditions: string[];
  sourceUrl: string;
  buyUrl: string | null;
  ussd: string | null;
  verifiedAt: string;
};
export type OperatorState = {
  sourceUrl: string;
  lastAttempt: string | null;
  lastSuccess: string | null;
  status: 'ok' | 'partial' | 'unavailable' | 'pending';
};
type Revision = Pricing & { quotaMb: number; durationDays: number | null; status: Status };
export type History = {
  id: string;
  name: string;
  operator: Operator;
  at: string;
  type: 'added' | 'changed' | 'removed' | 'restored';
  before: Revision | null;
  after: Revision;
};
export const kindLabel: Record<Kind, string> = {
  regular: 'عادی', timed: 'ساعت‌دار', combo: 'ترکیبی', unlimited: 'نامحدود',
  personal: 'اختصاصی', promo: 'تشویقی', metered: 'تعرفه‌ای',
};
export const statusLabel: Record<Status, string> = {
  active: 'فعال', removed: 'حذف‌شده', personal: 'اختصاصی', stale: 'قدیمی', unverified: 'نیازمند تأیید',
};
export const simLabel: Record<Sim, string> = {
  prepaid: 'اعتباری', postpaid: 'دائمی', data: 'دیتا',
};
export const totalMb = (item: Package) => item.quotas.reduce((sum, quota) => sum + quota.mb, 0);

export function finalPrice(item: Pricing): number | null {
  if (item.priceToman === null || item.taxStatus === 'unknown') return null;
  if (item.taxStatus === 'included') return item.priceToman;
  return item.taxBasisPoints === null ? null : Math.ceil(item.priceToman * (10000 + item.taxBasisPoints) / 10000);
}
