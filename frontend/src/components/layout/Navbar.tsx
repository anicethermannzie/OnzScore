'use client';

import { useState } from 'react';
import { useHydrated } from '@/hooks/useHydrated';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { User, LogOut, ChevronDown, Trophy, CalendarDays, Menu, X as CloseIcon, Ticket, Target, BarChart3, LifeBuoy } from 'lucide-react';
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

// Desktop navigation: the same destinations as the phone's bottom bar (home-screen/BottomBar), plus
// Competitions, which the phone reaches from the profile menu. "My picks" and "Track record" live in
// the profile menu: they matter after the first visit, not before it.
const APP_NAV_LINKS = [
  { href: '/', label: tk('Matches') },
  { href: '/analyses', label: tk('Analyses') },
  { href: '/vip', label: tk('VIP') },
  { href: '/leagues', label: tk('Competitions') },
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
          <p className="text-[13px] text-muted-foreground">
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
                  className="text-[14px] font-medium text-muted-foreground hover:text-foreground transition-colors"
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
                      'relative flex items-center gap-1.5 px-3 h-14 text-[14px] font-medium transition-colors',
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
                  className="text-[14px] font-medium text-muted-foreground hover:text-foreground transition-colors"
                >
                  {t('Log in')}
                </Link>
                <Link
                  href="/register"
                  className="inline-flex items-center justify-center px-4 h-9 bg-primary hover:bg-primary/90 text-primary-foreground font-bold text-[14px] rounded transition-colors"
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
                    <Avatar className="h-8 w-8">
                      <AvatarFallback className="bg-pitch text-[12px] font-bold text-white">
                        {getInitials(user.username)}
                      </AvatarFallback>
                    </Avatar>
                    <span className="hidden sm:inline text-xs text-foreground font-medium">{user.username}</span>
                    <ChevronDown className="h-3 w-3 text-muted-foreground" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-44 bg-popover border border-border">
                  <DropdownMenuItem asChild className="focus:bg-muted cursor-pointer">
                    <Link href="/profile" className="flex items-center gap-2 text-[14px] font-medium">
                      <User className="h-3.5 w-3.5 text-primary" />
                      {t('Profile')}
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem asChild className="focus:bg-muted cursor-pointer md:hidden">
                    <Link href="/leagues" className="flex items-center gap-2 text-[14px] font-medium">
                      <Trophy className="h-3.5 w-3.5 text-primary" />
                      {t('Competitions')}
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem asChild className="focus:bg-muted cursor-pointer md:hidden">
                    <Link href="/matches" className="flex items-center gap-2 text-[14px] font-medium">
                      <CalendarDays className="h-3.5 w-3.5 text-primary" />
                      {t('All matches')}
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem asChild className="focus:bg-muted cursor-pointer">
                    <Link href="/my-picks" className="flex items-center gap-2 text-[14px] font-medium">
                      <Target className="h-3.5 w-3.5 text-primary" />
                      {t('My picks')}
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem asChild className="focus:bg-muted cursor-pointer">
                    <Link href="/my-coupons" className="flex items-center gap-2 text-[14px] font-medium">
                      <Ticket className="h-3.5 w-3.5 text-primary" />
                      {t('My coupons')}
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem asChild className="focus:bg-muted cursor-pointer">
                    <Link href="/track-record" className="flex items-center gap-2 text-[14px] font-medium">
                      <BarChart3 className="h-3.5 w-3.5 text-primary" />
                      {t('Track record')}
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem asChild className="focus:bg-muted cursor-pointer">
                    <Link href="/contact" className="flex items-center gap-2 text-[14px] font-medium">
                      <LifeBuoy className="h-3.5 w-3.5 text-primary" />
                      {t('Help & contact')}
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuSeparator className="bg-border" />
                  <DropdownMenuItem
                    onClick={logout}
                    className="text-down focus:text-down focus:bg-muted cursor-pointer flex items-center gap-2 text-[14px] font-medium"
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
                  <SheetDescription className="sr-only">{t('Browse OnzScore navigation links, or sign in and create an account.')}</SheetDescription>
                  <div className="space-y-8">
                    <Wordmark />
                    <nav className="flex flex-col gap-5">
                      {LANDING_NAV_LINKS.map(({ id, label }) => (
                        <Link
                          key={id}
                          href={`/decouvrir#${id}`}
                          onClick={(e) => handleNavClick(e, id)}
                          className="text-[15px] font-medium text-muted-foreground hover:text-foreground transition-colors block"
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
                      className="w-full inline-flex items-center justify-center h-10 border border-border hover:border-muted-foreground/40 text-foreground/80 text-[14px] font-medium rounded transition-colors"
                    >
                      {t('Log in')}
                    </Link>
                    <Link
                      href="/register"
                      onClick={() => setIsMobileMenuOpen(false)}
                      className="w-full inline-flex items-center justify-center h-10 bg-primary hover:bg-primary/90 text-primary-foreground font-bold text-[14px] rounded transition-colors"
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

    </div>
  );
}

