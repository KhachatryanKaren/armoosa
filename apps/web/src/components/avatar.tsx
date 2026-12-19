import { CarFront, UsersRound } from 'lucide-react';
import { classes } from './classes';

const initialsOf = (name: string): string => {
  const words = name.split(' ').filter((word) => word !== '');
  return [words[0], words.length > 1 ? words.at(-1) : undefined]
    .map((word) => word?.charAt(0) ?? '')
    .join('')
    .toUpperCase();
};

export type AvatarKind = 'person' | 'group' | 'trip';

const LOOKS: Readonly<Record<AvatarKind, string>> = {
  person: 'bg-accent-soft text-accent',
  group: 'bg-group-soft text-group',
  trip: 'bg-good-soft text-good',
};

/** The initials of a person, or the sign of a group or a trip. */
export function Avatar({
  name,
  kind = 'person',
  small = false,
}: {
  name: string;
  kind?: AvatarKind;
  small?: boolean;
}) {
  return (
    <span
      aria-hidden
      className={classes(
        'grid shrink-0 place-items-center rounded-full font-semibold',
        small ? 'size-7 text-[0.6875rem]' : 'size-9 text-xs',
        LOOKS[kind],
      )}
    >
      {kind === 'group' ? (
        <UsersRound className="size-4.5" />
      ) : kind === 'trip' ? (
        <CarFront className="size-4.5" />
      ) : (
        initialsOf(name)
      )}
    </span>
  );
}
