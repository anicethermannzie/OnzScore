import { Fragment, type ReactNode } from 'react';
import styles from './brand-text.module.css';

/** Keeps the wordmark colours in visible copy without changing plain-text metadata. */
export function BrandText({ children }: { children: ReactNode }) {
  if (typeof children !== 'string') return <>{children}</>;
  return <>{children.split(/(\bOnzScore\b)/g).map((part, index) => part === 'OnzScore'
    ? <span key={index} className={styles.name}><span className={styles.onz}>Onz</span><span className={styles.score}>Score</span></span>
    : <Fragment key={index}>{part}</Fragment>)}</>;
}
