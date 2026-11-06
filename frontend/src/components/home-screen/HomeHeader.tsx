import Link from 'next/link';
import { BrandLogo } from '@/components/common/BrandLogo';
import { getInitials } from '@/lib/utils';
import { useT } from '@/i18n/LocaleProvider';

/** 60px header: logo on the left; "Sign in" or, once signed in, the avatar that opens the profile. */
export function HomeHeader({ username }: { username?: string | null }) {
  const t = useT();
  return (
    <header className="flex h-[60px] items-center justify-between bg-white px-5">
      <Link href="/" aria-label="OnzScore" className="flex min-h-11 items-center rounded-btn">
        <BrandLogo light />
      </Link>
      {username ? (
        <Link
          href="/profile"
          aria-label={t('Open your profile')}
          className="flex h-11 w-11 items-center justify-center rounded-full"
        >
          <span
            aria-hidden="true"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-pitch text-[13px] font-bold text-white"
          >
            {getInitials(username).slice(0, 2)}
          </span>
        </Link>
      ) : (
        <Link href="/login" className="flex min-h-11 items-center px-1 text-[15px] font-bold text-pitch">
          {t('Sign In')}
        </Link>
      )}
    </header>
  );
}
