import Link from 'next/link';
import { cn } from '@/lib/utils';

/** A white block on the field: 16px radius, chalk border. The unit every v3 screen is built from. */
export function Block({ children, className, as: Tag = 'section', ...rest }: {
  children: React.ReactNode; className?: string; as?: 'section' | 'div'; 'aria-label'?: string;
}) {
  return <Tag {...rest} className={cn('mx-3.5 mt-4 overflow-hidden rounded-card border border-chalk bg-surface shadow-block', className)}>{children}</Tag>;
}

export const primaryButton =
  'inline-flex h-11 items-center justify-center rounded-btn bg-pitch px-5 text-[15px] font-bold text-white shadow-btn ' +
  'transition-[transform,box-shadow,background-color] duration-150 hover:bg-pitch-2 active:translate-y-px active:shadow-none ' +
  'motion-reduce:transition-none motion-reduce:active:translate-y-0 ' +
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pitch disabled:opacity-60';

/** Empty or error state: what happened, in one or two sentences, and one thing to do about it. */
export function StateBlock({ title, text, action, alert = false }: {
  title: string; text?: string; alert?: boolean;
  action?: { label: string; href?: string; onClick?: () => void };
}) {
  return (
    <Block as="div" className="px-5 py-10 text-center">
      <div role={alert ? 'alert' : undefined}>
        <p className="text-[16px] font-semibold text-ink">{title}</p>
        {text && <p className="mx-auto mt-2 max-w-[38ch] text-[15px] leading-relaxed text-ink-muted">{text}</p>}
      </div>
      {action && (action.href
        ? <Link href={action.href} className={cn(primaryButton, 'mt-5')}>{action.label}</Link>
        : <button type="button" onClick={action.onClick} className={cn(primaryButton, 'mt-5')}>{action.label}</button>)}
    </Block>
  );
}
