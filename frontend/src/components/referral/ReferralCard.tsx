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
    <section className="rounded-2xl border border-vip/30 bg-gradient-to-br from-[#16130b] via-[#0e0f0d] to-[#0b0d0c] p-5 sm:p-7">
      <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-vip"><Gift className="h-3.5 w-3.5" aria-hidden="true" /> {t('Referral')}</p>
      <h2 className="mt-2 text-xl font-semibold"><VipText>{t('Invite your friends, earn VIP days')}</VipText></h2>
      <p className="mt-1 text-sm text-white/55">
        <VipText>{t('{days} VIP days for you for each friend who signs up with your link and takes their first VIP.', { days: data?.rewardDays ?? 7 })}</VipText>
      </p>

      {data ? (
        <>
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <div className="rounded-lg border border-dashed border-vip/50 bg-vip/[0.06] px-4 py-2">
              <p className="text-[10px] uppercase tracking-[0.16em] text-white/45">{t('Your code')}</p>
              <p className="font-mono text-xl font-bold tracking-[0.2em] text-vip">{data.code}</p>
            </div>
            <a href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-lg bg-vip px-4 py-3 text-sm font-semibold text-vip-foreground transition hover:brightness-110">
              <MessageCircle className="h-4 w-4" aria-hidden="true" /> {t('Share on WhatsApp')}
            </a>
            {canShare && (
              <button type="button" onClick={() => void share()} className="inline-flex items-center gap-2 rounded-lg border border-vip/60 px-4 py-3 text-sm font-semibold text-vip transition hover:bg-vip/10">
                <Share2 className="h-4 w-4" aria-hidden="true" /> {t('Share')}
              </button>
            )}
          </div>
          <div className="mt-3 flex items-center gap-2">
            <input readOnly value={data.link} aria-label={t('Your invite link')} onFocus={(e) => e.currentTarget.select()}
              className="min-w-0 flex-1 rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-xs text-white/70" />
            <button type="button" onClick={() => void copy()} className="inline-flex items-center gap-1.5 rounded-lg border border-vip/60 px-3 py-2 text-xs font-semibold text-vip transition hover:bg-vip/10">
              {copied ? <Check className="h-3.5 w-3.5 text-vip" aria-hidden="true" /> : <Copy className="h-3.5 w-3.5" aria-hidden="true" />} {copied ? t('Copied') : t('Copy')}
            </button>
          </div>
          <dl className="mt-5 grid grid-cols-3 gap-px overflow-hidden rounded-lg border border-white/10 bg-white/10 text-center">
            <div className="bg-[#0e0f0d] p-3"><dt className="text-[10px] uppercase tracking-[0.14em] text-white/45">{t('Signed up')}</dt><dd className="mt-1 font-mono text-lg font-semibold">{data.invited}</dd></div>
            <div className="bg-[#0e0f0d] p-3"><dt className="text-[10px] uppercase tracking-[0.14em] text-white/45">{t('Paid')}</dt><dd className="mt-1 font-mono text-lg font-semibold">{data.paid}</dd></div>
            <div className="bg-[#0e0f0d] p-3"><dt className="text-[10px] uppercase tracking-[0.14em] text-white/45"><VipText>{t('VIP days earned')}</VipText></dt><dd className="mt-1 font-mono text-lg font-semibold text-vip">{data.daysEarned}</dd></div>
          </dl>
          <p className="mt-3 text-xs text-white/40"><VipText>{t('Days are added after your friend’s first payment and stack with your current VIP. Friends must be 18 or older.')}</VipText></p>
        </>
      ) : (
        <div className="mt-5 h-24 animate-pulse rounded-lg bg-white/5" />
      )}
    </section>
  );
}
