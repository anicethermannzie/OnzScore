'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Activity, ArrowRight, Bookmark, CircleUserRound, Search, Trophy } from 'lucide-react';
import { BrandLogo } from '@/components/common/BrandLogo';
import { useT } from '@/i18n/LocaleProvider';
import { useAuth } from '@/hooks/useAuth';
import { useBetSlipStore } from '@/stores/betSlipStore';
import styles from './workspace.module.css';

export function WorkspaceTopbar() {
  const t = useT();
  const path = usePathname();
  const { isAuthenticated } = useAuth();
  const count = useBetSlipStore(s => s.selections.length);
  const links = [
    { href: '/matches', label: t('Matches'), icon: Trophy },
    { href: '/live', label: t('Live'), icon: Activity },
    { href: '/favorites', label: t('Favorites'), icon: Bookmark },
    { href: '/leagues', label: t('Competitions'), icon: Trophy },
    { href: '/leagues/39', label: 'Premier League' },
    { href: '/leagues/140', label: 'La Liga' },
    { href: '/leagues/135', label: 'Serie A' },
    { href: '/leagues/78', label: 'Bundesliga' },
    { href: '/leagues/61', label: 'Ligue 1' },
    { href: '/stats/streaks', label: t('Team streaks') },
  ];
  return <>
    <div className={styles.masthead}>
      <div className={styles.topline}>
        <Link href="/decouvrir" aria-label="OnzScore" className={styles.brand}><BrandLogo /></Link>
        <Link href="/matches" className={styles.sports}><Trophy size={23} aria-hidden="true" />{t('Football')}</Link>
        <Link href="/teams" className={styles.search} aria-label={t('Find a team')}><Search size={23} aria-hidden="true" /></Link>
        <div className={styles.accountActions}>
          <Link href="/vip" className={styles.vip}>{t('VIP plans')}</Link>
          <Link href={isAuthenticated ? '/profile' : '/login'} aria-label={t(isAuthenticated ? 'My profile' : 'Sign In')} className={styles.account}><CircleUserRound size={25} aria-hidden="true" /><span>{t(isAuthenticated ? 'My profile' : 'Sign In')}</span></Link>
        </div>
      </div>
      <nav className={styles.categoryNav} aria-label={t('Football navigation')}>
        {links.map(({href,label,icon:Icon}) => <Link key={href} href={href} aria-current={path === href ? 'page' : undefined}>{Icon && <Icon size={18} aria-hidden="true" />}{label}</Link>)}
      </nav>
    </div>
    {count === 0 && <Link href="/my-picks" className={styles.selectionStrip}><span className={styles.count}>{count}</span><span>{t('My selections')}</span><ArrowRight size={18} aria-hidden="true" /></Link>}
  </>;
}
