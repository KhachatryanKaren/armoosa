import { getImageProps, type StaticImageData } from 'next/image';
import { classes } from '@/components/classes';

interface PictureProps {
  readonly wide: StaticImageData;
  /** The same page on a phone, because the wide one would be too small to read there. */
  readonly phone: StaticImageData;
  readonly alt: string;
  /** Visible without scrolling. */
  readonly isFirst?: boolean;
}

/** A page of the app. The browser loads only the one that fits the screen. */
export function Picture({ wide, phone, alt, isFirst = false }: PictureProps) {
  const load = isFirst
    ? ({ loading: 'eager', fetchPriority: 'high' } as const)
    : ({ loading: 'lazy' } as const);
  const large = getImageProps({ src: wide, alt, sizes: '(min-width: 72rem) 68rem, 95vw', ...load });
  const small = getImageProps({ src: phone, alt, sizes: '20rem', ...load });
  return (
    <picture>
      <source
        media="(min-width: 40rem)"
        srcSet={large.props.srcSet}
        sizes={large.props.sizes}
        width={wide.width}
        height={wide.height}
      />
      <img {...small.props} alt={alt} className="block h-auto w-full" />
    </picture>
  );
}

/** The black edge of a tablet, or of a phone on a small screen. */
export function Device({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <div
      className={classes(
        'rounded-[2.25rem] bg-neutral-950 p-2.5 shadow-2xl ring-1 shadow-black/30 ring-white/15 lg:p-3.5',
        className,
      )}
    >
      <div className="overflow-hidden rounded-[1.75rem]">{children}</div>
    </div>
  );
}
