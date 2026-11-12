'use client';
import { BrandText } from '@/components/common/BrandText';


import { useState } from 'react';
import Link from 'next/link';
import { ArrowRight, ChevronRight, Check } from 'lucide-react';
import { useLocale } from '@/i18n/LocaleProvider';
import styles from './landing.module.css';

// Historical values visible in the project's existing product screenshots.
// This is an explicitly labelled demo, never presented as today's live feed.
const MATCHES = [
  { home: 'Vietnam', away: 'Chinese Taipei', homeMark: 'VN', awayMark: 'TW', values: [46, 26, 27] },
  { home: 'Sint Maarten', away: 'Anguilla', homeMark: 'SX', awayMark: 'AI', values: [38, 35, 27] },
];

export function ProductPreview() {
  const { t, locale } = useLocale();
  const [selected, setSelected] = useState(0);
  const match = MATCHES[selected];
  const labels = [t('Home win'), t('Draw'), t('Away win')];
  const percent = (value: number) => `${value}${locale === 'fr' ? '\u00a0' : ''}%`;

  return (
    <div className={styles.product}>
      <div className={styles.productHeader}>
        <span className={styles.productName}><BrandText>{"OnzScore"}</BrandText><span>{t('Matches')}</span></span>
        <span className={styles.demoLabel}>{t('Product demo')}</span>
      </div>
      <div className={styles.productGrid}>
        <div className={styles.matchList}>
          <div className={styles.listHeading}>
            <h2>{t('Pick a match')}</h2>
            <span>{t('Model probabilities, in percent')}</span>
          </div>
          {MATCHES.map((fixture, index) => (
            <button key={fixture.home} type="button" aria-pressed={selected === index} onClick={() => setSelected(index)} className={styles.previewMatch}>
              <span className={styles.fixtureLine}>
                <span className={styles.teamMark} aria-hidden="true">{fixture.homeMark}</span>
                <span>{fixture.home}<span className={styles.versus}> / </span>{fixture.away}</span>
                <ChevronRight size={18} aria-hidden="true" />
              </span>
              <span className={styles.previewBar}>
                {fixture.values.map((value, i) => <span key={labels[i]} style={{ flexGrow: value }}><span className="sr-only">{labels[i]} </span>{percent(value)}</span>)}
              </span>
              <span className={styles.barLegend}>{labels.map(label => <span key={label}>{label}</span>)}</span>
            </button>
          ))}
          <Link href="/matches" className={styles.allMatches}>{t('See today’s matches')}<ArrowRight size={17} aria-hidden="true" /></Link>
        </div>
        <div className={styles.analysis} aria-live="polite" aria-atomic="true">
          <div className={styles.analysisTeams}><span className={styles.teamMark}>{match.homeMark}</span><span className={styles.teamMark}>{match.awayMark}</span></div>
          <h3>{match.home}<br /><span>{match.away}</span></h3>
          <p className={styles.analysisLabel}>{t('Read the analysis')}</p>
          <dl className={styles.analysisValues}>
            {labels.map((label, index) => <div key={label}><dt>{label}</dt><dd>{percent(match.values[index])}</dd></div>)}
          </dl>
          <p className={styles.analysisNote}><Check size={17} aria-hidden="true" />{t('The most likely outcome does not happen every time. Nothing is guaranteed.')}</p>
        </div>
      </div>
      <p className={styles.productFootnote}>{t('Demonstration using example matches, not live predictions.')}</p>
    </div>
  );
}
