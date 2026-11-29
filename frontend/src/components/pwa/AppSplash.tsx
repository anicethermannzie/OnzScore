'use client';

import Image from 'next/image';
import { useEffect } from 'react';
import { useAuthStore } from '@/stores/authStore';
import { useT } from '@/i18n/LocaleProvider';
import { SPLASH_SESSION_KEY } from '@/lib/pwa';
import styles from './app-splash.module.css';
import { BrandText } from '@/components/common/BrandText';

function finishSplash() {
  document.documentElement.dataset.onzscoreSplash = 'done';
}

/** The root layout persists across navigation. Readiness never waits for a timer. */
export function AppSplash() {
  const initialized = useAuthStore((state) => state.initialized);
  const t = useT();

  useEffect(() => {
    if (!initialized || document.documentElement.dataset.onzscoreSplash !== 'pending') return;
    try { sessionStorage.setItem(SPLASH_SESSION_KEY, '1'); } catch { /* Still dismiss if storage becomes unavailable. */ }
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (motion.matches) finishSplash();
    else document.documentElement.dataset.onzscoreSplash = 'leaving';
    const change = () => { if (motion.matches) finishSplash(); };
    motion.addEventListener('change', change);
    return () => motion.removeEventListener('change', change);
  }, [initialized]);

  return (
    <div
      className={styles.splash}
      role="status"
      aria-live="polite"
      aria-atomic="true"
      onTransitionEnd={(event) => {
        if (event.target === event.currentTarget && event.propertyName === 'opacity') finishSplash();
      }}
      onTransitionCancel={(event) => {
        if (event.target === event.currentTarget) finishSplash();
      }}
    >
      <div className={styles.brand} aria-hidden="true">
        <Image src="/brand/eleven-ball-256.png" alt="" width={256} height={256} unoptimized priority className={styles.mark} />
        <p className={styles.name}><BrandText>OnzScore</BrandText></p>
        <p className={styles.tagline}>{t('Football, in probabilities.')}</p>
      </div>
      <p className={styles.credit} aria-hidden="true">{t('by ZahTech')}</p>
      <span className="sr-only">{t('Loading...')}</span>
    </div>
  );
}
