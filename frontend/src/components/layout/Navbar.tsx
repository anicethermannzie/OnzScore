'use client';
import { BrandText } from '@/components/common/BrandText';


import { useState } from 'react';
import { useHydrated } from '@/hooks/useHydrated';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { User, LogOut, ChevronDown, Trophy, CalendarDays, Menu, X as CloseIcon, Home, Ticket, Target, BarChart3, LifeBuoy } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem,
  DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Sheet, SheetContent, SheetTrigger, SheetTitle, SheetDescription } from '@/components/ui/sheet';
import { cn, getInitials } from '@/lib/utils';
import { useAuth } from '@/hooks/useAuth';
import { WordmarkText } from '@/components/common/Wordmark';
import { useT } from '@/i18n/LocaleProvider';
import { LanguageSwitcher } from '@/i18n/LanguageSwitcher';
import { SearchButton } from '@/components/search/SearchButton';
import { tk } from '@/i18n/translate';

// Four destinations, the same on desktop and in the mobile bottom bar. "My
// picks" and "Track record" live in the profile menu: they matter after the
// first visit, not before it.
const APP_NAV_LINKS = [
  { href: '/', label: tk('Today'), icon: Home },
  { href: '/matches', label: tk('Matches'), icon: CalendarDays },
  { href: '/picks', label: tk('Combos'), icon: Ticket },
  { href: '/leagues', label: tk('Competitions'), icon: Trophy },
];

const isActive = (pathname: string, href: string) =>
  href === '/' ? pathname === '/' : pathname === href || pathname.startsWith(`${href}/`);

const LANDING_NAV_LINKS = [
  { id: 'free-pick', label: tk('Free pick') },
  { id: 'how-it-works', label: tk('How It Works') },
  { id: 'pricing', label: tk('Pricing') },
  { id: 'about', label: tk('About') },
];

// ── Wordmark ────────────────────────────────────────────────────────────────

function Wordmark({ className }: { className?: string }) {
  return (
    <Link href="/" className={cn('flex items-center gap-2 shrink-0', className)}>
      <WordmarkText className="text-primary" />
    </Link>
  );
}

export function Navbar() {
  const pathname = usePathname();
  const t = useT();
  const { user, isAuthenticated, logout } = useAuth();
  const mounted = useHydrated();
  const [isBannerVisible, setIsBannerVisible] = useState(true);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);


  const handleNavClick = (e: React.MouseEvent<HTMLAnchorElement>, targetId: string) => {
    if (pathname === '/') {
      e.preventDefault();
      setIsMobileMenuOpen(false);
      const id = targetId === 'about' ? 'footer' : targetId;
      document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
    }
  };

  const showLandingNav = mounted && !isAuthenticated;
  const showAppNav = mounted && isAuthenticated;

  return (
    <div className="w-full flex flex-col sticky top-0 z-50">

      {/* ── 1. PROMO STRIP — thin hairline, not a billboard ── */}
      {showLandingNav && isBannerVisible && (
        <div className="bg-card border-b border-border py-1.5 px-4 flex items-center justify-center relative select-none">
          <p className="font-mono text-[10px] uppercase tracking-label text-muted-foreground">
            {t('A free pick every day')} <span className="text-primary">/</span> {t('no card required')}
          </p>
          <button
            onClick={() => setIsBannerVisible(false)}
            className="p-1 text-muted-foreground/60 hover:text-foreground transition-colors absolute right-2"
            aria-label={t('Dismiss')}
          >
            <CloseIcon className="h-3 w-3" />
          </button>
        </div>
      )}

      {/* ── 2. NAVBAR BODY ── */}
      <header className="w-full border-b border-border bg-background select-none">
        <div className="flex h-14 items-center px-4 md:px-6 max-w-7xl mx-auto justify-between">

          <Wordmark />

          {/* ── LANDING NAV: desktop center ── */}
          {showLandingNav && (
            <nav className="hidden md:flex items-center gap-7">
              {LANDING_NAV_LINKS.map(({ id, label }) => (
                <Link
                  key={id}
                  href={`/decouvrir#${id}`}
                  onClick={(e) => handleNavClick(e, id)}
                  className="font-mono text-[11px] uppercase tracking-label text-muted-foreground hover:text-foreground transition-colors"
                >
                  {t(label)}
                </Link>
              ))}
            </nav>
          )}

          {/* ── APP NAV: desktop center ── */}
          {showAppNav && (
            <nav className="hidden md:flex items-center gap-1">
              {APP_NAV_LINKS.map(({ href, label }) => {
                const active = isActive(pathname, href);
                return (
                  <Link
                    key={href}
                    href={href}
                    className={cn(
                      'relative flex items-center gap-1.5 px-3 h-14 font-mono text-[11px] uppercase tracking-label transition-colors',
                      'border-b-2',
                      active
                        ? 'text-primary border-b-primary'
                        : 'text-muted-foreground border-b-transparent hover:text-foreground'
                    )}
                  >
                    {t(label)}
                  </Link>
                );
              })}
            </nav>
          )}

          {/* Right section */}
          <div className="flex items-center gap-3 shrink-0">
            {showAppNav && <SearchButton />}
            {mounted && <LanguageSwitcher />}

            {/* ── LANDING ACTIONS ── */}
            {showLandingNav && (
              <div className="hidden md:flex items-center gap-4">
                <Link
                  href="/login"
                  className="font-mono text-[11px] uppercase tracking-label text-muted-foreground hover:text-foreground transition-colors"
                >
                  {t('Log in')}
                </Link>
                <Link
                  href="/register"
                  className="inline-flex items-center justify-center px-4 h-9 bg-primary hover:bg-primary/90 text-primary-foreground font-semibold uppercase tracking-wider text-[11px] rounded transition-colors"
                >
                  {t('Sign up')}
                </Link>
              </div>
            )}

            {/* ── APP PROFILE MENU ── */}
            {showAppNav && user && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" className="flex items-center gap-2 h-9 px-2">
                    <Avatar className="h-7 w-7 rounded-sm border border-border">
                      <AvatarFallback className="rounded-sm text-[10px] font-mono bg-muted text-foreground font-bold">
                        {getInitials(user.username)}
                      </AvatarFallback>
                    </Avatar>
                    <span className="hidden sm:inline text-xs text-foreground font-medium">{user.username}</span>
                    <ChevronDown className="h-3 w-3 text-muted-foreground" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-44 bg-popover border border-border">
                  <DropdownMenuItem asChild className="focus:bg-muted cursor-pointer">
                    <Link href="/profile" className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-wide">
                      <User className="h-3.5 w-3.5 text-primary" />
                      {t('Profile')}
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem asChild className="focus:bg-muted cursor-pointer">
                    <Link href="/my-picks" className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-wide">
                      <Target className="h-3.5 w-3.5 text-primary" />
                      {t('My picks')}
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem asChild className="focus:bg-muted cursor-pointer">
                    <Link href="/my-coupons" className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-wide">
                      <Ticket className="h-3.5 w-3.5 text-primary" />
                      {t('My combos')}
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem asChild className="focus:bg-muted cursor-pointer">
                    <Link href="/track-record" className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-wide">
                      <BarChart3 className="h-3.5 w-3.5 text-primary" />
                      {t('Track record')}
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem asChild className="focus:bg-muted cursor-pointer">
                    <Link href="/contact" className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-wide">
                      <LifeBuoy className="h-3.5 w-3.5 text-primary" />
                      {t('Help & contact')}
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuSeparator className="bg-border" />
                  <DropdownMenuItem
                    onClick={logout}
                    className="text-down focus:text-down focus:bg-muted cursor-pointer flex items-center gap-2 font-mono text-[11px] uppercase tracking-wide"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    {t('Sign out')}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}

            {/* Mobile burger (landing only) */}
            {showLandingNav && (
              <Sheet open={isMobileMenuOpen} onOpenChange={setIsMobileMenuOpen}>
                <SheetTrigger asChild>
                  <Button variant="ghost" size="icon" className="md:hidden h-9 w-9" aria-label={t('Open navigation menu')}>
                    <Menu className="h-5 w-5" />
                  </Button>
                </SheetTrigger>
                <SheetContent side="right" className="bg-background border-l border-border w-64 p-6 flex flex-col justify-between">
                  <SheetTitle className="sr-only">{t('Navigation menu')}</SheetTitle>
                  <SheetDescription className="sr-only"><BrandText>{t('Browse OnzScore navigation links, or sign in and create an account.')}</BrandText></SheetDescription>
                  <div className="space-y-8">
                    <Wordmark />
                    <nav className="flex flex-col gap-5">
                      {LANDING_NAV_LINKS.map(({ id, label }) => (
                        <Link
                          key={id}
                          href={`/decouvrir#${id}`}
                          onClick={(e) => handleNavClick(e, id)}
                          className="font-mono text-xs uppercase tracking-label text-muted-foreground hover:text-foreground transition-colors block"
                        >
                          {t(label)}
                        </Link>
                      ))}
                    </nav>
                  </div>

                  <div className="space-y-3 pt-6 border-t border-border">
                    <Link
                      href="/login"
                      onClick={() => setIsMobileMenuOpen(false)}
                      className="w-full inline-flex items-center justify-center h-10 border border-border hover:border-muted-foreground/40 text-foreground/80 font-mono text-[11px] uppercase tracking-label rounded transition-colors"
                    >
                      {t('Log in')}
                    </Link>
                    <Link
                      href="/register"
                      onClick={() => setIsMobileMenuOpen(false)}
                      className="w-full inline-flex items-center justify-center h-10 bg-primary hover:bg-primary/90 text-primary-foreground font-semibold text-[11px] uppercase tracking-wider rounded transition-colors"
                    >
                      {t('Sign up')}
                    </Link>
                  </div>
                </SheetContent>
              </Sheet>
            )}

          </div>
        </div>
      </header>

      {/* ── 3. APP MOBILE BOTTOM BAR ── */}
      {showAppNav && (
        <nav className="fixed bottom-0 left-0 right-0 z-50 md:hidden bg-card border-t border-border flex justify-around items-stretch px-1 pb-[env(safe-area-inset-bottom)] select-none">
          {[...APP_NAV_LINKS, { href: '/profile', label: tk('Profile'), icon: User }].map(({ href, label, icon: Icon }) => {
            const active = isActive(pathname, href);
            return (
              <Link
                key={label}
                href={href}
                className={cn(
                  'flex min-w-0 flex-1 flex-col items-center justify-center h-16 gap-1 px-0.5 text-[10px] font-medium leading-none transition-colors',
                  active ? 'text-primary' : 'text-muted-foreground hover:text-foreground'
                )}
                aria-current={active ? 'page' : undefined}
              >
                <Icon className={cn('h-5 w-5', active ? 'text-primary' : 'text-muted-foreground')} />
                <span className="max-w-full truncate">{t(label)}</span>
              </Link>
            );
          })}
        </nav>
      )}
    </div>
  );
}

