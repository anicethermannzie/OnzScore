import type { AnchorHTMLAttributes, ButtonHTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

// Gold belongs to VIP: use this button only for VIP actions (subscribe, unlock).
const GOLD_STYLE = {
  background: 'linear-gradient(180deg,#E6C46A,#C08F27)',
  boxShadow: 'inset 0 1px 0 rgba(255,255,255,.5), 0 10px 22px -14px rgba(133,96,28,.9)',
} as const;

const BASE =
  'inline-flex h-[52px] min-w-[44px] items-center justify-center gap-2 rounded-btn px-6 text-[16px] font-bold text-[#271A04] ' +
  'transition-[transform,filter] duration-150 hover:brightness-105 active:translate-y-px ' +
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold-text ' +
  'motion-reduce:transition-none motion-reduce:active:translate-y-0 ' +
  'disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:brightness-100';

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { href?: undefined };
type LinkProps = AnchorHTMLAttributes<HTMLAnchorElement> & { href: string };

/** Renders a real <button>, or a real <a> when `href` is given. */
export function GoldButton(props: ButtonProps | LinkProps) {
  if (props.href !== undefined) {
    const { className, style, ...rest } = props;
    return <a {...rest} className={cn(BASE, className)} style={{ ...GOLD_STYLE, ...style }} />;
  }
  const { className, style, type = 'button', ...rest } = props;
  return <button {...rest} type={type} className={cn(BASE, className)} style={{ ...GOLD_STYLE, ...style }} />;
}
