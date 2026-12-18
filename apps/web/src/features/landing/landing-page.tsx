import {
  BellRing,
  ChevronRight,
  ClipboardCheck,
  Database,
  FileSpreadsheet,
  History,
  KeyRound,
  LockKeyhole,
  MessagesSquare,
  UserRoundCog,
  type LucideIcon,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import Image from 'next/image';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { classes } from '@/components/classes';
import { CardRow } from './card-row';
import { FloatingMenu } from './floating-menu';
import { Highlights } from './highlights';
import { Device, Picture } from './picture';
import driver from './pictures/driver.png';
import overview from './pictures/overview.png';
import overviewPhone from './pictures/overview-phone.png';
import { pill } from './pill';
import type { SectionName } from './sections';
import { SiteFooter } from './site-footer';
import { SiteHeader } from './site-header';

const RIDE_STEPS = ['booked', 'assigned', 'pickup', 'dropoff', 'back'] as const;
/** Each word with its own color. */
const WORDS = {
  trips: 'from-warning to-danger',
  drivers: 'from-accent to-good',
  payers: 'from-accent to-group',
  alerts: 'from-danger to-group',
  claims: 'from-good to-accent',
  history: 'from-group to-accent',
} as const;
const WORD_NAMES = Object.keys(WORDS) as (keyof typeof WORDS)[];
const FACTS = {
  alerts: BellRing,
  messages: MessagesSquare,
  checks: ClipboardCheck,
  reports: FileSpreadsheet,
} as const satisfies Record<string, LucideIcon>;
const FACT_NAMES = Object.keys(FACTS) as (keyof typeof FACTS)[];
const PRIVACY = {
  apart: { icon: Database, color: 'text-accent' },
  notes: { icon: LockKeyhole, color: 'text-good' },
  rights: { icon: UserRoundCog, color: 'text-warning' },
  history: { icon: History, color: 'text-group' },
  login: { icon: KeyRound, color: 'text-danger' },
} as const;
const PRIVACY_NAMES = Object.keys(PRIVACY) as (keyof typeof PRIVACY)[];

const WIDTH = 'mx-auto w-full max-w-6xl px-5 md:px-8';
const HEADING = 'text-4xl font-semibold tracking-tight text-balance md:text-6xl';

/** The public front page. It asks the API for nothing, so it can also live on its own address. */
export function LandingPage() {
  const t = useTranslations('landing');
  const app = useTranslations('app');
  const strong = { strong: (text: ReactNode) => <strong className="text-ink">{text}</strong> };
  return (
    <div id="overview" className="bg-surface min-h-dvh overflow-x-clip text-base">
      <SiteHeader />
      <FloatingMenu />
      <main>
        <section className={classes(WIDTH, 'pt-14 text-center md:pt-20')}>
          <h1 className="mx-auto max-w-5xl text-5xl leading-[1.05] font-semibold tracking-tight text-balance md:text-7xl lg:text-8xl">
            {app('promise')}
          </h1>
          <p className="mx-auto mt-5 max-w-2xl text-xl font-medium text-balance md:text-2xl">
            {t('text')}
          </p>
          <Actions />
          <Device className="mx-auto mt-14 max-w-80 sm:max-w-none md:mt-18">
            <Picture wide={overview} phone={overviewPhone} alt={t('overviewAlt')} isFirst />
          </Device>
          <p className="text-muted mt-4 text-xs">{t('madeUp')}</p>
        </section>

        <section className={classes(WIDTH, 'landing-rise pt-28 text-center md:pt-40')}>
          <h2 className={HEADING}>{t('words.title')}</h2>
          <p className="text-muted mx-auto mt-6 max-w-3xl text-xl font-medium text-balance md:text-2xl">
            {t.rich('words.text', strong)}
          </p>
          <ul className="mt-16 grid grid-cols-2 gap-x-6 gap-y-14 md:mt-24 md:grid-cols-3">
            {WORD_NAMES.map((name) => (
              <li key={name}>
                <p
                  className={classes(
                    'bg-linear-to-r bg-clip-text pb-1 text-4xl font-semibold tracking-tight text-transparent md:text-5xl',
                    WORDS[name],
                  )}
                >
                  {t(`words.items.${name}.title`)}
                </p>
                <p className="mt-1 font-medium text-balance">{t(`words.items.${name}.text`)}</p>
              </li>
            ))}
          </ul>
        </section>

        <Section id="highlights">
          <h2 className={classes(HEADING, 'landing-rise mb-12 md:mb-16')}>
            {t('highlights.title')}
          </h2>
          <Highlights />
        </Section>

        <Section id="ride" className="bg-canvas">
          <div className="grid items-center gap-x-16 gap-y-16 lg:grid-cols-[1fr_20rem]">
            <div>
              <h2 className={HEADING}>{t('ride.title')}</h2>
              <p className="text-muted mt-4 text-xl">{t('ride.text')}</p>
              <ol className="mt-12 md:mt-14">
                {RIDE_STEPS.map((name) => (
                  <li
                    key={name}
                    className="group relative grid gap-x-12 pb-9 pl-9 last:pb-0 md:grid-cols-[11rem_1fr] md:pl-0"
                  >
                    <RoadStop />
                    <p className="text-muted tabular-nums md:text-right">
                      {t(`ride.steps.${name}.time`)}
                    </p>
                    <div className="max-w-xl">
                      <h3 className="text-lg font-semibold">{t(`ride.steps.${name}.title`)}</h3>
                      <p className="text-muted mt-1 text-pretty">{t(`ride.steps.${name}.text`)}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
            <figure className="mx-auto w-full max-w-72 lg:max-w-none">
              <Device>
                <Image src={driver} alt={t('driverAlt')} sizes="20rem" className="h-auto w-full" />
              </Device>
              <figcaption className="text-muted mt-5 text-center text-balance">
                {t('driverNote')}
              </figcaption>
            </figure>
          </div>
        </Section>

        <section className={classes(WIDTH, 'max-w-5xl py-24 md:py-36')}>
          <ul className="grid gap-x-20 gap-y-16 sm:grid-cols-2 md:gap-y-24">
            {FACT_NAMES.map((name) => {
              const Icon = FACTS[name];
              return (
                <li key={name} className="landing-rise">
                  <Icon aria-hidden strokeWidth={1.5} className="size-14" />
                  <p className="text-muted mt-7 max-w-sm text-2xl leading-snug font-semibold text-pretty">
                    {t.rich(`facts.${name}`, strong)}
                  </p>
                </li>
              );
            })}
          </ul>
        </section>

        <section id="privacy" className="bg-canvas scroll-mt-8 py-24 md:py-32">
          <h2 className={classes(HEADING, WIDTH, 'mb-12 md:mb-16')}>
            <span className="block max-w-3xl">{t('privacy.title')}</span>
          </h2>
          <CardRow>
            {PRIVACY_NAMES.map((name) => {
              const { icon: Icon, color } = PRIVACY[name];
              return (
                <li
                  key={name}
                  className="bg-surface flex min-h-80 w-[85vw] max-w-96 shrink-0 snap-center flex-col rounded-[2rem] p-9"
                >
                  <Icon aria-hidden strokeWidth={1.5} className={classes('size-12', color)} />
                  <h3 className="mt-auto pt-10 text-2xl leading-tight font-semibold text-balance">
                    {t(`privacy.items.${name}.title`)}
                  </h3>
                  <p className="text-muted mt-3 text-pretty">{t(`privacy.items.${name}.text`)}</p>
                </li>
              );
            })}
          </CardRow>
        </section>

        <section className={classes(WIDTH, 'landing-rise py-28 text-center md:py-40')}>
          <h2 className={HEADING}>{t('start.title')}</h2>
          <p className="text-muted mt-5 text-xl font-medium text-balance md:text-2xl">
            {t('start.text')}
          </p>
          <Actions />
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}

function Actions() {
  const t = useTranslations('landing');
  return (
    <div className="mt-8 flex flex-wrap items-center justify-center gap-x-8 gap-y-4 text-lg">
      <Link href="/register" className={pill('primary', 'min-h-12 px-6')}>
        {t('register')}
      </Link>
      <Link href="/login" className="text-accent inline-flex items-center hover:underline">
        {t('signIn')}
        <ChevronRight aria-hidden className="mt-0.5 size-5" />
      </Link>
    </div>
  );
}

interface SectionProps {
  readonly id: SectionName;
  readonly className?: string;
  readonly children: ReactNode;
}

function Section({ id, className, children }: SectionProps) {
  return (
    <section id={id} className={classes('scroll-mt-8 py-24 md:py-36', className)}>
      <div className={WIDTH}>{children}</div>
    </section>
  );
}

/** A stop on the road of the logo. The last one is filled, like there. */
function RoadStop() {
  return (
    <span aria-hidden className="absolute inset-y-0 left-1.5 md:left-[12.5rem]">
      <span className="bg-accent absolute top-3 -left-[1.5px] h-full w-[3px] group-last:hidden" />
      <span className="border-accent bg-canvas group-last:bg-accent absolute top-1 -left-2 size-4 rounded-full border-[3px]" />
    </span>
  );
}
