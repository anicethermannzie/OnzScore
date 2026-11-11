'use client';

import { cn } from '@/lib/utils';
import { BrandLogo } from '@/components/common/BrandLogo';
import { useT } from '@/i18n/LocaleProvider';

// ── Brand logo ─────────────────────────────────────────────────────────────

export function OnzScoreLogo({ className }: { className?: string }) {
  return <BrandLogo className={cn('text-primary', className)} />;
}

// ── Shared form wrapper ────────────────────────────────────────────────────

interface AuthFormProps {
  title:      string;
  subtitle:   string;
  children:   React.ReactNode;
  className?: string;
}

export function AuthForm({ title, subtitle, children, className }: AuthFormProps) {
  const t = useT();
  // In the v3 shell: one white block on the field. The header already names the page.
  return (
    <div className={cn('mx-3.5 mt-3 rounded-card border border-chalk bg-surface px-5 pb-6 pt-6 text-ink', className)}>
      <h2 className="font-display text-[24px] font-bold leading-tight text-ink">{title}</h2>
      <p className="mt-1.5 text-[15px] leading-relaxed text-ink-muted">{subtitle}</p>
      <div className="mt-6">{children}</div>
      <p className="mt-6 text-center text-[13.5px] leading-snug text-ink-muted">{t('Statistics for information only, with no guaranteed result.')}</p>
    </div>
  );
}

// ── Input field wrapper (label + input + optional error) ──────────────────

interface FieldProps {
  label:      string;
  htmlFor:    string;
  error?:     string;
  children:   React.ReactNode;
}

export function Field({ label, htmlFor, error, children }: FieldProps) {
  const t = useT();
  return (
    <div className="space-y-1.5">
      <label
        htmlFor={htmlFor}
        className="block text-[14px] font-semibold text-ink"
      >
        {label}
      </label>
      {children}
      {error && (
        <p className="text-[13.5px] text-down">{t(error)}</p>
      )}
    </div>
  );
}

// ── Styled base input ──────────────────────────────────────────────────────

export function AuthInput(props: React.InputHTMLAttributes<HTMLInputElement> & { error?: boolean }) {
  const { error, className, ...rest } = props;
  return (
    <input
      className={cn(
        'h-12 w-full rounded-btn border px-3.5 text-[16px]',
        'bg-surface text-ink placeholder:text-ink-muted',
        'outline-none transition-colors duration-150 motion-reduce:transition-none',
        'border-[#B9C7C0] focus:border-pitch focus:ring-2 focus:ring-pitch/20',
        error && 'border-down focus:border-down focus:ring-down/20',
        className
      )}
      {...rest}
    />
  );
}

// ── "or" divider ──────────────────────────────────────────────────────────

export function OrDivider() {
  const t = useT();
  return (
    <div className="flex items-center gap-3 my-5">
      <div className="h-px flex-1 bg-chalk" />
      <span className="text-[13.5px] text-ink-muted">{t('or')}</span>
      <div className="h-px flex-1 bg-chalk" />
    </div>
  );
}

// ── Error alert ───────────────────────────────────────────────────────────

export function ErrorAlert({ message }: { message: string }) {
  const t = useT();
  return (
    <div className="rounded-btn border border-down/40 bg-down/[0.06] px-4 py-3 text-[15px] text-down">
      {t(message)}
    </div>
  );
}

// ── Success alert ─────────────────────────────────────────────────────────

export function SuccessAlert({ message }: { message: string }) {
  const t = useT();
  return (
    <div className="rounded-btn border border-pitch/30 bg-tint px-4 py-3 text-[15px] text-pitch">
      {t(message)}
    </div>
  );
}


