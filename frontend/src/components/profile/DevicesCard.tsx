'use client';

import { useCallback, useEffect, useState } from 'react';
import { Laptop, Loader2, MonitorSmartphone, ShieldCheck, Smartphone, Tablet } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import { authApi, type DeviceSession } from '@/lib/api';
import { logger } from '@/lib/logger';
import { useLocale } from '@/i18n/LocaleProvider';
import { deviceKind, isActiveNow, type DeviceKind } from './devices';

const ICONS: Record<DeviceKind, typeof Laptop> = {
  phone: Smartphone, tablet: Tablet, computer: Laptop, unknown: MonitorSmartphone,
};

const secondary =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-btn border border-chalk bg-surface px-4 text-[15px] font-bold text-pitch ' +
  'transition-colors hover:bg-tint focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pitch ' +
  'disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none';

/**
 * "Connected devices": every device signed in to the account, with its last activity, a button to
 * sign one out and one to sign all the others out. An account can be open on two devices at most.
 */
export function DevicesCard() {
  const { t, dateLocale } = useLocale();
  const [devices, setDevices] = useState<DeviceSession[] | null>(null);
  const [max, setMax] = useState(2);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState<string | null>(null); // a device id, or 'others'
  const [problem, setProblem] = useState(false);

  const load = useCallback(() => {
    authApi.sessions()
      .then(({ data }) => { setDevices(data.sessions); setMax(data.maxSessions); })
      .catch((err) => { logger.error('Failed to load the connected devices', err); setFailed(true); });
  }, []);

  // First load: state is only set once the answer arrives, never synchronously inside the effect.
  useEffect(() => { load(); }, [load]);

  const retry = () => { setFailed(false); setDevices(null); load(); };

  const signOut = async (id: string) => {
    setBusy(id);
    setProblem(false);
    try {
      await authApi.revokeSession(id);
      setDevices((list) => (list ? list.filter((device) => device.id !== id) : list));
    } catch (err) {
      logger.error('Failed to sign a device out', err);
      setProblem(true);
    } finally {
      setBusy(null);
    }
  };

  const signOutOthers = async () => {
    setBusy('others');
    setProblem(false);
    try {
      await authApi.revokeOtherSessions();
      setDevices((list) => (list ? list.filter((device) => device.current) : list));
    } catch (err) {
      logger.error('Failed to sign the other devices out', err);
      setProblem(true);
    } finally {
      setBusy(null);
    }
  };

  const others = devices ? devices.filter((device) => !device.current) : [];

  return (
    <section id="devices" aria-labelledby="devices-title" className="scroll-mt-52 rounded-card border border-chalk bg-surface p-5">
      <h2 id="devices-title" className="flex items-start gap-3 text-[19px] font-bold leading-snug text-ink">
        <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-pitch" strokeWidth={2} aria-hidden="true" />
        <span>{t('Connected devices')}</span>
      </h2>
      <p className="mt-2 text-[15px] leading-relaxed text-ink-muted">
        {t('Your account can be open on {n} devices at once. A new sign-in beyond that signs the oldest device out.', { n: max })}
      </p>

      {failed ? (
        <div role="alert" className="mt-4 rounded-btn border border-down/40 bg-down/[0.06] p-4 text-[15px] text-down">
          <p>{t('We could not load your devices.')}</p>
          <button type="button" onClick={retry} className={`${secondary} mt-3`}>{t('Try again')}</button>
        </div>
      ) : devices === null ? (
        <div aria-hidden="true" className="mt-4 h-20 animate-pulse rounded-btn bg-chalk motion-reduce:animate-none" />
      ) : (
        <>
          <ul className="mt-4 divide-y divide-chalk/60 rounded-btn border border-chalk">
            {devices.map((device) => {
              const Icon = ICONS[deviceKind(device.deviceLabel)];
              const active = device.current || isActiveNow(device.lastSeenAt);
              return (
                // On a phone the button sits under the name (full width, easy to hit); from `sm` it moves to the right.
                <li key={device.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:gap-4">
                  <div className="flex min-w-0 flex-1 items-start gap-4">
                    <Icon className="mt-0.5 h-6 w-6 shrink-0 text-pitch" strokeWidth={1.8} aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[16px] font-bold text-ink">
                        <span className="break-words">{device.deviceLabel ?? t('Unknown device')}</span>
                        {device.current && (
                          <span className="rounded-full bg-tint px-2.5 py-0.5 text-[13px] font-bold text-pitch">{t('This device')}</span>
                        )}
                      </p>
                      <p className="text-[14px] text-ink-muted">
                        {active
                          ? t('Active now')
                          : t('Last active {when}', { when: formatDistanceToNow(new Date(device.lastSeenAt), { addSuffix: true, locale: dateLocale }) })}
                      </p>
                    </div>
                  </div>
                  {!device.current && (
                    <button
                      type="button"
                      onClick={() => void signOut(device.id)}
                      disabled={busy !== null}
                      className={`${secondary} w-full sm:w-auto`}
                      aria-label={t('Sign out {device}', { device: device.deviceLabel ?? t('Unknown device') })}
                    >
                      {busy === device.id && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                      {t('Sign this device out')}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>

          {others.length > 0 && (
            <button type="button" onClick={() => void signOutOthers()} disabled={busy !== null} className={`${secondary} mt-4`}>
              {busy === 'others' && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              {t('Sign out all the other devices')}
            </button>
          )}
          {others.length === 0 && devices.length > 0 && (
            <p className="mt-3 text-[14px] text-ink-muted">{t('No other device is signed in.')}</p>
          )}
          {problem && <p role="alert" className="mt-3 text-[14px] text-down">{t('We could not sign the device out. Please try again.')}</p>}
        </>
      )}
    </section>
  );
}
