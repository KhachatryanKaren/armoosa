import { useTranslations } from 'next-intl';

const NAMES = ['home', 'clinic', 'hospital', 'pharmacy', 'pickup', 'dropoff'] as const;

/** Faster than typing, and these names tell nothing about the passenger. */
export function PlaceNames({ onPick }: { onPick: (name: string) => void }) {
  const t = useTranslations('placeNames');
  return (
    <div role="group" aria-label={t('title')} className="flex flex-wrap gap-1.5">
      {NAMES.map((name) => (
        <button
          key={name}
          type="button"
          className="chip px-2.5 py-0.5 text-xs"
          onClick={() => onPick(t(name))}
        >
          {t(name)}
        </button>
      ))}
    </div>
  );
}
