'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState, type ReactNode } from 'react';

const ROUND =
  'bg-line hover:bg-muted/40 grid size-10 place-items-center rounded-full transition disabled:opacity-40';

/** Cards that go past the edge of the screen. A finger or the two buttons move them. */
export function CardRow({ children }: { children: ReactNode }) {
  const t = useTranslations('landing');
  const row = useRef<HTMLUListElement>(null);
  const [ends, setEnds] = useState({ isStart: true, isEnd: false });

  const look = () => {
    if (row.current !== null) {
      const { scrollLeft, clientWidth, scrollWidth } = row.current;
      const isStart = scrollLeft < 8;
      const isEnd = scrollLeft + clientWidth > scrollWidth - 8;
      setEnds((known) =>
        known.isStart === isStart && known.isEnd === isEnd ? known : { isStart, isEnd },
      );
    }
  };
  useEffect(() => {
    look();
    window.addEventListener('resize', look);
    return () => window.removeEventListener('resize', look);
  }, []);
  const move = (direction: 1 | -1) => {
    const card = row.current?.firstElementChild?.getBoundingClientRect().width ?? 0;
    row.current?.scrollBy({ left: direction * card });
  };

  return (
    <>
      <ul
        ref={row}
        onScroll={look}
        className="landing-cards flex snap-x gap-5 overflow-x-auto scroll-smooth pb-2 motion-reduce:scroll-auto"
      >
        {children}
      </ul>
      <div className="mx-auto mt-6 flex max-w-6xl justify-end gap-3 px-5 md:px-8">
        <button
          type="button"
          aria-label={t('before')}
          disabled={ends.isStart}
          className={ROUND}
          onClick={() => move(-1)}
        >
          <ChevronLeft aria-hidden className="size-5" />
        </button>
        <button
          type="button"
          aria-label={t('after')}
          disabled={ends.isEnd}
          className={ROUND}
          onClick={() => move(1)}
        >
          <ChevronRight aria-hidden className="size-5" />
        </button>
      </div>
    </>
  );
}
