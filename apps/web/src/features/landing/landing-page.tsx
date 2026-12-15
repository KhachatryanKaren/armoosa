import { useTranslations } from 'next-intl';
import Image, { type StaticImageData } from 'next/image';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { buttonClasses } from '@/components/button';
import { classes } from '@/components/classes';
import { RouteMark } from '@/components/route-mark';
import boardDark from './board-dark.png';
import boardLight from './board-light.png';
import boardPhoneDark from './board-phone-dark.png';
import boardPhoneLight from './board-phone-light.png';

const SECTIONS = ['ride', 'features', 'privacy'] as const;
const RIDE_STEPS = ['booked', 'assigned', 'pickup', 'dropoff', 'back'] as const;
const PRIVACY_ITEMS = ['apart', 'notes', 'rights', 'history'] as const;

const WIDTH = 'mx-auto w-full max-w-6xl px-5 md:px-8';
const HEADING = 'text-2xl font-semibold tracking-tight text-balance md:text-4xl';

/** The public front page. It asks the API for nothing, so it can also live on its own address. */
export function LandingPage() {
  const t = useTranslations('landing');
  const app = useTranslations('app');
  return (
    <div className="bg-surface flex min-h-dvh flex-col text-base">
      <header className={classes(WIDTH, 'flex items-center gap-x-6 py-4')}>
        <p className="mr-auto flex items-center gap-2.5 font-semibold whitespace-nowrap">
          <RouteMark className="text-accent size-6 shrink-0" />
          {app('title')}
        </p>
        <nav aria-label={t('menu')} className="hidden gap-6 md:flex">
          {SECTIONS.map((name) => (
            <a key={name} href={`#${name}`} className="text-muted hover:text-ink">
              {t(`nav.${name}`)}
            </a>
          ))}
        </nav>
        <Link href="/login" className="text-accent font-medium whitespace-nowrap hover:underline">
          {t('signIn')}
        </Link>
        <Link
          href="/register"
          className={classes(buttonClasses('primary', 'min-h-10 px-4'), 'max-sm:hidden')}
        >
          {t('registerShort')}
        </Link>
      </header>

      <main className="flex-1">
        <section className={classes(WIDTH, 'pt-10 md:pt-20')}>
          <h1 className="max-w-3xl text-4xl leading-[1.08] font-semibold tracking-tight text-balance md:text-6xl">
            {app('promise')}
          </h1>
          <p className="text-muted mt-5 max-w-xl text-lg text-pretty">{t('text')}</p>
          <Actions />
          <figure className="mt-12 md:mt-16">
            <Board light={boardLight} dark={boardDark} className="max-sm:hidden" />
            <Board light={boardPhoneLight} dark={boardPhoneDark} className="sm:hidden" />
            <figcaption className="text-muted mt-3 text-sm">{t('boardNote')}</figcaption>
          </figure>
        </section>

        <Section id="ride" className="bg-accent-soft mt-20 md:mt-28">
          <h2 className={HEADING}>{t('ride.title')}</h2>
          <p className="text-muted mt-2">{t('ride.text')}</p>
          <ol className="mt-10 md:mt-14">
            {RIDE_STEPS.map((name) => (
              <li
                key={name}
                className="group relative grid gap-x-12 pb-10 pl-9 last:pb-0 md:grid-cols-[12rem_1fr] md:pl-0"
              >
                <RoadStop />
                <p className="text-muted tabular-nums md:text-right">
                  {t(`ride.steps.${name}.time`)}
                </p>
                <div className="max-w-xl">
                  <h3 className="text-lg font-semibold">{t(`ride.steps.${name}.title`)}</h3>
                  <p className="mt-1 text-pretty">{t(`ride.steps.${name}.text`)}</p>
                </div>
              </li>
            ))}
          </ol>
        </Section>

        <Section id="features">
          <h2 className={HEADING}>{t('features.title')}</h2>
          <div className="mt-10 md:mt-14">
            <FeatureGroup title={t('features.groups.plan.title')}>
              <li>{t('features.groups.plan.items.repeat')}</li>
              <li>{t('features.groups.plan.items.back')}</li>
              <li>{t('features.groups.plan.items.stops')}</li>
            </FeatureGroup>
            <FeatureGroup title={t('features.groups.day.title')}>
              <li>{t('features.groups.day.items.assign')}</li>
              <li>{t('features.groups.day.items.change')}</li>
              <li>{t('features.groups.day.items.problem')}</li>
            </FeatureGroup>
            <FeatureGroup title={t('features.groups.records.title')}>
              <li>{t('features.groups.records.items.documents')}</li>
              <li>{t('features.groups.records.items.authorizations')}</li>
              <li>{t('features.groups.records.items.correct')}</li>
            </FeatureGroup>
          </div>
        </Section>

        <Section id="privacy" className="bg-canvas">
          <div className="grid gap-x-16 gap-y-10 md:grid-cols-[2fr_3fr]">
            <h2 className={HEADING}>{t('privacy.title')}</h2>
            <dl className="grid gap-x-10 gap-y-8 sm:grid-cols-2">
              {PRIVACY_ITEMS.map((name) => (
                <div key={name}>
                  <dt className="font-semibold">{t(`privacy.items.${name}.title`)}</dt>
                  <dd className="text-muted mt-1 text-pretty">{t(`privacy.items.${name}.text`)}</dd>
                </div>
              ))}
            </dl>
          </div>
        </Section>

        <Section>
          <h2 className={HEADING}>{t('start.title')}</h2>
          <p className="text-muted mt-3 text-lg">{t('start.text')}</p>
          <Actions />
        </Section>
      </main>

      <footer className="border-line border-t">
        <p className={classes(WIDTH, 'text-muted py-6 text-sm')}>{app('title')}</p>
      </footer>
    </div>
  );
}

function Actions() {
  const t = useTranslations('landing');
  const size = 'min-h-12 px-5';
  return (
    <div className="mt-8 flex flex-wrap gap-3">
      <Link href="/register" className={buttonClasses('primary', size)}>
        {t('register')}
      </Link>
      <Link href="/login" className={buttonClasses('secondary', size)}>
        {t('signIn')}
      </Link>
    </div>
  );
}

interface SectionProps {
  readonly id?: (typeof SECTIONS)[number];
  readonly className?: string;
  readonly children: ReactNode;
}

function Section({ id, className, children }: SectionProps) {
  return (
    <section id={id} className={classes('py-20 md:py-28', className)}>
      <div className={WIDTH}>{children}</div>
    </section>
  );
}

/** A stop on the road of the logo. The last one is filled, like there. */
function RoadStop() {
  return (
    <span aria-hidden className="absolute inset-y-0 left-1.5 md:left-[13.5rem]">
      <span className="bg-accent absolute top-3 -left-[1.5px] h-full w-[3px] group-last:hidden" />
      <span className="border-accent bg-accent-soft group-last:bg-accent absolute top-1 -left-2 size-4 rounded-full border-[3px]" />
    </span>
  );
}

function FeatureGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="border-line grid gap-x-12 gap-y-3 border-t py-8 md:grid-cols-[12rem_1fr]">
      <h3 className="text-lg font-semibold">{title}</h3>
      <ul className="flex max-w-2xl flex-col gap-3 text-pretty">{children}</ul>
    </div>
  );
}

interface BoardProps {
  readonly light: StaticImageData;
  readonly dark: StaticImageData;
  readonly className: string;
}

/** The browser loads only the picture that is visible. */
function Board({ light, dark, className }: BoardProps) {
  const t = useTranslations('landing');
  const look = 'border-line w-full rounded-lg border shadow-xl shadow-black/5';
  const sizes = '(min-width: 72rem) 68rem, 100vw';
  return (
    <div className={className}>
      <Image
        src={light}
        alt={t('boardAlt')}
        sizes={sizes}
        className={classes(look, 'dark:hidden')}
      />
      <Image
        src={dark}
        alt={t('boardAlt')}
        sizes={sizes}
        className={classes(look, 'hidden dark:block')}
      />
    </div>
  );
}
