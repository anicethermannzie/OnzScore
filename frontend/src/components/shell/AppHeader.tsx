'use client';

import { useState } from 'react';
import Link from 'next/link';
import * as Dialog from '@radix-ui/react-dialog';
import { ChevronLeft, CircleHelp, Menu } from 'lucide-react';
import { useT } from '@/i18n/LocaleProvider';
import { VipText } from '@/components/common/VipText';
import { useGoBack } from '@/lib/navigation';
import { cn } from '@/lib/utils';
import { LiveIcon } from './icons';
import { useShellStore } from './shellStore';
import type { Screen } from './screens';

/** Round 44px button of the header: black at 18 %, white rim at 35 %. */
export const headerButton =
  'flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/35 bg-black/[.18] text-white ' +
  'transition-colors hover:bg-black/30 motion-reduce:transition-none ' +
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white';

function HelpButton({ title, help }: { title: string; help: string }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger aria-label={t('What this screen shows')} className={headerButton}>
        <CircleHelp className="h-[22px] w-[22px]" strokeWidth={1.8} aria-hidden="true" />
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-[#10231C]/60 data-[state=open]:animate-in data-[state=open]:fade-in-0 motion-reduce:animate-none" />
        <Dialog.Content className="fixed left-1/2 top-[84px] z-50 w-[calc(100%-28px)] max-w-[420px] -translate-x-1/2 rounded-card border border-chalk bg-surface p-5 text-ink shadow-bar outline-none">
          <Dialog.Title className="text-[17px] font-bold">{title}</Dialog.Title>
          <Dialog.Description className="mt-2 text-[15px] leading-relaxed text-ink">{help}</Dialog.Description>
          <Dialog.Close className="mt-4 flex h-11 w-full items-center justify-center rounded-btn bg-pitch text-[15px] font-bold text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pitch">
            {t('Got it')}
          </Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function BackButton({ fallback }: { fallback: string }) {
  const t = useT();
  const goBack = useGoBack(fallback);
  return (
    <button type="button" onClick={goBack} aria-label={t('Back')} className={headerButton}>
      <ChevronLeft className="h-6 w-6" strokeWidth={2} aria-hidden="true" />
    </button>
  );
}

/**
 * The shared header: 64px, pitch green. Menu (or back) on the left, the page title in the
 * middle, "?" and the page's own button on the right.
 */
export function AppHeader({ screen, railVisible }: { screen: Screen; railVisible?: boolean }) {
  const t = useT();
  const openMenu = useShellStore((s) => s.setMenuOpen);
  const override = useShellStore((s) => s.header);
  const title = override?.title ?? t(screen.title);

  return (
    <header className="sticky top-0 z-40 bg-pitch text-white shadow-top">
      <div className="relative mx-auto flex h-16 w-full max-w-[760px] items-center justify-between px-3.5">
        {screen.back ? (
          <BackButton fallback={screen.back} />
        ) : (
          <button
            type="button"
            onClick={() => openMenu(true)}
            aria-label={t('Open the menu')}
            aria-haspopup="dialog"
            className={cn(headerButton, railVisible && 'xl:invisible')}
          >
            <Menu className="h-[22px] w-[22px]" strokeWidth={2} aria-hidden="true" />
          </button>
        )}

        <h1 className="pointer-events-none absolute inset-x-[112px] line-clamp-2 text-center font-sans text-[16.5px] font-semibold leading-tight tracking-normal"><VipText>{title}</VipText></h1>

        <div className="flex items-center gap-2">
          <HelpButton title={title} help={t(screen.help)} />
          {override?.action}
          {screen.action === 'live' && (
            <Link href="/live" aria-label={t('Live matches')} className={headerButton}>
              <LiveIcon size={24} />
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
