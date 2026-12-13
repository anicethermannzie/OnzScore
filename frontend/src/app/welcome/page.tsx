'use client';
import { BrandText } from '@/components/common/BrandText';


import { useEffect, useState } from 'react';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { ArrowLeft, BarChart3, Check, Gift, Target, Ticket } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAuth } from '@/hooks/useAuth';
import { useLocale } from '@/i18n/LocaleProvider';
import { tk } from '@/i18n/translate';
import { competitionLogo } from '@/lib/competitions';
import { destinationFor, saveOnboarding, type Goal } from '@/lib/onboarding';
import { useFavoritesStore } from '@/stores/favoritesStore';

// The competitions OnzScore users in Côte d'Ivoire follow most, CL first.
const LEAGUES: { id: number; name: string }[] = [
  { id: 2, name: 'UEFA Champions League' },
  { id: 39, name: 'Premier League' },
  { id: 61, name: 'Ligue 1' },
  { id: 140, name: 'La Liga' },
  { id: 135, name: 'Serie A' },
  { id: 78, name: 'Bundesliga' },
  { id: 6, name: 'Africa Cup of Nations' },
];

const GOALS: { id: Goal; icon: typeof Gift; title: string; body: string }[] = [
  { id: 'free_pick', icon: Gift, title: tk("Today's free pick"), body: tk('One match analysed for you every day, free.') },
  { id: 'analyse', icon: BarChart3, title: tk('Understand a match before it starts'), body: tk('Form, goals expected, head-to-head and the probability of each result.') },
  { id: 'train', icon: Target, title: tk('Practise without money'), body: tk('Make your own calls, earn points and compare yourself with the model.') },
  { id: 'coupon', icon: Ticket, title: tk('Build my own combos'), body: tk('Pick matches, see the combined probability and check the result after.') },
];

/**
 * Shown once after sign-up: two questions, then the page that does what the
 * user said they want. Skippable at any point.
 */
export default function WelcomePage() {
  const { t } = useLocale();
  const router = useRouter();
  const { user, isAuthenticated, initialized } = useAuth();
  const [step, setStep] = useState<1 | 2>(1);
  const [leagues, setLeagues] = useState<number[]>([]);
  const favorites = useFavoritesStore((state) => state.leagues);
  const toggleFavorite = useFavoritesStore((state) => state.toggleLeague);

  // Only for signed-in users; anyone else goes to the home page.
  useEffect(() => {
    if (initialized && !isAuthenticated) router.replace('/');
  }, [initialized, isAuthenticated, router]);

  const toggle = (id: number) =>
    setLeagues((current) => (current.includes(id) ? current.filter((x) => x !== id) : [...current, id]));

  // The chosen leagues become favourites, so their matches come first on the home
  // and matches pages. Saved at this step, so skipping step 2 keeps them.
  const confirmLeagues = (chosen: number[]) => {
    setLeagues(chosen);
    for (const id of chosen) {
      const league = LEAGUES.find((l) => l.id === id);
      if (league && !favorites.some((f) => f.id === id)) {
        toggleFavorite({ id, name: league.name, logo: competitionLogo(id) });
      }
    }
    setStep(2);
  };
  const finish = (goal: Goal) => {
    saveOnboarding({ leagues, goal });
    router.replace(destinationFor(goal, leagues));
  };
  const skip = () => router.replace('/');

  if (!initialized || !isAuthenticated) return null;

  return (
    <div className="bg-background text-foreground">
      <div className="mx-auto max-w-2xl px-4 py-10 md:py-14">
        <div className="flex items-center justify-between">
          <p className="label text-primary">{t('Step {n} of 2', { n: step })}</p>
          <button type="button" onClick={skip} className="min-h-11 rounded-lg px-3 text-sm text-muted-foreground hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">{t('Skip')}</button>
        </div>
        <div className="mt-3 h-1 overflow-hidden rounded-full bg-muted" aria-hidden="true">
          <div className={cn('h-full bg-primary transition-[width] motion-reduce:transition-none', step === 1 ? 'w-1/2' : 'w-full')} />
        </div>

        {step === 1 ? (
          <section className="mt-8">
            <h1 className="font-display text-2xl font-bold tracking-tight md:text-3xl">
              {user?.username ? t('Welcome, {name}!', { name: user.username }) : t('Welcome!')}
            </h1>
            <p className="mt-2 text-base text-foreground/80">{t('Which competitions do you follow?')}</p>
            <p className="mt-1 text-sm text-muted-foreground">{t('Pick as many as you like: their matches will show first.')}</p>
            <div className="mt-6 grid gap-3 sm:grid-cols-2">
              {LEAGUES.map((l) => {
                const selected = leagues.includes(l.id);
                return (
                  <button key={l.id} type="button" onClick={() => toggle(l.id)} aria-pressed={selected}
                    className={cn('flex items-center gap-3 rounded-lg border bg-card p-4 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary',
                      selected ? 'border-primary bg-primary/10' : 'border-border hover:border-primary/60')}>
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-white"><Image src={competitionLogo(l.id)} alt="" width={32} height={32} className="h-8 w-8 object-contain" /></span>
                    <span className="min-w-0 flex-1 font-medium">{t(l.name)}</span>
                    <span className={cn('flex h-5 w-5 shrink-0 items-center justify-center rounded border',
                      selected ? 'border-primary bg-primary text-primary-foreground' : 'border-muted-foreground/40')} aria-hidden="true">
                      {selected && <Check className="h-3.5 w-3.5" />}
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="sticky bottom-0 mt-6 flex flex-col gap-3 bg-background py-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:flex-row sm:items-center">
              <button type="button" onClick={() => confirmLeagues(leagues)} disabled={leagues.length === 0}
                className="inline-flex h-11 items-center justify-center rounded-lg bg-primary px-6 font-semibold text-primary-foreground transition hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-40">
                {leagues.length > 0 ? t('Continue ({n} selected)', { n: leagues.length }) : t('Continue')}
              </button>
              <button type="button" onClick={() => confirmLeagues([])}
                className="h-11 rounded-lg border border-dashed border-border px-4 text-sm text-muted-foreground transition hover:border-primary/60 hover:text-foreground">
                {t('A bit of everything')}
              </button>
            </div>
          </section>
        ) : (
          <section className="mt-8">
            <button type="button" onClick={() => setStep(1)} className="inline-flex min-h-11 items-center gap-1.5 rounded-lg text-sm text-muted-foreground hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">
              <ArrowLeft className="h-4 w-4" aria-hidden="true" /> {t('Back')}
            </button>
            <h1 className="mt-3 font-display text-2xl font-bold tracking-tight md:text-3xl">{t('What would you like to do first?')}</h1>
            <p className="mt-2 text-base text-foreground/80">{t('We will take you straight there. You can do everything else later.')}</p>
            <div className="mt-6 space-y-3">
              {GOALS.map(({ id, icon: Icon, title, body }) => (
                <button key={id} type="button" onClick={() => finish(id)}
                  className="flex w-full items-start gap-4 rounded-lg border border-border bg-card p-4 text-left transition-colors hover:border-primary/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"><Icon className="h-5 w-5" aria-hidden="true" /></span>
                  <span>
                    <span className="block font-semibold">{t(title)}</span>
                    <span className="mt-0.5 block text-sm text-muted-foreground">{t(body)}</span>
                  </span>
                </button>
              ))}
            </div>
            <p className="mt-6 text-xs text-muted-foreground"><BrandText>{t('OnzScore is a statistical analysis tool: no prediction is guaranteed.')}</BrandText></p>
          </section>
        )}
      </div>
    </div>
  );
}
