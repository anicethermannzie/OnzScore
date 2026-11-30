import Image from 'next/image';
import { cn } from '@/lib/utils';
import styles from './brand-logo.module.css';

type BrandLogoProps = { className?: string; compact?: boolean; light?: boolean };

/**
 * User-selected football with a white 11 and a three-point analysis curve.
 * The artwork is framed, never redrawn; the established wordmark is retained.
 */
export function BrandLogo({ className, compact = false, light = false }: BrandLogoProps) {
  return <span className={cn(styles.logo, compact && styles.compact, light && 'rounded-md bg-[#0c0c0c]', className)}>
    <Image src="/brand/eleven-ball-256.png" alt={compact ? 'OnzScore' : ''} width={34} height={34} className={styles.mark} priority />
    {!compact && <Image src="/brand/eleven-lettering.png" alt="OnzScore" width={209} height={40} className={styles.lettering} priority />}
  </span>;
}
