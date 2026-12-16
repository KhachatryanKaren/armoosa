'use client';

import { useTranslations } from 'next-intl';
import { setTextSize, useTextSize } from '@/lib/display';
import { TEXT_SIZES } from '@/lib/display-script';

export function TextSizeChoice() {
  const t = useTranslations('accountPage');
  const current = useTextSize();
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="text-muted mb-3">{t('textSizeText')}</legend>
      <div className="flex flex-wrap gap-x-6 gap-y-2">
        {TEXT_SIZES.map((size) => (
          <label key={size} className="flex min-h-9 cursor-pointer items-center gap-2.5">
            <input
              type="radio"
              name="textSize"
              className="accent-accent size-4"
              checked={current === size}
              onChange={() => setTextSize(size)}
            />
            {t(`textSizes.${size}`)}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
