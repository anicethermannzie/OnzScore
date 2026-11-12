'use client';
import { BrandText } from '@/components/common/BrandText';


import { Mail, MessageCircle } from 'lucide-react';
import { useLocale } from '@/i18n/LocaleProvider';
import { COMPANY_LOCATION, COMPANY_NAME, CONTACT_EMAIL, whatsappLink } from '@/lib/contact';
import { VipText } from '@/components/common/VipText';

export default function ContactPage() {
  const { t } = useLocale();
  const wa = whatsappLink(t('Hello OnzScore, I need help with:'));
  return (
    <main className="min-h-screen bg-background">
      <div className="mx-auto max-w-2xl px-4 py-10 md:px-6 md:py-14">
        <h1 className="font-display text-3xl font-bold tracking-tight md:text-4xl">{t('Contact us')}</h1>
        <p className="mt-3 text-sm leading-7 text-muted-foreground"><VipText>{t('A problem with a payment, your account or VIP? Write to us, we answer within 24 hours.')}</VipText></p>
        <div className="mt-8 grid gap-3">
          {wa && (
            <a href={wa} target="_blank" rel="noopener noreferrer" className="flex items-center gap-4 rounded-xl border border-border bg-card p-5 hover:border-primary">
              <MessageCircle className="h-6 w-6 text-[#25D366]" aria-hidden="true" />
              {/* The number is not printed: one tap opens WhatsApp with the message ready. */}
              <span><span className="block font-semibold">{t('WhatsApp support')}</span><span className="text-sm text-muted-foreground">{t('Tap to write to us on WhatsApp')}</span></span>
            </a>
          )}
          <a href={`mailto:${CONTACT_EMAIL}`} className="flex items-center gap-4 rounded-xl border border-border bg-card p-5 hover:border-primary">
            <Mail className="h-6 w-6 text-primary" aria-hidden="true" />
            <span><span className="block font-semibold">{t('Email')}</span><span className="text-sm text-muted-foreground">{CONTACT_EMAIL}</span></span>
          </a>
        </div>
        <p className="mt-6 text-xs text-muted-foreground">{t('For a payment, include your username and the transaction reference shown after payment.')}</p>
        <p className="mt-10 text-xs text-muted-foreground"><BrandText>{"OnzScore ·"}</BrandText>{COMPANY_NAME} · {COMPANY_LOCATION}</p>
      </div>
    </main>
  );
}
