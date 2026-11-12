'use client';
import { BrandText } from '@/components/common/BrandText';


import { cn } from '@/lib/utils';
import { BrandLogo } from '@/components/common/BrandLogo';
import { useT } from '@/i18n/LocaleProvider';
import Link from 'next/link';
import { ArrowLeft, BarChart3, Star, Activity } from 'lucide-react';
import styles from './auth.module.css';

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
  // Public authentication has its own layout, separate from the match workspace.
  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <Link href="/decouvrir" aria-label="OnzScore"><BrandLogo /></Link>
        <Link href="/decouvrir" className={styles.back}><ArrowLeft size={16} aria-hidden="true" /><BrandText>{t('Back to OnzScore')}</BrandText></Link>
      </header>
      <main className={styles.layout}>
        <aside className={styles.intro}>
          <h1>{t('Football statistics and match analysis')}</h1>
          <p><BrandText>{t('OnzScore calculates the probability of every football match, and shows you why.')}</BrandText></p>
          <ul className={styles.features}>
            <li><BarChart3 aria-hidden="true" />{t('Read the analysis')}</li>
            <li><Activity aria-hidden="true" />{t('Team streaks')}</li>
            <li><Star aria-hidden="true" />{t('Favorites')}</li>
          </ul>
        </aside>
        <section className={cn(styles.panel, className)}>
          <h2>{title}</h2>
          <p className={styles.subtitle}><BrandText>{subtitle}</BrandText></p>
          <div className={styles.content}>{children}</div>
        </section>
      </main>
      <p className={styles.disclaimer}>{t('Statistics for information only, with no guaranteed result.')}</p>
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
    <div role="alert" className="rounded-btn border border-down/40 bg-down/[0.06] px-4 py-3 text-[15px] text-down">
      {t(message)}
    </div>
  );
}

// ── Success alert ─────────────────────────────────────────────────────────

export function SuccessAlert({ message }: { message: string }) {
  const t = useT();
  return (
    <div role="status" className="rounded-btn border border-pitch/30 bg-tint px-4 py-3 text-[15px] text-pitch">
      {t(message)}
    </div>
  );
}


