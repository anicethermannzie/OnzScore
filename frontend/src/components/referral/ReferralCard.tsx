'use client';

import { useEffect, useState } from 'react';
import { Check, Copy, Gift, MessageCircle, Share2 } from 'lucide-react';
import { billingApi, type ReferralSummary } from '@/lib/api';
import { useLocale } from '@/i18n/LocaleProvider';
import { inviteMessage } from '@/lib/referral';
import { VipText } from '@/components/common/VipText';

/**
 * Parrainage: the user's code and link, one-tap WhatsApp sharing, and the
 * results. Days are earned when an invited friend makes a first payment.
 */
export function ReferralCard() {
  const { t, locale } = useLocale();
  const [data, setData] = useState<ReferralSummary | null>(null);
  const [failed, setFailed] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let alive = true;
    billingApi.referral()
      .then(({ data: d }) => { if (alive) setData(d); })
      .catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, []);

  if (failed) return null;

  const message = data ? inviteMessage(data.link, locale === 'fr' ? 'fr' : 'en') : '';
  const copy = async () => {
    if (!data) return;
    try { await navigator.clipboard.writeText(data.link); setCopied(true); setTimeout(() => setCopied(false), 2000); }
    catch { /* clipboard blocked: the link stays visible to copy by hand */ }
  };
  const share = async () => {
    try { await navigator.share({ title: 'OnzScore', text: message }); } catch { /* cancelled */ }
  };
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  return (
    <section id="referral" aria-label={t('Referral')} className="scroll-mt-52 rounded-card border border-chalk bg-surface p-5">
      <h2 className="flex items-start gap-3 text-[19px] font-bold leading-snug text-ink">
        <Gift className="mt-0.5 h-5 w-5 shrink-0 text-pitch" strokeWidth={2} aria-hidden="true" />
        <span><VipText>{t('Invite your friends, earn VIP days')}</VipText></span>
      </h2>
      <p className="mt-2 text-[15px] leading-relaxed text-ink-muted">
        <VipText>{t('{days} VIP days for you for each friend who signs up with your link and takes their first VIP.', { days: data?.rewardDays ?? 7 })}</VipText>
      </p>

      {data ? (
        <>
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <div className="rounded-btn border border-dashed border-gold bg-gold-bg px-4 py-2">
              <p className="text-[13px] text-ink-muted">{t('Your code')}</p>
              <p className="text-xl font-bold tabular-nums text-gold-text">{data.code}</p>
            </div>
            <a href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noopener noreferrer"
              className="inline-flex h-12 items-center gap-2 rounded-btn bg-pitch px-5 text-[15px] font-bold text-white transition-colors hover:bg-pitch-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pitch motion-reduce:transition-none">
              <MessageCircle className="h-4 w-4" aria-hidden="true" /> {t('Share on WhatsApp')}
            </a>
            {canShare && (
              <button type="button" onClick={() => void share()} className="inline-flex h-12 items-center gap-2 rounded-btn border border-chalk bg-surface px-5 text-[15px] font-bold text-pitch transition-colors hover:bg-tint focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pitch motion-reduce:transition-none">
                <Share2 className="h-4 w-4" aria-hidden="true" /> {t('Share')}
              </button>
            )}
          </div>
          <div className="mt-3 flex items-center gap-2">
            <input readOnly value={data.link} aria-label={t('Your invite link')} onFocus={(e) => e.currentTarget.select()}
              className="h-11 min-w-0 flex-1 rounded-btn border border-chalk bg-field px-3 text-[14px] text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-pitch" />
            <button type="button" onClick={() => void copy()} className="inline-flex h-11 items-center gap-1.5 rounded-btn border border-chalk bg-surface px-4 text-[14px] font-bold text-pitch transition-colors hover:bg-tint focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pitch motion-reduce:transition-none">
              {copied ? <Check className="h-4 w-4 text-pitch" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />} {copied ? t('Copied') : t('Copy')}
            </button>
          </div>
          <dl className="mt-5 grid grid-cols-3 gap-px overflow-hidden rounded-btn border border-chalk bg-chalk text-center">
            <div className="bg-surface p-3"><dt className="text-[13px]  text-ink-muted">{t('Signed up')}</dt><dd className="mt-1 tabular-nums text-lg font-semibold">{data.invited}</dd></div>
            <div className="bg-surface p-3"><dt className="text-[13px]  text-ink-muted">{t('Paid')}</dt><dd className="mt-1 tabular-nums text-lg font-semibold">{data.paid}</dd></div>
            <div className="bg-surface p-3"><dt className="text-[13px]  text-ink-muted"><VipText>{t('VIP days earned')}</VipText></dt><dd className="mt-1 tabular-nums text-lg font-bold text-gold-text">{data.daysEarned}</dd></div>
          </dl>
          <p className="mt-3 text-[13px] leading-relaxed text-ink-muted"><VipText>{t('Days are added after your friend’s first payment and stack with your current VIP. Friends must be 18 or older.')}</VipText></p>
        </>
      ) : (
        <div className="mt-5 h-24 animate-pulse rounded-lg bg-field" />
      )}
    </section>
  );
}
