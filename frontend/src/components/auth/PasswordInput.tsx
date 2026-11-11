'use client';

import { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useT } from '@/i18n/LocaleProvider';

interface PasswordInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type'> {
  error?: boolean;
}

export function PasswordInput({ className, error, ...props }: PasswordInputProps) {
  const t = useT();
  const [show, setShow] = useState(false);

  return (
    <div className="relative">
      <input
        type={show ? 'text' : 'password'}
        className={cn(
          'h-12 w-full rounded-btn border px-3.5 text-[16px]',
          'bg-surface text-ink placeholder:text-ink-muted',
          'outline-none transition-colors duration-150 motion-reduce:transition-none',
          'border-[#B9C7C0] focus:border-pitch focus:ring-2 focus:ring-pitch/20',
          error && 'border-down focus:border-down focus:ring-down/20',
          'pr-12',
          className
        )}
        {...props}
      />
      <button
        type="button"
        onClick={() => setShow((v) => !v)}
        aria-label={show ? t('Hide password') : t('Show password')}
        className="absolute right-0.5 top-0.5 flex h-11 w-11 items-center justify-center rounded-btn text-ink-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-pitch"
      >
        {show ? <EyeOff className="h-5 w-5" aria-hidden="true" /> : <Eye className="h-5 w-5" aria-hidden="true" />}
      </button>
    </div>
  );
}

