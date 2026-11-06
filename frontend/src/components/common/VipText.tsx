import { Fragment } from 'react';

/**
 * Writes every "VIP" of a sentence in gold, the colour reserved for VIP
 * across the app: <VipText>{t('Go VIP to see this coupon')}</VipText>.
 */
export function VipText({ children }: { children: string }) {
  const parts = children.split(/(\bVIP\b)/);
  return (
    <>
      {parts.map((part, i) =>
        part === 'VIP'
          ? <span key={i} className="font-semibold text-gold-text">VIP</span>
          : <Fragment key={i}>{part}</Fragment>,
      )}
    </>
  );
}
