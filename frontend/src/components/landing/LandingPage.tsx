'use client';
import { BrandText } from '@/components/common/BrandText';
import { VipText } from '@/components/common/VipText';


import Image from 'next/image';
import { useEffect, useRef, useState } from 'react';
import { Manrope } from 'next/font/google';
import Link from 'next/link';
import { ArrowRight, Check, Mail, MessageCircle, Smartphone, Download, Headphones, Globe, Share2, PlusSquare, Crown, Activity, BarChart3, Layers3, Pause, Play } from 'lucide-react';
import { GoldButton } from '@/components/brand';
import { BrandLogo } from '@/components/common/BrandLogo';
import { ZahTechCredit } from '@/components/common/ZahTechCredit';
import { useMobileMoneyOffer } from '@/components/billing/MobileMoneyButton';
import { InstallAppBanner } from '@/components/pwa/InstallAppBanner';
import { PushOptIn } from '@/components/pwa/PushOptIn';
import { useLocale } from '@/i18n/LocaleProvider';
import { CONTACT_EMAIL, COMPANY_NAME, COMPANY_LOCATION, whatsappLink } from '@/lib/contact';
import { cn } from '@/lib/utils';
import styles from './landing.module.css';

const landingFont = Manrope({
  subsets: ['latin', 'latin-ext'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-landing',
  display: 'swap',
});

const focusRing = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pitch';
const wrap = 'mx-auto w-full max-w-[1280px] px-6 md:px-10';
const appScreenshot = (shot: string, locale: 'fr' | 'en') => `/landing/${shot}-eleven-${locale}.webp`;
const primaryButton = cn('inline-flex h-12 items-center justify-center rounded-btn bg-pitch px-6 text-[16px] font-bold text-white shadow-btn transition-[transform,box-shadow,background-color] duration-150 hover:bg-pitch-2 active:translate-y-px active:shadow-none motion-reduce:transition-none motion-reduce:active:translate-y-0', focusRing);

function Header() {
  const { t, locale, setLocale } = useLocale();
  return (
    <header className={styles.header}>
      <a href="#main-content" className={styles.skip}>{t('Skip to content')}</a>
      <div className={cn(wrap, 'flex h-16 items-center justify-between gap-3')}>
        <Link href="/decouvrir" aria-label="OnzScore" className={cn('inline-flex min-h-11 items-center rounded-btn', focusRing)}><BrandLogo /></Link>
        <nav aria-label={t('How it works')} className="hidden items-center gap-6 lg:flex">
          <a href="#how-it-works" className={cn('inline-flex min-h-11 items-center text-[15px] font-semibold text-ink-muted transition-colors hover:text-pitch', focusRing)}>{t('How it works')}</a>
          <a href="#plans" className={cn('inline-flex min-h-11 items-center text-[15px] font-semibold text-ink-muted transition-colors hover:text-pitch', focusRing)}>{t('See the plans')}</a>
        </nav>
        <div className="flex items-center gap-2">
          <div role="group" aria-label={t('Language')} className="flex rounded-full bg-sage p-0.5">
            {(['fr', 'en'] as const).map((code) => (
              <button
                key={code}
                type="button"
                aria-pressed={locale === code}
                lang={code}
                onClick={() => setLocale(code)}
                className={cn('h-11 min-w-11 rounded-full px-3 text-[15px]', focusRing, locale === code ? 'bg-pitch font-bold text-white' : 'font-medium text-ink-muted')}
              >
                {code === 'fr' ? 'FR' : 'EN'}
              </button>
            ))}
          </div>
          <Link href="/login" className={cn('inline-flex h-11 items-center rounded-btn px-3 text-[15px] font-bold text-pitch hover:underline', focusRing)}>{t('Log in')}</Link>
        </div>
      </div>
    </header>
  );
}

function Hero() {
  const { t, locale } = useLocale();
  const fr = locale === 'fr';
  return (
    <section className={styles.hero} aria-labelledby="hero-heading">
      <div className={cn(wrap, styles.heroComposition)}>
      <div className={styles.heroCopy}>
        <span className={styles.heroEyebrow}><Activity size={16} aria-hidden="true" />{fr ? 'LE FOOTBALL. LES DONNÉES. VOTRE REGARD.' : 'FOOTBALL. DATA. YOUR PERSPECTIVE.'}</span>
        <h1 id="hero-heading">{fr ? 'Vivez le match.' : 'Feel the match.'}<br /><span>{fr ? 'Voyez plus loin.' : 'See beyond it.'}</span></h1>
        <p className={styles.heroLead}><BrandText>{t('OnzScore calculates the probability of every football match, and shows you why.')}</BrandText></p>
        <div className={styles.actions}>
          <Link href="/register" className={primaryButton}>{t('Create a free account')}<ArrowRight size={18} aria-hidden="true" /></Link>
          <a href="#install" className={styles.heroInstall}><Smartphone size={19} aria-hidden="true" />{t('Install the app')}</a>
        </div>
        <p className={styles.heroNote}><Check size={14} aria-hidden="true" />{t('Free to start. No payment needed to create an account.')}</p>
        <div className={styles.heroExplore}><Link href="/matches">{t('See today’s matches')}<ArrowRight size={17} aria-hidden="true" /></Link><span>{fr ? 'Statistiques, pas certitudes.' : 'Statistics, not certainties.'}</span></div>
      </div>
      <div className={styles.heroVisual}>
        <Image src="/images/soccer_player_hero.png" alt="" fill priority sizes="(max-width: 767px) 100vw, 50vw" className={styles.heroBackground} />
        <div className={styles.visualOrbit} aria-hidden="true" />
        <div className={styles.heroSmallScreen} aria-hidden="true"><Image src={appScreenshot('streaks', locale)} alt="" width={390} height={844} sizes="190px" /></div>
        <div className={styles.heroAppScreen}><Image src={appScreenshot('matches', locale)} alt={fr ? 'Aperçu de l’interface actuelle OnzScore avec des données d’illustration' : 'Current OnzScore interface preview with illustrative data'} width={390} height={844} priority sizes="(max-width: 420px) 220px, 260px" /></div>
        <div className={styles.heroVisualCaption}><span className={styles.visualCaptionIcon}><Activity size={19} aria-hidden="true" /></span><span><strong>{fr ? 'L’émotion du terrain.' : 'The thrill of the pitch.'}</strong><small>{fr ? 'La clarté des chiffres.' : 'The clarity of data.'}</small></span></div>
        <p className={styles.heroPreviewNote}>{fr ? 'Aperçu de l’application · données d’illustration' : 'App preview · illustrative data'}</p>
      </div>
      <div className={styles.heroHighlights}>
        <div><Activity size={20} aria-hidden="true" /><span><strong>{fr ? 'Chaque match, en perspective' : 'Every match, in perspective'}</strong><small>{fr ? 'Probabilités et tendances' : 'Probabilities and trends'}</small></span></div>
        <div><Check size={20} aria-hidden="true" /><span><strong>{fr ? 'Une analyse expliquée' : 'Analysis with context'}</strong><small>{fr ? 'Forme, confrontations et statistiques' : 'Form, head-to-heads and statistics'}</small></span></div>
        <Link href="/track-record"><Globe size={20} aria-hidden="true" /><span><strong>{fr ? 'Un historique transparent' : 'A transparent record'}</strong><small>{fr ? 'Réussites et échecs restent visibles' : 'Hits and misses remain visible'}</small></span><ArrowRight size={16} aria-hidden="true" /></Link>
      </div>
      </div>
    </section>
  );
}

function ReadingGuide() {
  const { t, locale } = useLocale();
  const lines = [
    t('Three outcomes add up to 100%: home win, draw, away win.'),
    t('46% means about 46 matches out of 100 alike, not a certainty.'),
    t('The most likely outcome does not happen every time. Nothing is guaranteed.'),
  ];
  return (
    <section className={styles.guide} aria-labelledby="reading-heading">
      <div className={cn(wrap, styles.guideInner)}>
        <div>
          <h2 id="reading-heading">{t('How to read a probability?')}</h2>
          <ul>{lines.map(line => <li key={line}><Check aria-hidden="true" /><span>{line}</span></li>)}</ul>
        </div>
        <div className={styles.probability}>
          <div className={styles.exampleHeading}><span>{locale === 'fr' ? 'EXEMPLE DE LECTURE' : 'READING EXAMPLE'}</span><span>1 · N · 2</span></div>
          <div className={styles.exampleBar} role="img" aria-label={locale === 'fr' ? 'Domicile 46 %, nul 26 %, extérieur 28 %' : 'Home 46%, draw 26%, away 28%'}>
            <span style={{flex:46}}>46<small>%</small></span><span style={{flex:26}}>26<small>%</small></span><span style={{flex:28}}>28<small>%</small></span>
          </div>
          <div className={styles.probabilityLabels}><span>{t('Home win')}</span><span>{t('Draw')}</span><span>{t('Away win')}</span></div>
          <p>{t('An example of the bar you see for each match. The three figures never add up to more than 100%.')}</p>
        </div>
      </div>
    </section>
  );
}

function Features() {
  const { t, locale } = useLocale();
  const [paused, setPaused] = useState(false);
  const screens = [
    { shot: 'matches', title: t('The match list.'), alt: t('The match list: a probability bar and six figures under each match.') },
    { shot: 'match', title: t('Read the analysis'), alt: locale === 'fr' ? 'Statistiques du match : résultats à domicile et à l’extérieur, buts et minutes des buts.' : 'Match statistics: home and away results, goals and goal timing.' },
    { shot: 'streaks', title: t('See team streaks'), alt: t('Team streaks: Premier League teams ranked by wins in a row, with their last five results.') },
    { shot: 'vip', title: t('See the VIP plans'), alt: t('The VIP screen: two example matches, then the plans.') },
  ];
  return (
    <section className={styles.screensSection} aria-labelledby="screens-heading">
      <div className={wrap}>
        <div className={styles.galleryIntro}>
          <div><span className={styles.galleryEyebrow}><Layers3 size={15} aria-hidden="true" />{locale === 'fr' ? 'UNE APPLICATION. PLUSIEURS PERSPECTIVES.' : 'ONE APP. MULTIPLE PERSPECTIVES.'}</span>
          <h2 id="screens-heading">{locale === 'fr' ? 'Tout votre match.\nUn seul espace.' : 'Your whole match.\nOne place.'}</h2></div>
          <div className={styles.gallerySummary}><p><BrandText>{locale === 'fr' ? 'Entrez dans OnzScore. Du premier regard sur un match à son analyse détaillée, chaque écran vous aide à mieux comprendre le jeu.' : 'Step inside OnzScore. From your first look at a match to its detailed analysis, every screen helps you understand the game.'}</BrandText></p>
          <div className={styles.galleryCategories}><span><Activity size={14} aria-hidden="true" />{t('Matches')}</span><span><BarChart3 size={14} aria-hidden="true" />{locale === 'fr' ? 'Analyses' : 'Analysis'}</span><span>{t('Team streaks')}</span><span className={styles.galleryVip}><Crown size={14} aria-hidden="true" />VIP</span></div></div>
        </div>
        <div className={styles.galleryControls}>
          <p><span className={styles.galleryIndicator} aria-hidden="true" />{locale === 'fr' ? 'Explorez l’interface' : 'Explore the interface'}<span className={styles.galleryDataNote}>{locale === 'fr' ? 'Données d’illustration' : 'Illustrative data'}</span></p>
          <button type="button" onClick={() => setPaused(value => !value)} aria-pressed={paused}>{paused ? <Play size={14} aria-hidden="true" /> : <Pause size={14} aria-hidden="true" />}{locale === 'fr' ? paused ? 'Reprendre le défilement' : 'Mettre en pause' : paused ? 'Resume scrolling' : 'Pause scrolling'}</button>
        </div>
        <div className={styles.screensGrid} role="region" aria-label={t('What OnzScore shows')} tabIndex={0} data-paused={paused}>
          <div className={styles.screensTrack}>
          {[0,1].map(copy => <div key={copy} className={styles.screenGroup} aria-hidden={copy === 1 ? true : undefined}>
          {screens.map(screen => <div key={screen.shot} className={styles.screenItem}>
            <h3>{screen.title}</h3>
            <a href={appScreenshot(screen.shot, locale)} target="_blank" rel="noopener noreferrer" aria-label={screen.alt} tabIndex={copy === 1 ? -1 : undefined}>
              <Image src={appScreenshot(screen.shot, locale)} alt={copy === 1 ? '' : screen.alt} width={390} height={844} sizes="(max-width: 599px) 240px, 270px" />
            </a>
          </div>)}
          </div>)}
          </div>
        </div>
      </div>
    </section>
  );
}

function Steps() {
  const { t } = useLocale();
  const steps = [
    { title: t('Pick a match'), body: t('Open the list of the day and choose a match.') },
    { title: t('Read the analysis'), body: t('See the probabilities and the reasons behind them.') },
    { title: t('Check afterwards'), body: t('Every analysis is locked at kick-off and graded on the final score. Hits and misses stay public.') },
  ];
  return (
    <section id="how-it-works" className={styles.steps} aria-labelledby="steps-heading">
      <div className={wrap}>
        <h2 id="steps-heading">{t('How it works')}</h2>
        <ol className={styles.stepGrid}>
          {steps.map((step, index) => <li key={step.title}>
            <div className={styles.stepArtwork} aria-hidden="true" style={{backgroundPosition: `${index * 50}% center`}}><span className={styles.stepNumber}>0{index + 1}</span></div>
            <div className={styles.stepCopy}><h3>{step.title}</h3><p>{step.body}</p>
            {index === 2 && <Link href="/track-record" className={styles.textLink}>{t('See the record')}<ArrowRight size={17} aria-hidden="true" /></Link>}
            </div>
          </li>)}
        </ol>
      </div>
    </section>
  );
}

function List({ items, vip }: { items: string[]; vip?: boolean }) {
  return (
    <ul className="mb-7 mt-5 space-y-3">
      {items.map((item) => (
        <li key={item} className="flex gap-3 text-[16px] leading-snug text-ink">
          <Check className={cn('mt-0.5 h-5 w-5 shrink-0', vip ? 'text-gold-text' : 'text-pitch')} strokeWidth={2.4} aria-hidden="true" />
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}

function Plans() {
  const { t, intlLocale, locale } = useLocale();
  const fr = locale === 'fr';
  const offer = useMobileMoneyOffer();
  const money = (amount: number, currency: string, digits?: number) =>
    new Intl.NumberFormat(intlLocale, { style: 'currency', currency, currencyDisplay: 'narrowSymbol', maximumFractionDigits: digits }).format(amount);
  return (
    <section id="plans" aria-labelledby="plans-heading" className={styles.plans}>
      <div className={wrap}>
        <div className={styles.plansHeading}><span className={styles.welcomeEyebrow}>{fr ? 'VOTRE JEU. VOTRE NIVEAU DE LECTURE.' : 'YOUR GAME. YOUR LEVEL OF INSIGHT.'}</span>
        <h2 id="plans-heading"><VipText>{t('Free and VIP')}</VipText></h2><p><VipText>{fr ? 'Commencez par les essentiels. Explorez chaque détail avec le VIP.' : 'Start with the essentials. Explore every detail with VIP.'}</VipText></p></div>
        <div className={styles.planGrid}>
          <article className={styles.planCard}>
            <div className={styles.planHeader}><span className={styles.planIcon}><Activity size={23} aria-hidden="true" /></span><div><h3>{t('Free')}</h3><p>{fr ? 'Les essentiels pour commencer' : 'The essentials to get started'}</p></div></div>
            <div className={styles.planPrice}><strong>{money(0, 'USD', 0)}</strong><span>{fr ? 'sans abonnement' : 'no subscription'}</span></div>
            <p className={styles.planDescription}>{fr ? 'Découvrez le modèle et prenez vos repères, à votre rythme.' : 'Discover the model and find your bearings at your own pace.'}</p>
            <span className={styles.planFeaturesLabel}>{fr ? 'VOTRE ACCÈS INCLUT' : 'YOUR ACCESS INCLUDES'}</span>
            <List items={[t('The probabilities of the matches of the day'), t('Two markets per match'), t('The free analysis of the day, in full'), t('Team statistics and the public record')]} />
            <div className={styles.planAction}><Link href="/register" className={styles.freePlanButton}>{t('Create a free account')}<ArrowRight size={17} aria-hidden="true" /></Link><p>{fr ? 'Aucune carte bancaire nécessaire' : 'No payment card required'}</p></div>
          </article>
          <article className={cn(styles.planCard, styles.vipPlanCard)}>
            <div className={styles.planHeader}><span className={styles.planIcon}><Crown size={23} aria-hidden="true" /></span><div><h3>VIP</h3><p>{fr ? 'Une lecture plus approfondie' : 'A deeper understanding'}</p></div><span className={styles.fullAccess}>{fr ? 'Accès complet' : 'Full access'}</span></div>
            <div className={styles.planPrice}><strong>{money(5.99, 'USD')}</strong><span>{t('per month')}</span></div>
            <p className={styles.planDescription}>{t('By card. Cancel at any time.')}</p>
            {offer?.enabled && (
              <p className="mt-1 text-[15px] text-ink/80">{t('Or {price} for {days} days by Mobile Money, with no automatic renewal.', { price: money(offer.amount, offer.currency, 0), days: offer.days })}</p>
            )}
            <span className={styles.planFeaturesLabel}>{fr ? 'POUR ALLER PLUS LOIN' : 'GO FURTHER'}</span>
            <List vip items={[t('Every analysed match of the day'), t('All 18 markets'), t('The goal figures on every match'), t('The detailed analysis of each match'), t('Combinations to copy, save and share'), t('Priority support')]} />
            <div className={styles.planAction}><GoldButton href="/vip" className="w-full">{t('See the VIP plans')}<ArrowRight size={17} aria-hidden="true" /></GoldButton><p>{fr ? 'Les détails de votre formule avant de souscrire' : 'Review your plan details before subscribing'}</p></div>
          </article>
        </div>
      </div>
    </section>
  );
}

function Install() {
  const { t, locale } = useLocale();
  const fr = locale === 'fr';
  const wa = whatsappLink(t('Hello OnzScore, I need help with:'));
  return (
    <section id="install" aria-labelledby="install-heading" className={styles.install}>
      <div className={cn(wrap, styles.welcomeGrid)}>
        <div className={styles.installCard}>
          <div className={styles.installVisual} aria-hidden="true">
            <div className={styles.installPhone}><Image src={appScreenshot('matches', locale)} alt="" width={390} height={844} sizes="190px" /></div>
            <div className={styles.appTile}><BrandLogo compact /><span><BrandText>OnzScore</BrandText></span><Download size={16} /></div>
          </div>
          <div className={styles.welcomeCopy}>
          <span className={styles.welcomeEyebrow}><Smartphone size={15} />{fr ? 'TOUJOURS À PORTÉE DE MAIN' : 'ALWAYS WITHIN REACH'}</span>
          <h2 id="install-heading">{fr ? 'Votre football.\nDans votre poche.' : 'Your football.\nIn your pocket.'}</h2>
          <p><BrandText>{t('OnzScore works in your browser and installs like an app, without a store.')}</BrandText></p>
          <div className={styles.platforms}>
            <div><span className={styles.platformTitle}><Download size={17} />Android · Chrome</span><p>{t('open the Chrome menu, then Install app.')}</p></div>
            <div><span className={styles.platformTitle}><Share2 size={17} />iPhone · Safari</span><p>{t('in Safari, tap Share, then Add to Home Screen.')}</p><PlusSquare size={16} aria-hidden="true" className={styles.homeScreenIcon} /></div>
          </div>
          <InstallAppBanner className="mt-5" />
          </div>
        </div>
        <div className={styles.helpCard}>
          <div className={styles.helpIcon}><Headphones size={30} strokeWidth={1.5} aria-hidden="true" /></div>
          <span className={styles.welcomeEyebrow}>{fr ? 'ON VOUS ACCOMPAGNE' : 'HERE TO HELP'}</span>
          <h2>{t('Need help?')}</h2>
          <p><VipText>{fr ? 'Une question sur l’application, votre compte ou le VIP ? Parlons-en.' : 'A question about the app, your account or VIP? Let’s talk.'}</VipText></p>
          <div className={styles.contactRows}>
            {wa && (
              <a href={wa} target="_blank" rel="noopener noreferrer">
                <MessageCircle size={22} aria-hidden="true" /><span><strong>WhatsApp</strong><small>{fr ? 'Commencer une conversation' : 'Start a conversation'}</small></span><ArrowRight size={18} aria-hidden="true" />
              </a>
            )}
            <a href={`mailto:${CONTACT_EMAIL}`}>
              <Mail size={22} aria-hidden="true" /><span><strong>{fr ? 'Écrivez-nous' : 'Email us'}</strong><small>{CONTACT_EMAIL}</small></span><ArrowRight size={18} aria-hidden="true" />
            </a>
          </div>
          <div className={styles.supportLanguages}><Globe size={16} aria-hidden="true" /><span>{fr ? 'À votre écoute en français et en anglais' : 'Support in French and English'}</span></div>
        </div>
      </div>
    </section>
  );
}

function Legal() {
  const { t, locale } = useLocale();
  const fr = locale === 'fr';
  return (
    <footer className={styles.footer}>
      <div className={wrap}>
        <div className={styles.closing}>
          <div><span className={styles.footerEyebrow}>{fr ? 'LE FOOTBALL, AVEC PLUS DE PERSPECTIVE.' : 'A CLEARER PICTURE OF FOOTBALL.'}</span>
          <h2>{fr ? 'Le prochain match mérite\nun regard plus éclairé.' : 'Give the next match\na more informed look.'}</h2>
          <p>{fr ? 'Les chiffres pour comprendre. L’analyse pour aller plus loin.' : 'Numbers to understand. Analysis to go further.'}</p></div>
          <div className={styles.footerActions}>
          <Link href="/register" className={primaryButton}>{t('Create a free account')}<ArrowRight className="ml-3" size={18} aria-hidden="true" /></Link>
          <Link href="/matches">{t('See today’s matches')}<ArrowRight size={16} aria-hidden="true" /></Link>
          </div>
        </div>
        <div className={styles.footerDirectory}>
          <div className={styles.footerBrand}><Link href="/decouvrir" aria-label="OnzScore"><BrandLogo /></Link>
          <p>{fr ? 'Une autre façon de lire le football. Probabilités, statistiques et analyses, dans une seule application.' : 'A different way to read football. Probabilities, statistics and analysis in one app.'}</p>
          <span>{COMPANY_NAME}<span aria-hidden="true"> · </span>{COMPANY_LOCATION}</span></div>
          <nav aria-label={fr ? 'Explorer OnzScore' : 'Explore OnzScore'}><h3>{fr ? 'Explorer' : 'Explore'}</h3><Link href="/matches">{t('Matches')}</Link><Link href="/stats/streaks">{t('Team streaks')}</Link><Link href="/track-record">{t('See the record')}</Link><Link href="/vip" className={styles.footerVip}><VipText>{t('VIP plans')}</VipText></Link></nav>
          <nav aria-label={fr ? 'Accompagnement' : 'Support'}><h3>{fr ? 'À vos côtés' : 'Here for you'}</h3><a href="#install">{t('Install the app')}</a><Link href="/contact">{t('Contact')}</Link><a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a></nav>
          <nav aria-label={t('Legal')}><h3>{fr ? 'En toute transparence' : 'Transparency'}</h3><Link href="/terms">{t('Terms of use')}</Link><Link href="/privacy">{t('Privacy policy')}</Link><Link href="/responsible-gaming">{t('Responsible play')}</Link></nav>
        </div>
        <div className={styles.legal}>
          <span className={styles.ageBadge}>18+</span><p><BrandText>{t('Reserved for people aged 18 and over. Statistics are for information only. OnzScore is not a betting service and no result is guaranteed.')}</BrandText></p>
        </div>
        <div className={styles.footerBottom}><span>© 2026 {COMPANY_NAME} · <ZahTechCredit /></span><span>{fr ? 'Le football se vit. Les chiffres l’éclairent.' : 'Live the football. Understand the numbers.'}</span><a href="#main-content">{fr ? 'Retour en haut' : 'Back to top'}<ArrowRight size={14} aria-hidden="true" /></a></div>
      </div>
    </footer>
  );
}

/**
 * Public page for visitors: what OnzScore does in one sentence, how to read a probability,
 * the features with real screenshots, how it works, the plans with their real prices, how to
 * install the app, and the 18+ notice.
 */
export function LandingPage() {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const container = root.current;
    if (!container || !('IntersectionObserver' in window)) return;
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (preference.matches) return;
    const selectors = [styles.galleryIntro, styles.guideInner, styles.plansHeading, styles.installCard, styles.helpCard, styles.closing, styles.footerDirectory].map(name => `.${name}`);
    selectors.push(`.${styles.stepGrid} > li`, `.${styles.planGrid} > article`);
    const elements = Array.from(container.querySelectorAll<HTMLElement>(selectors.join(',')));
    const observer = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (!entry.isIntersecting) return;
        const element = entry.target as HTMLElement;
        element.dataset.reveal = 'visible';
        observer.unobserve(element);
      });
    }, { threshold: 0.08, rootMargin: '0px 0px -32px 0px' });
    elements.forEach(element => {
      // Already-visible content and restored scroll positions remain immediately readable.
      if (element.getBoundingClientRect().top < window.innerHeight) return;
      element.dataset.reveal = 'pending';
      const siblings = element.parentElement?.children;
      const index = siblings ? Array.from(siblings).indexOf(element) : 0;
      element.style.setProperty('--reveal-delay', `${Math.min(index, 2) * 90}ms`);
      observer.observe(element);
    });
    const showAll = () => {
      if (!preference.matches) return;
      observer.disconnect();
      elements.forEach(element => { element.dataset.reveal = 'visible'; });
    };
    preference.addEventListener('change', showAll);
    return () => {
      observer.disconnect();
      preference.removeEventListener('change', showAll);
      elements.forEach(element => { delete element.dataset.reveal; element.style.removeProperty('--reveal-delay'); });
    };
  }, []);
  return (
    <div ref={root} className={cn(styles.landing, landingFont.variable)}>
      <Header />
      <main id="main-content">
        <Hero />
        <Features />
        <div className={wrap}><PushOptIn welcome className="my-8" /></div>
        <ReadingGuide />
        <Steps />
        <Plans />
        <Install />
      </main>
      <Legal />
    </div>
  );
}
