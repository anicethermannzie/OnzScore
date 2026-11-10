'use client';

import { ProbabilityToggle } from '@/components/home-screen/HomeControls';
import { PushOptIn } from '@/components/pwa/PushOptIn';
import { Block } from '@/components/screens/Block';
import { useHydrated } from '@/hooks/useHydrated';
import { LOCALES } from '@/i18n/config';
import { useLocale } from '@/i18n/LocaleProvider';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/stores/authStore';
import { preferencesOf, usePreferencesStore, userKeyOf } from '@/stores/preferencesStore';

const LANGUAGE_NAMES: Record<string, string> = { fr: 'Français', en: 'English' };

/** Settings: language, notifications, and what the match list shows. */
export default function SettingsPage() {
  const { t, locale, setLocale } = useLocale();
  const hydrated = useHydrated();
  const user = useAuthStore((s) => s.user);
  const signedIn = useAuthStore((s) => s.isAuthenticated);
  const userKey = userKeyOf(signedIn ? user?.id : null);
  const showProbabilities = usePreferencesStore((s) => (hydrated ? preferencesOf(s, userKey).showProbabilities : true));
  const setPreference = usePreferencesStore((s) => s.set);
  const heading = 'px-4 pt-4 text-[13.5px] font-semibold text-ink-muted';

  return (
    <>
      <Block aria-label={t('Language')}>
        <h2 className={heading}>{t('Language')}</h2>
        <div role="radiogroup" aria-label={t('Language')} className="flex gap-2 px-4 pb-4 pt-2">
          {LOCALES.map((code) => {
            const active = locale === code;
            return (
              <button
                key={code}
                type="button"
                role="radio"
                aria-checked={active}
                lang={code}
                onClick={() => setLocale(code)}
                className={cn(
                  'h-11 rounded-full px-5 text-[15px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pitch',
                  active ? 'bg-pitch font-bold text-white' : 'bg-[#E4EAE7] font-medium text-ink-muted',
                )}
              >
                {LANGUAGE_NAMES[code] ?? code}
              </button>
            );
          })}
        </div>
      </Block>

      <Block aria-label={t('Match list')}>
        <h2 className={heading}>{t('Match list')}</h2>
        <div className="pb-2">
          <ProbabilityToggle checked={showProbabilities} onChange={(value) => setPreference(userKey, { showProbabilities: value })} />
        </div>
        <p className="px-4 pb-4 text-[13.5px] leading-snug text-ink-muted">
          {t('When this is off, the list only shows the teams, the time and the score.')}
        </p>
      </Block>

      <Block aria-label={t('Notifications')}>
        <h2 className={heading}>{t('Notifications')}</h2>
        <div className="px-4 pb-4 pt-2">
          <PushOptIn />
          <p className="mt-2 text-[13.5px] leading-snug text-ink-muted">
            {t('Notifications need the installed app or a browser that allows them. Nothing is sent without your agreement.')}
          </p>
        </div>
      </Block>
    </>
  );
}
