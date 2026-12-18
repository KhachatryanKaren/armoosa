'use client';

import { Pause, Play } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { classes } from '@/components/classes';
import { Device, Picture } from './picture';
import alerts from './pictures/alerts.png';
import alertsPhone from './pictures/alerts-phone.png';
import dispatch from './pictures/dispatch.png';
import dispatchPhone from './pictures/dispatch-phone.png';
import invoices from './pictures/invoices.png';
import invoicesPhone from './pictures/invoices-phone.png';
import trips from './pictures/trips.png';
import tripsPhone from './pictures/trips-phone.png';
import { useInView } from './use-in-view';

const NAMES = ['dispatch', 'trips', 'alerts', 'invoices'] as const;
type Name = (typeof NAMES)[number];
const PICTURES = {
  dispatch: { wide: dispatch, phone: dispatchPhone },
  trips: { wide: trips, phone: tripsPhone },
  alerts: { wide: alerts, phone: alertsPhone },
  invoices: { wide: invoices, phone: invoicesPhone },
};

/**
 * Four pages of the app, one after another. The line under the name is the clock: when it is full,
 * the next page comes. Who asked their computer for less movement sees no line, so nothing moves.
 */
export function Highlights() {
  const t = useTranslations('landing.highlights');
  const [shown, setShown] = useState<Name>('dispatch');
  const [plays, setPlays] = useState(true);
  const { ref, isInView } = useInView<HTMLDivElement>(0.4);
  const next = () => setShown(NAMES[(NAMES.indexOf(shown) + 1) % NAMES.length] ?? 'dispatch');

  return (
    <div ref={ref}>
      <Device className="mx-auto max-w-80 sm:max-w-none">
        <div className="grid">
          {NAMES.map((name) => (
            <div
              key={name}
              aria-hidden={name !== shown}
              className={classes(
                'col-start-1 row-start-1 transition-opacity duration-500',
                name !== shown && 'opacity-0',
              )}
            >
              <Picture {...PICTURES[name]} alt={t(`${name}.alt`)} />
            </div>
          ))}
        </div>
      </Device>
      <p className="mx-auto mt-10 flex min-h-20 max-w-2xl flex-col text-center text-xl font-semibold text-balance">
        <span>{t(`${shown}.title`)}</span>
        <span className="text-muted">{t(`${shown}.text`)}</span>
      </p>
      <div className="mt-6 flex items-center justify-center gap-3">
        <div role="group" aria-label={t('pages')} className="bg-canvas flex rounded-full p-1">
          {NAMES.map((name) => (
            <button
              key={name}
              type="button"
              aria-pressed={name === shown}
              className={classes(
                'rounded-full px-3 py-2 text-sm transition-colors sm:px-5 sm:text-base',
                name === shown ? 'bg-surface font-medium shadow-sm' : 'text-muted hover:text-ink',
              )}
              onClick={() => {
                setShown(name);
                setPlays(false);
              }}
            >
              <span className="relative block">
                {t(`${name}.name`)}
                {name === shown && plays && (
                  <span
                    aria-hidden
                    className="landing-clock bg-accent absolute inset-x-0 -bottom-1 h-0.5 origin-left rounded-full"
                    style={{ animationPlayState: isInView ? 'running' : 'paused' }}
                    onAnimationEnd={next}
                  />
                )}
              </span>
            </button>
          ))}
        </div>
        <button
          type="button"
          aria-label={t(plays ? 'pause' : 'play')}
          title={t(plays ? 'pause' : 'play')}
          className="bg-canvas hover:bg-line grid size-11 shrink-0 place-items-center rounded-full transition-colors motion-reduce:hidden"
          onClick={() => setPlays(!plays)}
        >
          {plays ? (
            <Pause aria-hidden className="size-4 fill-current" />
          ) : (
            <Play aria-hidden className="size-4 fill-current" />
          )}
        </button>
      </div>
    </div>
  );
}
