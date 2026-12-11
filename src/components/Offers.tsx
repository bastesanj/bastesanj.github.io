import { useState, type CSSProperties } from 'react';
import { ArrowUpLeft, Check, Copy, Gift, KeyRound, Moon, Phone, Router, Sparkles, Sunrise } from 'lucide-react';
import { operatorStyle, type Program } from '../lib/catalog';
import { dialHref } from '../lib/format';

const icons = { personal: Sparkles, timed: Moon, code: KeyRound, gift: Gift, modem: Router };

/** A USSD code as a tap-to-dial link, with an optional copy button for desktop users. */
export function Dial({ code, copyable = false }: { code: string; copyable?: boolean }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {}
  }
  return <span className="dial-wrap">
    <a className="dial" href={dialHref(code)}><Phone size={14} aria-hidden="true" /> <bdi dir="ltr">{code}</bdi></a>
    {copyable && <button type="button" className="dial-copy" onClick={copy} aria-label={`کپی کد ${code}`}>
      {copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}</button>}
  </span>;
}

/** Keeps USSD codes inside Persian sentences in left-to-right order. */
function withCodes(text: string) {
  return text.split(/(\*[0-9*]+#)/).map((part, index) => index % 2 ? <bdi key={index} dir="ltr">{part}</bdi> : part);
}

/** `badge` adds the operator's logo to the icon, for lists that mix operators. */
export function Offer({ program, copyable = false, badge = false }: { program: Program; copyable?: boolean; badge?: boolean }) {
  const Icon = program.window === 'morning' ? Sunrise : icons[program.kind];
  return <li className={`offer offer-${program.kind}`}>
    <span className="offer-icon"><Icon size={19} aria-hidden="true" />
      {badge && <span className="op-logo offer-badge" style={operatorStyle(program.operator) as CSSProperties} aria-hidden="true" />}</span>
    <div>
      <strong>{program.name}</strong>
      <p>{withCodes(program.pitch)}</p>
      <p className="offer-how">{withCodes(program.how)}</p>
      <div className="offer-actions">
        {program.ussd && <Dial code={program.ussd} copyable={copyable} />}
        {program.checkUrl && <a className="text-link" href={program.checkUrl} target="_blank" rel="noopener">
          {program.kind === 'code' ? 'استفاده از کد' : program.kind === 'gift' ? `نصب ${program.app ?? 'اپلیکیشن'}` : 'دیدن پیشنهادهای خطم'}
          <ArrowUpLeft size={14} aria-hidden="true" /></a>}
        {program.sourceUrl !== program.checkUrl && <a className="text-link quiet-link" href={program.sourceUrl} target="_blank" rel="noopener">شرایط رسمی</a>}
      </div>
    </div>
  </li>;
}

/** Programs an operator offers this kind of SIM, keeping time-of-day offers to people who use those hours. */
export function relevantPrograms(programs: Program[], operator: string, sim: string, usage?: { nightShare: number; morningShare: number }) {
  return programs.filter(item => item.operator === operator && item.sims.includes(sim as Program['sims'][number])
    && (!item.window || !usage || (item.window === 'night' ? usage.nightShare : usage.morningShare) > 0));
}
