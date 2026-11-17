'use client';

import Link from 'next/link';
import { useLocale } from '@/i18n/LocaleProvider';
import { CONTACT_EMAIL } from '@/lib/contact';
import { BrandText } from '@/components/common/BrandText';

export interface LegalSection { title: string; body: (string | string[])[] }
export interface LegalDoc { title: string; intro: string; sections: LegalSection[] }

const UPDATED = '2026-10-14';

/**
 * Renders a legal document in the visitor's language. The texts live next to
 * each page (FR and EN side by side) instead of in fr.ts: they are documents,
 * not interface strings, and must be reviewed as a whole.
 */
export function LegalPage({ docs, updated: updatedAt = UPDATED }: { docs: { fr: LegalDoc; en: LegalDoc }; updated?: string }) {
  const { locale, t, intlLocale } = useLocale();
  const doc = locale === 'fr' ? docs.fr : docs.en;
  const updated = new Date(`${updatedAt}T12:00:00Z`).toLocaleDateString(intlLocale, { day: 'numeric', month: 'long', year: 'numeric' });
  return (
    <main className="min-h-screen bg-background">
      <article className="mx-auto max-w-3xl px-4 py-10 md:px-6 md:py-14">
        <h1 className="font-display text-3xl font-bold tracking-tight md:text-4xl">{doc.title}</h1>
        <p className="mt-2 text-xs text-muted-foreground">{t('Last updated: {date}', { date: updated })}</p>
        <p className="mt-6 text-sm leading-7 text-muted-foreground"><BrandText>{doc.intro}</BrandText></p>
        {doc.sections.map((s, i) => (
          <section key={s.title} className="mt-8">
            <h2 className="font-display text-lg font-semibold">{i + 1}. {s.title}</h2>
            {s.body.map((block, j) => Array.isArray(block) ? (
              <ul key={j} className="mt-3 list-disc space-y-1.5 pl-5 text-sm leading-7 text-muted-foreground">
                {block.map((item) => <li key={item}><BrandText>{item}</BrandText></li>)}
              </ul>
            ) : (
              <p key={j} className="mt-3 text-sm leading-7 text-muted-foreground"><BrandText>{block}</BrandText></p>
            ))}
          </section>
        ))}
        <p className="mt-10 border-t border-border pt-6 text-sm text-muted-foreground">
          {t('Questions?')} <a href={`mailto:${CONTACT_EMAIL}`} className="text-primary hover:underline">{CONTACT_EMAIL}</a> · <Link href="/contact" className="text-primary hover:underline">{t('Contact')}</Link>
        </p>
      </article>
    </main>
  );
}
